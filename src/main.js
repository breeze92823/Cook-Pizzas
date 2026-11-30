import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { CAMERA, graphicsPreset, KITCHEN, LEADERBOARDS, LOBBY, NET, RENDER, SPAWN, SPAWN_FACING, TIME_OF_DAY, TRAFFIC } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, isLocked, onKey } from './input.js'
import { installTouch, setTouchUse } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, launch, player, resetPlayer, respawn } from './player.js'
import { setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { isFirstPerson, lockMode, onModeChanged, setMode, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { buildLobby } from './lobby/index.js'
import { nameTag } from './lobby/npcs.js'
import { createHud } from './ui/hud.js'
import { createHitFx } from './hitfx.js'
import { installAudio, isMuted, setMuted, setTraffic, sfx } from './audio.js'
import { buildKitchen, KITCHEN_SKY } from './kitchen/index.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createNet } from './net/net.js'
import { createRemotePlayers } from './net/remotePlayers.js'
import { createPads } from './net/pads.js'
import { createPadPanel } from './ui/padPanel.js'
import * as progress from './progress.js'
import { dressHat } from './hats.js'
import { dressOutfit } from './outfits.js'
import { createClassScreen } from './ui/classScreen.js'
import { createIntro } from './cutscene.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + ground + sky --------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

lighting = createLighting(scene, renderer, preset)
lighting.setNight(true) // the lobby is a night scene (N toggles day)
bloxity.loadingStep('Building the lobby')
const lobbyFrom = scene.children.length
const lobby = buildLobby(scene, preset)
// Seasonal event look (config.js SEASONS): snow around you in winter, drifting embers at Halloween.
{
  const ss = progress.season()
  if (ss?.snow)
    lobby.fx.every(45, (f) => {
      const p = player.position
      f.soft.emit({ pos: [p.x + f.rnd(-30, 30), 18, p.z + f.rnd(-30, 30)], vel: [f.rnd(-0.4, 0.4), -1.6, f.rnd(-0.4, 0.4)], life: 11, size: f.rnd(0.08, 0.16), color: '#ffffff', alpha: 0.9, gravity: 0 })
    })
  else if (ss)
    lobby.fx.every(18, (f) => {
      const p = player.position
      f.glow.emit({ pos: [p.x + f.rnd(-25, 25), f.rnd(0.3, 2), p.z + f.rnd(-25, 25)], vel: [f.rnd(-0.3, 0.3), f.rnd(0.4, 1), f.rnd(-0.3, 0.3)], life: f.rnd(2, 4), size: f.rnd(0.12, 0.25), color: ss.color, twinkle: 6 })
    })
}
const lobbyObjects = scene.children.slice(lobbyFrom) // hidden while the player is in the kitchen
scene.add(camera) // first-person hands / held items ride on the camera
createPlayerBody()
syncYawToPlayer()
installAudio()

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
playerGroup.rotation.order = 'YXZ' // yaw first, then the tumble when a car hits
scene.add(playerGroup)
let roleTitle = progress.tagTitle() // class or night title, with a star per rebirth
let tag = null
function setTag() {
  if (tag) playerGroup.remove(tag)
  tag = nameTag(bloxity.displayName?.() || 'Player', roleTitle)
  tag.position.set(0, 2.85, 0)
  playerGroup.add(tag)
}
setTag()
let avatar = null
let animator = null
let generation = 0
let avatarReady = false

function setAvatar(next) {
  if (avatar) playerGroup.remove(avatar)
  disposeAnimator(animator)
  avatar = next
  playerGroup.add(avatar)
  dressOutfit(avatar, progress.wornOutfit()) // class outfit (reads the bind pose first)
  animator = makeAnimator(avatar)
  dressHat(avatar, progress.P.cosm.hat)
}

setAvatar(buildDefaultCharacter()) // visible immediately; replaced once the rig loads

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const group = await loadBaseCharacter()
    if (mine !== generation) return
    const equipped = bloxity.authState.user ? bloxity.getEquippedAvatar() : null
    await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
    if (mine !== generation) return
    applyProportions(group, bloxity.authState.user ? bloxity.getProportions() : null)
    setAvatar(group)
    sendLook()
  } finally {
    if (mine === generation) avatarReady = true
  }
}

