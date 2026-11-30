import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { CAMERA, graphicsPreset, KITCHEN, LOBBY, NET, RENDER, SPAWN, SPAWN_FACING, TIME_OF_DAY, TRAFFIC } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, isLocked, onKey } from './input.js'
import { installTouch } from './touch.js'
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
let roleTitle = 'DELIVERER'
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
  animator = makeAnimator(avatar)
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
const hud = createHud({
  onPlay() {
    enterKitchen()
  },
  onRole(role) {
    roleTitle = role.toUpperCase()
    setTag()
    net.send('title', { title: roleTitle })
  },
})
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
      if (on) {
        hud.toast('Solo run!')
        enterKitchen()
      }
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
function enterKitchen() {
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
    kitchen.enter()
  })
}
function exitKitchen() {
  if (!inKitchen) return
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
  })
}
kitchen.ui.onLobby(exitKitchen)

let target = null // what E would act on right now
function runTarget() {
  if (inKitchen) {
    if (!hud.isPanelOpen()) kitchen.interact()
    return
  }
  if (!target || hud.isPanelOpen() || player.stunned) return
  if (target.kind === 'chest') {
    if (lobby.plaza.openChest()) {
      sfx.openChest()
      hud.state.wins += 300
      hud.toast('Lucky Chest: +300 Wins!')
    } else hud.toast('The chest is recharging...')
  } else if (target.npc.action === 'classes') hud.openClasses()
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
    if (dc < 5 && (!best || dc < best.d)) best = { kind: 'chest', d: dc, name: 'Lucky Chest', action: lobby.plaza.chestReady() ? 'Open' : 'Recharging', at: [c.x, 3.4, c.z] }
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
// Hotbar: 1 = shotgun (toggle), 2 = back to what you hold.
onKey('Digit1', () => inKitchen && !hud.isPanelOpen() && kitchen.toggleGun())
onKey('Digit2', () => inKitchen && kitchen.setGunOut(false))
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
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn: respawnHere })

// --- Multiplayer (net/): up to NET.maxPlayers share the lobby and the kitchen ---------------------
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
  }),
  onStatus(s) {
    if (s === 'online') {
      pads.resetLocal()
      if (!wasOnline) hud.toast(`Online! Up to ${NET.maxPlayers} chefs per pizzeria`)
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
// A sign-in / sign-out after joining: the server re-verifies who we are.
let netStarted = false
bloxity.subscribeAuth((s) => {
  if (!s.ready) return
  if (!netStarted) {
    netStarted = true
    net.connect()
  } else net.send('identify', { token: bloxity.getToken(), name: bloxity.displayName(), pfp: bloxity.getPfp() })
})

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
const pads = createPads(net, {
  onStart(m) {
    sfx.start()
    const n = m.members?.length || 1
    hud.toast(n > 1 ? `Team of ${n}, let's cook!` : "Let's cook!")
    enterKitchen()
  },
  onRefused(m) {
    hud.toast(REFUSED[m.reason] || "Can't join that team")
    stepOffPad(m.pad)
  },
})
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

function holdNow() {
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
    zone: inKitchen ? 'kitchen' : 'lobby',
    hold: holdNow(),
  }
}
let poseClock = 0
let lastPose = ''
function updateNet(dt) {
  pads.update(dt)
  padPanel.update(!inKitchen && pads.current >= 0 ? pads.view(pads.current) : null)
  remotes.update(dt, net.state, net.sessionId, inKitchen ? 'kitchen' : 'lobby', (kind, r, already) => {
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

  if (!inKitchen || !kitchen.prepActive) updateCamera(camera, dt)
  hitfx.applyCamera(camera)
  let kitchenTarget = null
  if (inKitchen) {
    kitchen.afterCamera(dt)
    kitchenTarget = kitchen.update(dt, elapsed, renderer)
  } else lobby.update(dt, elapsed, { x: p.x, y: p.y, z: p.z }, camera, renderer, padEvents)
  lighting.update(dt, playerGroup.position)
  updateNet(realDt)
  updatePrompt(kitchenTarget)
  postfx.render()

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
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, lobby, hitfx, hud, kitchen, enterKitchen, exitKitchen, isFirstPerson, net, remotes, pads,
    // Steps the game loop n times by dt (testing with a hidden tab, where rAF is paused).
    tick(dt = 1 / 60, n = 1) {
      forcedDt = dt
      for (let i = 0; i < n; i++) frame()
      forcedDt = 0
      clock.getDelta()
    },
  }
}