let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar() // also runs once at start to swap in the real rig
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => {
  applyProportions(avatar, bloxity.getProportions())
  sendLook()
})
bloxity.onRespawnRequest(() => respawnHere())

// --- HUD, hit reaction, interaction ------------------------------------------------------------
// The name tag title, the class outfit and the class's walk speed follow the profile (classes,
// titles, rebirths).
let wornOutfit = progress.wornOutfit()
function applyProfile() {
  player.speedMult = progress.perks().speed
  const outfit = progress.wornOutfit()
  if (outfit !== wornOutfit) {
    wornOutfit = outfit
    dressOutfit(avatar, outfit)
    net.send('outfit', { outfit })
  }
  const next = progress.tagTitle()
  if (next === roleTitle) return
  roleTitle = next
  setTag()
  net.send('title', { title: roleTitle })
}
const hud = createHud({
  // The PLAY button never starts a run by itself: a run only starts from a lobby slot (pad), so it
  // takes you to the slots instead.
  onPlay() {
    goToSlots()
  },
  onRole: () => applyProfile(),
  onClasses: () => openClasses(),
  // a hat / kitchen theme / box was bought or equipped
  onCosm() {
    dressHat(avatar, progress.P.cosm.hat)
    net.send('hat', { hat: progress.P.cosm.hat })
    kitchen.applyCosmetics()
  },
})
player.speedMult = progress.perks().speed
const hitfx = createHitFx({
  scene,
  fx: lobby.fx,
  player,
  launch,
  group: playerGroup,
  onHit(n) {
    hud.toast(n > 1 ? `Splat! Hit by a car x${n} (don't worry, no damage)` : 'Whoa! Cars are fast here, but no damage!', 2600)
  },
})
const padEvents = {
  pad(pad, on) {
    sfx.pad(on)
    if (pad.kind === 'play') {
      if (on) playSolo()
      return
    }
    if (pad.i >= NET.teamPads) return
    if (on) pads.enter(pad.i)
    else if (pads.current === pad.i) pads.leave()
  },
  // Team pads' signs follow the server queue (net/pads.js).
  padView: (i) => (i < NET.teamPads ? pads.view(i) : null),
  start() {
    sfx.start()
    hud.toast('Match starting!')
  },
  rewards() {
    sfx.chime()
    hud.openStreak()
  },
}
// --- Kitchen (the playable pizzeria, entered with PLAY) ---------------------------------------
bloxity.loadingStep('Building the pizzeria')
const kitchen = buildKitchen(scene, {
  preset,
  camera,
  canvas: renderer.domElement,
  playerGroup,
  hud,
  player,
  lighting,
  setStunned(on) {
    player.stunned = on
  },
  // chefs in the kitchen with you (you included): team cash bonus. Your team's kitchen room
  // holds only your team, so it's everyone in it.
  teamSize() {
    return net.kind === 'kitchen' ? Math.max(1, net.state?.players?.size || 1) : 1
  },
  // a Bloxity friend is in this kitchen with you (friend bonus)
  friendHere() {
    if (net.kind !== 'kitchen' || !friends.size) return false
    let yes = false
    net.state?.players?.forEach((p, sid) => {
      if (sid !== net.sessionId && p.userId && friends.has(p.userId)) yes = true
    })
    return yes
  },
  // the team goal of this kitchen room ({ done, count }), null when solo / offline
  teamGoal() {
    const st = net.kind === 'kitchen' ? net.state : null
    return st && st.size > 1 && st.goalCount ? { done: st.goalDone, count: st.goalCount } : null
  },
  onSale() {
    if (net.kind === 'kitchen') net.send('sale')
  },
  // the shared oven + prep spots run on the team's kitchen room (net is made further down)
  net: () => net,
  seat() {
    return net.kind === 'kitchen' ? Math.max(0, net.state?.players?.get?.(net.sessionId)?.seat ?? 0) : 0
  },
  seats() {
    return net.kind === 'kitchen' ? Math.max(1, net.state?.size || 1) : 1
  },
  teammates() {
    const out = []
    if (net.kind !== 'kitchen') return out
    net.state?.players?.forEach((p, sid) => {
      if (sid !== net.sessionId) out.push({ seat: p.seat, prep: p.prep })
    })
    return out
  },
  onPrepStage(stage) {
    if (net.kind === 'kitchen') net.send('prepStage', { stage })
  },
  onTitle: () => {
    applyProfile()
    hud.refresh()
  },
})
kitchen.root.visible = false
let inKitchen = false
const fade = document.createElement('div')
fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .28s;z-index:50'
document.body.appendChild(fade)
function transition(fn) {
  fade.style.opacity = '1'
  setTimeout(() => {
    fn()
    setTimeout(() => (fade.style.opacity = '0'), 60)
  }, 300)
}
// The intro cutscene (cutscene.js) plays on every run start from the pads; the kitchen starts
// (kitchen.enter) once it ends or every chef in the kitchen voted SKIP.
const intro = createIntro({ camera, kitchen, playerGroup, getAvatar: () => avatar, sfx })
function playIntro(team) {
  player.stunned = true
  if (tag) tag.visible = false
  intro.play({
    name: bloxity.displayName?.() || 'You',
    team,
    onVote() {
      if (!net.online || net.kind !== 'kitchen') return false
      net.send('skipIntro')
      return true
    },
    onDone() {
      if (tag) tag.visible = true
      playerGroup.visible = !isFirstPerson()
      player.stunned = false
      syncYawToPlayer()
      if (inKitchen) kitchen.enter()
    },
  })
}
// withIntro: team size for the cutscene's SKIP vote, or 0 to go straight in (dev).
function enterKitchen(withIntro = 1) {
  if (inKitchen) return
  transition(() => {
    inKitchen = true
    hud.closePanel()
    for (const o of lobbyObjects) o.visible = false
    kitchen.root.visible = true
    lighting.setMoods(KITCHEN_SKY)
    lighting.setNight(false)
    setTraffic(999)
    const O = KITCHEN.origin
    const sp = KITCHEN.spawn
    resetPlayer({ x: O.x + sp.x, y: 0.05, z: O.z + sp.z }, sp.facing)
    lockMode('player') // inside the pizzeria: first person only
    syncYawToPlayer()
    hud.setShop(kitchen.openShop)
    if (withIntro) playIntro(withIntro)
    else kitchen.enter()
  })
}
function exitKitchen() {
  if (!inKitchen) return
  intro.skip()
  transition(() => {
    inKitchen = false
    kitchen.leave()
    hud.closePanel()
    for (const o of lobbyObjects) o.visible = true
    kitchen.root.visible = false
    lighting.setMoods(TIME_OF_DAY)
    lighting.setNight(true)
    resetPlayer(SPAWN, SPAWN_FACING)
    lockMode(null)
    setMode('character')
    syncYawToPlayer()
    hud.setShop(null)
    net.backToLobby() // leave the team's kitchen room, matchmake into a lobby again
  })
}
kitchen.ui.onLobby(exitKitchen)

let target = null // what E would act on right now
function runTarget() {
  if (classScreen.isOpen) return
  if (inKitchen) {
    if (!hud.isPanelOpen()) kitchen.interact()
    return
  }
  if (!target || hud.isPanelOpen() || player.stunned) return
  if (target.kind === 'chest') {
    const r = progress.openChest()
    if (r) {
      lobby.plaza.openChest()
      sfx.openChest()
      hud.toast(`Lucky Chest: +${r.wins ? `${r.wins.toLocaleString()} Wins` : r.revives ? `${r.revives} revive` : `${Math.round(r.boost / 60)} min of 2x cash`}!`, 3000)
      hud.refresh()
    } else hud.toast('The chest is recharging...')
  } else if (target.npc.action === 'classes') openClasses()
  else hud.openStats(target.npc)
}
hud.onPromptTap(runTarget)
const proj = new Vector3()
function updatePrompt(kitchenTarget) {
  target = null
  if (inKitchen) target = hud.isPanelOpen() ? null : kitchenTarget
  else if (!hud.isPanelOpen() && !player.stunned) {
    const p = player.position
    const npc = lobby.npcs.nearest(p.x, p.z, 5)
    let best = npc ? { kind: 'npc', npc, d: Math.hypot(npc.x - p.x, npc.z - p.z), name: npc.name, action: npc.action === 'classes' ? 'Classes' : 'View Stats', at: [npc.x, 2.9, npc.z] } : null
    const c = lobby.plaza.chestPos
    const dc = Math.hypot(c.x - p.x, c.z - p.z)
    if (dc < 5 && (!best || dc < best.d)) best = { kind: 'chest', d: dc, name: 'Lucky Chest', action: progress.chestLeft() > 0 ? 'Recharging' : 'Open', at: [c.x, 3.4, c.z] }
    target = best
  }
  if (!target) return hud.setPrompt(0, 0, null)
  proj.set(...target.at).project(camera)
  if (proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1) return hud.setPrompt(0, 0, null)
  const sx = (proj.x * 0.5 + 0.5) * window.innerWidth
  const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight
  const off = Math.min(window.innerWidth, window.innerHeight * 1.94) * 0.025
  hud.setPrompt(sx + off, sy - off * 0.6, target)
}

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
  kitchen.setFirstPerson(mode === 'player')
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => lighting.toggleDayNight())
function respawnHere() {
  if (!inKitchen) return respawn()
  const O = KITCHEN.origin
  resetPlayer({ x: O.x + KITCHEN.spawn.x, y: 0.05, z: O.z + KITCHEN.spawn.z }, KITCHEN.spawn.facing)
  syncYawToPlayer()
}
onKey('KeyR', respawnHere)
onKey('KeyE', runTarget)
onKey('KeyQ', () => inKitchen && kitchen.drop())
onKey('KeyT', () => inKitchen && !hud.isPanelOpen() && !kitchen.prepActive && kitchen.cycleRecipe()) // recipe picker
// Hotbar: 1 = shotgun (toggle), 2-5 = the item slots (what you carry: pizzas ride in the free ones).
onKey('Digit1', () => inKitchen && !hud.isPanelOpen() && kitchen.toggleGun())
for (let i = 0; i < 4; i++) onKey(`Digit${i + 2}`, () => inKitchen && !hud.isPanelOpen() && kitchen.selectSlot(i))
// First person in the kitchen: a click (with the cursor captured) uses what you look at, or fires the shotgun.
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!inKitchen || e.button !== 0 || kitchen.prepActive || hud.isPanelOpen()) return
  if (kitchen.gunOut && e.pointerType === 'mouse') kitchen.fire()
  else if (isLocked()) runTarget()
})
onKey('KeyM', () => {
  setMuted(!isMuted())
  hud.toast(isMuted() ? 'Sound off' : 'Sound on')
})
// USE (touch): the E key, or FIRE while the shotgun is out.
const touchFires = () => inKitchen && kitchen.gunOut && !kitchen.prepActive && !hud.isPanelOpen()
function touchUse() {
  if (touchFires()) kitchen.fire()
  else runTarget()
}
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn: respawnHere, use: touchUse })

// --- Multiplayer (net/): a shared lobby room; each pad team gets its own private kitchen room ------
const remotes = createRemotePlayers(scene)
let wasOnline = false
const net = createNet({
  joinOptions: () => ({
    token: bloxity.getToken(), // the server verifies it; no token = guest
    name: bloxity.displayName(),
    pfp: bloxity.getPfp(),
    title: roleTitle,
    avatar: bloxity.lookJson(),
    pose: poseNow(),
    hat: progress.P.cosm.hat,
    outfit: progress.wornOutfit(),
  }),
  onStatus(s) {
    if (s === 'online') {
      net.send('ready') // the server answers with this account's save (progress.js)
      pads.resetLocal()
      if (!wasOnline) hud.toast(`Online! Team up on a pad: up to ${NET.teamMax} chefs per kitchen`)
      wasOnline = true
    } else if (s === 'offline' && wasOnline) {
      wasOnline = false
      remotes.clear()
      hud.toast('Connection lost, reconnecting...')
    }
  },
})
function sendLook() {
  net.send('avatar', { avatar: bloxity.lookJson() })
}
// Bloxity friends (for the friend bonus in a shared kitchen), refreshed every few minutes.
const friends = new Set()
async function loadFriends() {
  try {
    for (const id of (await bloxity.friendIds()) || []) friends.add(String(id).replace(/^legion_/, ''))
  } catch {}
}
setTimeout(loadFriends, 4000)
setInterval(loadFriends, 180_000)
// The team goal of a shared kitchen was reached (server `teamGoal`): everyone in it is paid.
// Intro SKIP votes in this kitchen room (every member has to vote).
net.on('introSkip', (m) => intro.votes(m.votes, m.total))
net.on('teamGoal', (m) => {
  const wins = progress.addWins(500)
  progress.count('teamGoals')
  sfx.cheer()
  kitchen.ui.banner('TEAM GOAL COMPLETE!', `${m?.count ?? ''} pizzas together  ·  +${wins} Wins each`, 'green')
})
// Server saves (signed in): the account's save replaces this browser's (progress.js).
progress.attachNet(net)
// The Classes screen (Classes post / HUD button): a studio with your character, the class list and
// the Wins spin (rolled by the lobby server). While it is open it is drawn instead of the game.
const classScreen = createClassScreen({
  renderer,
  net,
  toast: (m) => hud.toast(m),
  openTitles: () => hud.openTitles(),
  onChanged() {
    applyProfile()
    hud.refresh()
  },
  // your look, like loadAvatar() builds it
  async makeAvatar() {
    const group = await loadBaseCharacter()
    const equipped = bloxity.authState.user ? bloxity.getEquippedAvatar() : null
    await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
    applyProportions(group, bloxity.authState.user ? bloxity.getProportions() : null)
    return group
  },
})
function openClasses() {
  if (inKitchen) return
  hud.closePanel()
  if (isLocked()) document.exitPointerLock?.()
  classScreen.open()
}
progress.onChange(() => {
  classScreen.refresh()
  applyProfile()
  hud.refresh()
})
// A sign-in / sign-out after joining: the server re-verifies who we are (and loads that save).
let netStarted = false
bloxity.subscribeAuth((s) => {
  if (!s.ready) return
  if (!netStarted) {
    netStarted = true
    net.connect()
  } else {
    progress.identityChanged()
    net.send('identify', { token: bloxity.getToken(), name: bloxity.displayName(), pfp: bloxity.getPfp() })
  }
})

// --- Plaza leaderboards: Bloxity's top 10 (refreshed every minute), else just your own score -----
const BOARD_SOURCES = [
  { id: LEADERBOARDS[0].id, mine: () => progress.P.stats.sold },
  { id: LEADERBOARDS[1].id, mine: () => progress.P.stats.bestNight },
  { id: LEADERBOARDS[2].id, mine: () => progress.P.rebirths },
]
async function refreshBoards() {
  for (let i = 0; i < BOARD_SOURCES.length; i++) {
    const src = BOARD_SOURCES[i]
    const top = await bloxity.getBoardTop(src.id, 10)
    if (top) {
      const me = String(bloxity.authState.user?._id || bloxity.authState.user?.id || '')
      lobby.plaza.setBoard(i, top.map((r) => ({ ...r, me: !!me && r.userId.replace(/^legion_/, '') === me })))
    } else {
      const v = src.mine()
      lobby.plaza.setBoard(i, v > 0 ? [{ name: `${bloxity.displayName() || 'You'} (you)`, value: v, me: true }] : [])
    }
  }
}
refreshBoards()
setInterval(refreshBoards, 60_000)

// The daily reward pops up once per session when it can be claimed (after the loading screen).
let streakShown = false
function maybeShowStreak() {
  if (streakShown || inKitchen || hud.isPanelOpen() || !progress.streakStatus().can) return
  streakShown = true
  hud.openStreak()
}
setTimeout(maybeShowStreak, 3500)

// Off the pad you were refused from / pressed Leave on, so you don't step straight back on.
function stepOffPad(i) {
  const z = LOBBY.pads.z[i]
  if (z === undefined || inKitchen) return
  resetPlayer({ x: LOBBY.pads.x - LOBBY.pads.size / 2 - NET.padExitOffset, y: 0.05, z }, -Math.PI / 2)
  syncYawToPlayer()
}
const REFUSED = {
  full: 'That team is full!',
  friends: "Friends only: that team is for the host's friends",
  busy: 'The host is still picking the team size',
  timeout: 'Team size not picked in time, the pad is free again',
  kitchen: 'Head back to the lobby first',
}
// A team member waiting for the host to open the kitchen: { team, ticket, done(ok) }.
let waitingKitchen = null
function waitForKitchen(m) {
  return new Promise((done) => {
    const timer = setTimeout(() => finish(false), NET.kitchenWaitSeconds * 1000)
    function finish(ok) {
      clearTimeout(timer)
      if (waitingKitchen?.done === finish) waitingKitchen = null
      done(ok)
    }
    waitingKitchen = { team: m.team, ticket: m.ticket, done: finish }
  })
}
// The host opened it: { team, where }.
net.on('kitchen', async (m) => {
  const w = waitingKitchen
  if (!w || m?.team !== w.team) return
  waitingKitchen = null
  w.done(await net.joinKitchenAt(m.where, w.ticket))
})
const pads = createPads(net, {
  // A pad started: the host opens the team's private kitchen room, the others join it once the
  // lobby says where it is, then everyone walks in. If that fails the chef cooks offline, out of
  // the lobby room (LOBBY reconnects).
  async onStart(m) {
    if (m.failed && waitingKitchen) return waitingKitchen.done(false) // the host could not open it
    if (inKitchen) return
    sfx.start()
    const n = m.members?.length || 1
    let ok = false
    if (m.team && !m.failed) {
      if (m.host) ok = await net.openKitchen(m)
      else {
        hud.toast("Opening your team's kitchen...")
        ok = await waitForKitchen(m)
      }
    }
    if (!ok) net.goOffline() // never cook "offline" while still in the lobby room
    if (m.team && !ok) hud.toast("Couldn't open your team's kitchen, cooking solo")
    else hud.toast(n > 1 && ok ? `Team of ${n}, let's cook!` : "Let's cook!")
    soloPending = false
    enterKitchen(ok ? n : 1) // the intro's SKIP needs every member's vote
  },
  onRefused(m) {
    hud.toast(REFUSED[m.reason] || "Can't join that team")
    stepOffPad(m.pad)
  },
})
// PLAY button: put the player in front of the slots (beside the solo PLAY pad, not on it).
function goToSlots() {
  if (inKitchen) return
  if (pads.current >= 0) return hud.toast('You are already on a slot!')
  const z = LOBBY.pads.z[LOBBY.pads.z.length - 1]
  resetPlayer({ x: LOBBY.pads.x - LOBBY.pads.size / 2 - NET.padExitOffset, y: 0.05, z }, -Math.PI / 2)
  syncYawToPlayer()
  hud.toast('Step on a slot to play: PLAY for solo, or a team slot!')
}
// The solo PLAY pad: online, the lobby makes a 1-seat kitchen room (answers `start`);
// offline, straight in.
let soloPending = false
function playSolo() {
  if (inKitchen || soloPending) return
  if (net.online && net.kind === 'lobby') {
    soloPending = true
    hud.toast('Solo run!')
    net.send('solo')
    setTimeout(() => (soloPending = false), 8000) // never stuck if the answer is lost
  } else {
    hud.toast('Solo run!')
    enterKitchen()
  }
}
const padPanel = createPadPanel({
  onSize: (n) => pads.pickSize(n),
  onFriends(on) {
    if (on && !bloxity.authState.user) hud.toast('Sign in to Bloxity to play with friends only')
    pads.setFriendsOnly(on)
  },
  onLeave() {
    const i = pads.current
    pads.leave()
    stepOffPad(i)
  },
})

// Chat bubbles over heads (Boxity draws the chat box itself).
bloxity.onChatMessage((m) => {
  const target = m.isLocalPlayer ? playerGroup : remotes.byUserId(String(m.userId || '').replace(/^legion_/, ''))?.group
  if (target) bloxity.attachChatBubble(remotes.THREE, target, m)
})

// --- High five (H / the 🙌 button): arms up for a moment; two players doing it close together
// both get a slap, sparkles and a few Wins (once a minute). Teammates see it through `hold`.
let high5T = 0
let high5Cool = 0
function highFive() {
  if (high5T > 0 || player.stunned || hud.isPanelOpen() || kitchen.prepActive) return
  high5T = 1.2
  sfx.whoosh?.(0, 0.4)
}
onKey('KeyH', highFive)
const hi5Btn = document.createElement('button')
hi5Btn.className = 'hi5 hit'
hi5Btn.type = 'button'
hi5Btn.innerHTML = '<span>🙌</span><span class="t">H</span>'
hi5Btn.addEventListener('click', highFive)
hud.el.appendChild(hi5Btn)
function updateHighFive(dt) {
  high5Cool = Math.max(0, high5Cool - dt)
  if (high5T <= 0) return
  high5T -= dt
  if (avatar?.nodes) for (const k of ['ArmL1', 'ArmR1']) if (avatar.nodes[k]) avatar.nodes[k].rotation.x = -2.9
  if (high5Cool > 0) return
  const p = player.position
  const mate = remotes.list?.().find((r) => r.hold === 'high5' && r.group.visible && Math.hypot(r.group.position.x - p.x, r.group.position.z - p.z) < 3.2)
  if (!mate) return
  high5Cool = 60
  sfx.slap()
  const fxs = inKitchen ? kitchen.fx : lobby.fx
  fxs.burst((p.x + mate.group.position.x) / 2, 2.4, (p.z + mate.group.position.z) / 2, { n: 30, speed: [1.5, 3.5], up: 2, colors: ['#ffe066', '#ffffff', '#7ee8ff'], size: [0.1, 0.2], life: [0.5, 0.9], gravity: -4, shape: fxs.SPARK })
  progress.addWins(25)
  progress.count('highFives')
  hud.toast(`HIGH FIVE with ${mate.name || 'a chef'}! +25 Wins`)
}

function holdNow() {
  if (high5T > 0) return 'high5'
  if (!inKitchen) return ''
  if (kitchen.carrying) return 'carry'
  if (kitchen.gunOut) return 'gun'
  return kitchen.holding ? 'item' : ''
}
function poseNow() {
  const p = player.renderPosition
  return {
    x: +p.x.toFixed(2),
    y: +p.y.toFixed(2),
    z: +p.z.toFixed(2),
    yaw: +player.facing.toFixed(3),
    speed: hitfx.active ? 0 : +Math.hypot(player.velocity.x, player.velocity.z).toFixed(2),
    vy: +player.velocity.y.toFixed(2),
    grounded: player.grounded,
    hold: holdNow(),
  }
}
let poseClock = 0
let lastPose = ''
let netVersion = 0
function updateNet(dt) {
  pads.update(dt)
  padPanel.update(!inKitchen && pads.current >= 0 ? pads.view(pads.current) : null)
  // Lobby <-> kitchen is a different room: rebuild the others quietly (no join / left toasts).
  if (net.version !== netVersion) {
    netVersion = net.version
    remotes.clear()
  }
  remotes.update(dt, net.state, net.sessionId, (kind, r, already) => {
    if (kind === 'join') {
      bloxity.reportPlayer(r.name, already)
      if (!already) hud.toast(`${r.name || 'A chef'} joined the pizzeria`)
    } else hud.toast(`${r.name || 'A chef'} left`)
  })
  if (!net.online) return
  poseClock += dt
  if (poseClock < 1 / NET.poseHz) return
  poseClock = 0
  const pose = poseNow()
  const key = JSON.stringify(pose)
  if (key === lastPose) return // standing still: nothing to send
  lastPose = key
  net.send('pose', pose)
}

// Spark Trail (lobby shop) in the lobby; the kitchen draws its own.
let trailT = 0
function lobbyTrail(dt) {
  if (Math.hypot(player.velocity.x, player.velocity.z) < 0.5) return
  const f = lobby.fx
  const p = player.renderPosition
  for (trailT += dt; trailT > 0.035; trailT -= 0.035) f.glow.emit({ pos: [p.x + f.rnd(-0.3, 0.3), p.y + f.rnd(0.05, 0.6), p.z + f.rnd(-0.3, 0.3)], vel: [0, f.rnd(0.3, 0.9), 0], life: f.rnd(0.5, 0.9), size: f.rnd(0.08, 0.16), color: Math.random() < 0.6 ? '#ffe066' : '#ffffff', shape: f.SPARK, twinkle: 10, gravity: -0.5 })
}

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0

let forcedDt = 0 // dev: __game.tick() steps the loop by hand
function frame() {
  const realDt = forcedDt || Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime
  // freeze-frame / slow-mo around a car hit, and around a shotgun kill in the kitchen
  const scale = hitfx.update(realDt) * (inKitchen ? kitchen.timeScale(realDt) : 1)
  const dt = realDt * scale

  // Cars never hurt: touching one just throws the player (hitfx.js).
  if (!inKitchen && !hitfx.active && TRAFFIC.spawnGrace >= 0) {
    const car = lobby.traffic.hitTest(player.position.x, player.position.y, player.position.z, 0.6)
    if (car) hitfx.trigger(car)
  }

  player.frozen = classScreen.isOpen // the Classes screen is up: stand still
  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()

  const p = player.renderPosition
  playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.y = player.facing
  hitfx.apply(playerGroup)
  animator?.update(dt, {
    grounded: player.grounded && !hitfx.active,
    speed: hitfx.active ? 0 : Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
  })
  // carrying something in the kitchen: arms out in front
  if (inKitchen && (kitchen.holding || kitchen.carrying) && avatar?.nodes) for (const k of ['ArmL1', 'ArmR1']) if (avatar.nodes[k]) avatar.nodes[k].rotation.x = kitchen.carrying ? -2.6 : -1.2
  updateHighFive(realDt)

  const cutscene = intro.update(realDt, elapsed) // owns the camera while it plays
  if (!cutscene && (!inKitchen || !kitchen.prepActive)) updateCamera(camera, dt)
  if (!cutscene) hitfx.applyCamera(camera)
  let kitchenTarget = null
  if (cutscene) {
    // the kitchen waits until the intro ends (kitchen.enter)
  } else if (inKitchen) {
    kitchen.afterCamera(dt)
    kitchenTarget = kitchen.update(dt, elapsed, renderer)
  } else lobby.update(dt, elapsed, { x: p.x, y: p.y, z: p.z }, camera, renderer, padEvents)
  lighting.update(dt, playerGroup.position)
  if (!inKitchen && progress.perks().trail) lobbyTrail(dt)
  progress.tick(realDt)
  updateNet(realDt)
  updatePrompt(kitchenTarget)
  setTouchUse(target?.action, !!target, touchFires())
  if (classScreen.isOpen) classScreen.render(realDt)
  else postfx.render()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
}
renderer.setAnimationLoop(frame)

window.addEventListener('beforeunload', () => {
  net.leave()
  bloxity.teardown()
})

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, lobby, hitfx, hud, kitchen, intro, enterKitchen, exitKitchen, isFirstPerson, net, remotes, pads,
    // Steps the game loop n times by dt (testing with a hidden tab, where rAF is paused).
    tick(dt = 1 / 60, n = 1) {
      forcedDt = dt
      for (let i = 0; i < n; i++) frame()
      forcedDt = 0
      clock.getDelta()
    },
  }
}
