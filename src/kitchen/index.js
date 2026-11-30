import { AdditiveBlending, BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { CHARACTER_COLORS, COARSE_POINTER, COSMETICS, KITCHEN, PROGRESS, TIME_OF_DAY } from '../config.js'
import { RAPIER, addDynamic, removeBody, unbindMesh } from '../physics.js'
import { pillSign, SCHEMES } from '../lobby/kit.js'
import { createFx } from '../lobby/fx.js'
import { sfx } from '../audio.js'
import { doughGeometry, materials, PIZZA_R } from './models.js'
import { buildRoom } from './room.js'
import { buildPile } from './pile.js'
import { buildConveyor } from './conveyor.js'
import { createCustomers } from './customers.js'
import { createGuide, roomOf } from './guide.js'
import { createPrep } from './prep.js'
import { createOvenShare } from './ovenShare.js'
import { createStreet } from './street.js'
import { DOUGH_R, PizzaItem } from './pizza.js'
import { createKitchenHud, ICON } from '../ui/kitchenHud.js'
import { SVG } from '../ui/hud.js'
import { createGun } from './anomaly.js'
import { createShooting } from './shooting.js'
import { createNight } from './night.js'
import { createRescue } from './rescue.js'
import * as progress from '../progress.js'
import { settings as bloxitySettings } from '../bloxity.js'

// The playable pizzeria. Loop: grab dough (pile / conveyor) -> prep table (roll, sauce, cheese by
// hand, prep.js) -> oven (peel in, bake, peel out, back to your hands) -> sell to a customer at the
// counter. Money ($) buys upgrades; nothing is ever sold for gems (see ../CLAUDE.md).

// Interior lighting mood: the sun stands high so its light reads as ceiling light.
export const KITCHEN_SKY = {
  day: { ...TIME_OF_DAY.day, sunElevation: 64, sunAzimuth: 25, sunIntensity: 2.3, hemiIntensity: 1.0, envIntensity: 0.55, exposure: 1.0 },
  // Night (night.js): the street outside goes dark, but the shop's lights are on (warm ceiling light);
  // night.js dims them only while a monster is in.
  night: { ...TIME_OF_DAY.night, sunElevation: 64, sunAzimuth: 25, sunColor: '#ffe0b0', sunIntensity: 1.7, hemiSky: '#c8a888', hemiGround: '#3a2c24', hemiIntensity: 0.85, envIntensity: 0.3, exposure: 1.0 },
}

const STAGES = ['dough', 'rolled', 'sauced', 'cheesed', 'baked']
// Anomalies order slightly wrong ("Pepperonni??", "Mushrooom"): a tell for the careful chef.
function glitchText(t) {
  const chars = [...t]
  const i = Math.max(2, Math.floor(chars.length * (0.4 + Math.random() * 0.4)))
  chars.splice(i, 0, chars[i] ?? 'o')
  return `${chars.join('')}${Math.random() < 0.5 ? '??' : ''}`
}
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

// teamSize(): chefs in the kitchen including you (team cash bonus); onTitle(): the name tag changed.
// friendHere(): a Bloxity friend shares this kitchen; teamGoal(): { done, count } or null;
// onSale(): a pizza was sold (counts toward the team goal on the server).
// net(): the room connection (the shared oven runs on the kitchen room; null = offline).
// seat(): your seat in the team kitchen (your prep spot), seats(): how many seats it has,
// teammates(): [{ seat, prep }] of the others (their prep spot's pizza stage),
// onPrepStage(stage): your prep spot's pizza changed ('' = none).
export function buildKitchen(scene, { preset, camera, canvas, playerGroup, hud, player, setStunned, lighting, teamSize = () => 1, onTitle = () => {}, friendHere = () => false, teamGoal = () => null, onSale = () => {}, net = () => null, seat = () => 0, seats = () => 1, teammates = () => [], onPrepStage = () => {} }) {
  const K = KITCHEN
  const O = K.origin
  const P = progress.P
  const S = progress.S // the kitchen run (progress.js saves it with the profile)
  // A tool bought with Wins lives in the profile (`tool-<id>`), so a rebirth never takes it away.
  const owns = (id) => S.owned.includes(id) || P.owned.includes(`tool-${id}`)
  const perks = () => progress.perks()
  const goldenChance = () => K.goldenChance * perks().golden
  // Recipes: the chain in KITCHEN.recipes + this season's limited one. The HUD picker (S.recipeSel)
  // chooses what goes on new pizzas: '' = the best owned, 'plain' = cheese only.
  const SEASON = progress.season()
  const RECIPES = SEASON ? [...K.recipes, { ...SEASON.recipe, season: true }] : K.recipes
  const ownedRecipes = () => RECIPES.filter((r) => owns(r.id)).sort((a, b) => a.bonus - b.bonus)
  const recipe = () => {
    if (S.recipeSel === 'plain') return null
    const own = ownedRecipes()
    return own.find((r) => r.id === S.recipeSel) ?? own[own.length - 1] ?? null
  }
  const recipeChoices = () => ['plain', ...ownedRecipes().map((r) => r.id)]
  const recipeName = (id) => (id === 'plain' ? 'Cheese' : RECIPES.find((r) => r.id === id)?.name ?? 'Pizza')
  const RECIPE_EM = { plain: '🧀', toppings: '🍕', mushroom: '🍄', bbq: '🍗', midnight: '🌙', pumpkin: '🎃', holiday: '🎄' }
  function cycleRecipe() {
    const ch = recipeChoices()
    const cur = recipe()?.id ?? 'plain'
    S.recipeSel = ch[(ch.indexOf(cur) + 1) % ch.length]
    dirty = true
    sfx.click()
    hud.toast(`New pizzas: ${RECIPE_EM[S.recipeSel] ?? '🍕'} ${recipeName(S.recipeSel)}`)
  }
  const fx = createFx(scene, preset.particles ?? 1)
  const room = buildRoom(scene, { shadows: preset.shadows })
  const root = room.root
  const pile = buildPile(root, { goldenChance })
  const conveyor = buildConveyor(root, room.solid, fx, { toppings: recipe, golden: () => Math.random() < goldenChance() })
  const custHooks = {}
  const customers = createCustomers(root, room, custHooks)
  const guide = createGuide(root)
  const street = createStreet(root)
  const ui = createKitchenHud(hud)
  // The conveyor line: the belt, then each machine in order (all $); one green pad at a time.
  const BUILDS = [{ id: 'conveyor', name: 'Conveyor', price: K.conveyor.price, desc: K.conveyor.desc }, ...K.machines]
  const isBuilt = (b) => (b.id === 'conveyor' ? conveyor.built : conveyor.has(b.id))
  const nextBuild = () => BUILDS.findIndex((b) => !isBuilt(b))
  if (S.conveyor) {
    conveyor.build(false)
    for (const mc of K.machines) if (owns(mc.id)) conveyor.buildMachine(mc.id, false)
  }
  let padArmed = true // stepping off the pad re-arms it (so a fresh pad never fires under your feet)
  function showPads() {
    const n = nextBuild()
    room.pads.forEach((p, i) => (p.group.visible = i === n))
  }
  showPads()
  // Builds BUILDS[i] if it is next and affordable; returns true when built.
  function buildLine(i, from) {
    const b = BUILDS[i]
    if (!b || isBuilt(b)) return false
    if (i !== nextBuild()) {
      sfx.error()
      hud.toast(`Build the ${BUILDS[nextBuild()].name} first`)
      return false
    }
    if (S.cash < b.price) {
      sfx.error()
      hud.toast(`${b.name}: need $${(b.price - S.cash).toLocaleString()} more`)
      return false
    }
    S.cash -= b.price
    if (b.id === 'conveyor') {
      S.conveyor = true
      conveyor.build(true)
    } else {
      S.owned.push(b.id)
      conveyor.buildMachine(b.id, true)
    }
    dirty = true
    save()
    ui.setCash(S.cash, true)
    const pad = room.pads[i]
    if (from === 'pad') fx.burst(pad.x + O.x, 0.5, pad.z + O.z, { n: 30, speed: [2, 4], up: 2, colors: ['#56ff4a', '#ffffff'], size: [0.08, 0.16], life: [0.5, 1], gravity: -6, ring: true })
    sfx.perfect()
    if (b.price) sfx.cash()
    ui.banner(`${b.name} built!`, b.desc)
    padArmed = false
    showPads()
    if (S.tut === 'buy') finishTutorial()
    return true
  }
  let dirty = false
  const save = () => {
    dirty = false
    progress.save()
  }
  // prep + oven speed: the Dough Vacuum and the Chef class
  const speedMult = () => (owns('vacuum') ? 1.5 : 1) * perks().work

  // --- Hands ----------------------------------------------------------------------------------------------
  const m = materials()
  const handFP = new Group()
  handFP.userData.kind = 'fp'
  camera.add(handFP)
  const arms = new Group()
  for (const s of [-1, 1]) {
    const arm = new Group()
    const sleeve = new Mesh(new BoxGeometry(0.2, 0.2, 0.7), m.sleeve)
    sleeve.position.z = 0.15
    const hand = new Mesh(new BoxGeometry(0.17, 0.17, 0.18), new MeshStandardMaterial({ color: CHARACTER_COLORS.skin, roughness: 0.7 }))
    hand.position.z = -0.28
    arm.add(sleeve, hand)
    arm.position.set(s * 0.36, -0.62, -0.62)
    arm.rotation.set(0.32, s * 0.38, 0)
    arms.add(arm)
  }
  arms.visible = false
  camera.add(arms)
  const handTP = new Group()
  handTP.userData.kind = 'tp'
  handTP.position.set(0, 1.12, 0.72)
  playerGroup.add(handTP)
  let firstPerson = true
  const handAnchor = () => (firstPerson ? handFP : handTP)
  function handPose(item, anchor, o) {
    o.position.set(0, 0, 0)
    o.rotation.set(0, 0, 0)
    if (anchor.userData.kind === 'fp') {
      if (item.flat) {
        anchor.position.set(0, -0.5, -0.95)
        o.rotation.x = 0.85
      } else {
        anchor.position.set(0, -0.44, -0.82)
        o.position.y = -DOUGH_R * 0.5
      }
      anchor.userData.baseY = anchor.position.y
    } else if (anchor.userData.kind === 'tp') {
      if (!item.flat) o.position.y = -DOUGH_R * 0.6
    }
  }

  // --- Shotgun (hotbar 1): unlocked by the anomaly tutorial, free ---------------------------------------------
  const gun = createGun(camera, scene, fx)
  let gunOut = false
  function setGunOut(on) {
    if (on && (!S.gun || prep.active || (held && flying(held)) || night.busy || shooting.carrying)) return
    if (gunOut === on) return
    gunOut = on
    gun.setOut(on)
    if (held) held.obj.visible = !on
    sfx.equip()
    ui.setGun(S.gun, gunOut)
  }

  // --- Flights: an item flying (with an arc) from where it is to an anchor --------------------------------------
  const flights = []
  const fromQ = new Quaternion()
  const tq = new Quaternion()
  const tp = new Vector3()
  function fly(item, anchor, { dur = 0.35, arc = 0.25, pose = null, onDone = null } = {}) {
    const ghost = new Object3D()
    anchor.add(ghost)
    if (pose) pose(item, anchor, ghost)
    scene.attach(item.obj)
    flights.push({ item, anchor, ghost, t: 0, dur, arc, from: item.obj.position.clone(), fromQ: item.obj.quaternion.clone(), onDone })
  }
  function updateFlights(dt) {
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i]
      f.t += dt
      const k = Math.min(1, f.t / f.dur)
      const e = ease(k)
      f.anchor.updateWorldMatrix(true, false)
      f.ghost.updateWorldMatrix(true, false)
      f.ghost.getWorldPosition(tp)
      f.ghost.getWorldQuaternion(tq)
      f.item.obj.position.lerpVectors(f.from, tp, e)
      f.item.obj.position.y += Math.sin(k * Math.PI) * f.arc
      f.item.obj.quaternion.slerpQuaternions(f.fromQ, tq, e)
      // squash-and-stretch on landing
      const s = k > 0.85 ? 1 + Math.sin(((k - 0.85) / 0.15) * Math.PI) * 0.12 : 1
      f.item.obj.scale.set(s, 2 - s, s)
      if (k >= 1) {
        f.item.obj.scale.set(1, 1, 1)
        f.anchor.add(f.item.obj)
        f.item.obj.position.copy(f.ghost.position)
        f.item.obj.quaternion.copy(f.ghost.quaternion)
        f.anchor.remove(f.ghost)
        flights.splice(i, 1)
        f.onDone?.()
      }
    }
  }
  const flying = (item) => flights.some((f) => f.item === item)

  // --- Hotbar: slots[sel] is what is in your hands (`held`); the other slots ride along hidden ----------------
  // (keys 2-5 / tap a slot). Finished pizzas from the oven or the crate go to a free slot when your
  // hands are busy, so you can carry several and pick the one a customer wants.
  const HB = K.hotbar
  const slots = new Array(HB.max).fill(null)
  let sel = 0
  let held = null
  const slotCount = () => K.upgrades.reduce((n, u) => (u.slots && owns(u.id) ? Math.max(n, u.slots) : n), HB.slots)
  function setHeld(item) {
    slots[sel] = item
    held = item
  }
  function toHand(item, opts = {}) {
    setHeld(item)
    fly(item, handAnchor(), { pose: handPose, dur: 0.32, arc: 0.3, ...opts })
  }
  function freePocket() {
    const n = slotCount()
    for (let i = 0; i < n; i++) if (i !== sel && !slots[i]) return i
    return -1
  }
  const canReceive = () => !held || freePocket() >= 0
  const isBaked = (it) => it?.stage === 'baked'
  const iconOf = (it) => (it ? (it.stage === 'dough' ? (it.golden ? 'golden' : 'dough') : it.stage === 'baked' ? 'pizza' : 'raw') : null)
  const bakedSlots = () => slots.map((it, i) => (i < slotCount() && isBaked(it) ? i : -1)).filter((i) => i >= 0)
  // A finished item comes to you: into empty hands, else into a free hotbar slot. False = no room.
  function receive(item, opts = {}) {
    if (!held) {
      toHand(item, opts)
      return true
    }
    const i = freePocket()
    if (i < 0) return false
    slots[i] = item
    fly(item, handAnchor(), {
      dur: opts.dur ?? 0.4,
      arc: opts.arc ?? 0.4,
      onDone() {
        if (slots[sel] !== item) item.obj.parent?.remove(item.obj)
      },
    })
    ui.slotPop(i)
    return true
  }
  // Takes slot i into your hands (the shotgun goes away); what you held rides in its slot.
  function selectSlot(i) {
    if (i < 0 || i >= slotCount() || prep.active || night.busy) return false
    if (held && flying(held)) return false
    if (gunOut) setGunOut(false)
    if (i === sel) return true
    if (held) held.obj.parent?.remove(held.obj)
    sel = i
    held = slots[i]
    if (held && !flying(held)) {
      const a = handAnchor()
      a.add(held.obj)
      handPose(held, a, held.obj)
      held.obj.visible = true
    }
    sfx.click()
    return true
  }
  // After a rebirth (fewer slots): what no longer fits moves into the slots you have, or is dropped.
  function fitSlots() {
    const n = slotCount()
    if (sel >= n) selectSlot(0)
    for (let i = n; i < slots.length; i++) {
      const it = slots[i]
      if (!it) continue
      slots[i] = null
      const j = slots.findIndex((x, k) => k < n && !x)
      if (j >= 0) slots[j] = it
      else dropItem(it)
    }
  }
  function setFirstPerson(fp) {
    firstPerson = fp
    if (held && !flying(held)) {
      const a = handAnchor()
      a.add(held.obj)
      handPose(held, a, held.obj)
    }
  }

  // --- Prep table -----------------------------------------------------------------------------------------------
  const isl = K.island
  const top = isl.top
  const prepAt = [K.prep, top + 0.25, isl.z]
  // Each seat of a team kitchen has its own spot on the island (K.prepSpots); solo = seat 0 = K.prep.
  let tableItem = null
  let prepX = K.prep
  let seatKey = ''
  let sentStage = ''
  // Moves your spot to your seat (only while nothing of yours is on the table).
  function syncSeat() {
    const n = Math.max(1, Math.min(K.prepSpots.length, seats()))
    const my = Math.max(0, Math.min(n - 1, seat()))
    const key = `${my}|${n}`
    if (key === seatKey || prep.active || tableItem) return
    seatKey = key
    prepX = room.setPrepSpot(my, n)
    prep.setSpot(prepX)
    prepAt[0] = prepX
  }
  // Teammates' pizzas on their spots (from the server roster): stand-ins at the same stage.
  const tables = new Map() // seat -> { stage, item }
  function syncTables() {
    const want = new Map()
    const mySeat = seatKey ? +seatKey.split('|')[0] : 0
    for (const p of teammates()) if (p.prep && p.seat >= 0 && p.seat < K.prepSpots.length && p.seat !== mySeat) want.set(p.seat, p.prep)
    for (const [st, tb] of tables) {
      if (want.get(st) === tb.stage) continue
      root.remove(tb.item.obj)
      tb.item.dispose()
      tables.delete(st)
    }
    for (const [st, stage] of want) {
      if (tables.has(st)) continue
      const item = new PizzaItem(false, false).dressAs(stage)
      item.obj.position.set(K.prepSpots[st], top + 0.003, isl.z + 0.08)
      root.add(item.obj)
      tables.set(st, { stage, item })
    }
    // tell the team what is on your own spot
    const mine = tableItem && !flying(tableItem) ? tableItem.stage : ''
    if (mine !== sentStage) {
      sentStage = mine
      onPrepStage(mine === 'baked' ? '' : mine)
    }
  }
  const prep = createPrep({
    root,
    room,
    camera,
    canvas,
    fx,
    speed: speedMult,
    onStep(step, k) {
      ui.setPrepProgress(k)
    },
    onDone(pizza) {
      prep.exit()
      endPrepUi()
      tableItem = null
      toHand(pizza, { dur: 0.45, arc: 0.4 })
      ui.banner('Ready for the oven!', 'Bake it to finish your pizza')
    },
  })
  function startPrep() {
    setStunned(true)
    ui.setPrepMode(true)
    prep.start(tableItem)
  }
  function endPrepUi() {
    setStunned(false)
    ui.setPrepMode(false)
  }
  ui.onExitPrep(() => {
    if (!prep.active) return
    prep.exit()
    endPrepUi()
  })

  // --- Oven: shared by the team (ovenShare.js runs the timeline, here it is drawn) ---------------------------------
  // One pizza spot per seat. Anyone can pull a done pizza out (a teammate saves yours from burning);
  // a ready one waits on the shelf in front for its owner for a while, then anyone may take it.
  const ov = room.oven
  const ox = K.oven.x
  const oz = K.oven.z
  const peel = ov.peel
  const peelLean = { p: peel.position.clone(), r: peel.rotation.clone() }
  const peelAnchor = new Object3D()
  peelAnchor.position.y = 0.014
  peel.add(peelAnchor)
  const front = new Vector3(ox, ov.mouthY + 0.02, oz + 2.25)
  const share = createOvenShare(net)
  // where each slot's pizza bakes (by how many slots the oven has) and waits on the shelf
  const INSIDE = { 1: [[0, 0.05]], 2: [[-0.47, 0.05], [0.47, 0.05]], 3: [[-0.47, 0.27], [0.47, 0.27], [0, -0.62]], 4: [[-0.47, 0.27], [0.47, 0.27], [-0.47, -0.62], [0.47, -0.62]] }
  const SHELF = [[0, 0], [-1.0, 0], [1.0, 0], [0, 0.07]]
  const slotIn = []
  const slotShelf = []
  const slotInside = [] // the peel's target for each slot
  for (let i = 0; i < 4; i++) {
    const a = new Object3D()
    root.add(a)
    slotIn.push(a)
    const b = new Object3D()
    b.position.set(ox + SHELF[i][0], 1.0 + 0.12 + 0.002 + SHELF[i][1], oz + 1.25)
    root.add(b)
    slotShelf.push(b)
    slotInside.push(new Vector3())
  }
  let laidOut = 0
  function layout(n) {
    n = Math.max(1, Math.min(4, n))
    if (n === laidOut) return
    laidOut = n
    INSIDE[n].forEach(([x, z], i) => {
      slotIn[i].position.set(ox + x, ov.mouthY + 0.001, oz + z)
      slotInside[i].set(ox + x, ov.mouthY + 0.02, oz + z + 0.1)
    })
  }
  const vis = [] // what this client draws per slot: { tag, item, own, phase, inFx }
  const mine = new Map() // tag -> your own PizzaItem while it is in the oven
  let pendingTake = null // { slot, tag, t } while your take waits for the server
  const oven = { roar: 0, share, vis }
  const peelTo = (pos, rx, ry, k) => {
    peel.position.lerp(pos, k)
    peel.rotation.x += (rx - peel.rotation.x) * k
    peel.rotation.y += (ry - peel.rotation.y) * k
    peel.rotation.z += (0 - peel.rotation.z) * k
  }
  const bakeTime = () => K.bake / (speedMult() * perks().oven)
  const wp = new Vector3()
  const ownerHere = (sid) => !share.online || !!net()?.state?.players?.has?.(sid)
  const recipeById = (id) => (id === 'plain' || !id ? false : RECIPES.find((r) => r.id === id) ?? true)
  // The over-baked / burnt look of a pizza pulled late.
  const finishLook = (item, burnt, score) => {
    if (burnt) item.overbake(1)
    else if (score > 0 && score < 1) item.overbake(0.55)
  }
  // A pizza this client did not make: rebuilt from the slot's data.
  function makePizza(d, stage) {
    const item = new PizzaItem(!!d.golden, recipeById(d.recipe)).dressAs(stage)
    item.prepTime = d.prepTime ?? 0
    return item
  }
  function cancelFlight(item) {
    for (let i = flights.length - 1; i >= 0; i--) {
      if (flights[i].item !== item) continue
      flights[i].anchor.remove(flights[i].ghost)
      flights.splice(i, 1)
    }
  }
  const place = (item, anchor) => {
    cancelFlight(item)
    anchor.add(item.obj)
    item.obj.position.set(0, 0, 0)
    item.obj.quaternion.identity()
    item.obj.scale.set(1, 1, 1)
  }
  function releaseVis(v) {
    if (v.item) {
      cancelFlight(v.item)
      v.item.obj.parent?.remove(v.item.obj)
      v.item.dispose()
    }
    mine.delete(v.tag)
    v.item = null
    v.tag = ''
    v.phase = 'idle'
  }
  // Puts the cheesed pizza in your hands into a free slot.
  function startBake() {
    const i = share.freeSlot()
    if (i < 0 || !held) return false
    const item = held
    setHeld(null)
    const tag = Math.random().toString(36).slice(2, 12)
    mine.set(tag, item)
    fly(item, peelAnchor, { dur: 0.45, arc: 0.35 })
    share.load(i, { tag, golden: item.golden, recipe: recipeIdOf(item), prepTime: item.prepTime, bake: bakeTime() })
    return true
  }
  function takeSlot(i) {
    const s = share.slots[i]
    if (!s || s.state !== 'ready' || !canReceive() || pendingTake) return false
    pendingTake = { slot: i, tag: s.tag, t: 0 }
    share.take(i)
    return true
  }
  // Someone pulled a pizza out (or it burnt): who did, and whose it was.
  share.on('pulled', (m) => {
    const v = vis[m.slot]
    const it = v && v.tag === m.tag ? v.item : null
    if (it) {
      it.burnt = !!m.burnt
      it.bakeScore = m.score
    }
    const me = share.me
    const yours = m.owner === me
    if (m.burnt) {
      if (yours) {
        sfx.error()
        ui.banner('BURNT!', 'Pull it out right after the ding next time', 'red')
        progress.bookAdd('kitchen', 'burnt')
      } else hud.toast(`${m.ownerName}'s pizza burnt!`)
      return
    }
    if (m.by === me) {
      if (m.score === 1) sfx.perfect()
      const st = it ? starsText(starsOf(it)) : ''
      if (yours) ui.banner(m.score === 1 ? 'PERFECT BAKE!' : 'A bit over-baked', st, m.score === 1 ? 'green' : '')
      else ui.banner('You saved it!', `${m.ownerName}'s pizza goes on the shelf for them`, 'green')
    } else if (yours) hud.toast(`${m.byName} pulled your pizza out for you!`)
  })
  // Your take went through: the pizza comes to your hands (or a free hotbar slot).
  share.on('taken', (m) => {
    const v = vis[m.slot]
    let item = v && v.tag === m.tag ? v.item : null
    if (item) {
      v.item = null
      v.tag = ''
      v.phase = 'idle'
    } else {
      item = makePizza(m, 'baked')
      finishLook(item, m.burnt, m.bakeScore)
      place(item, slotShelf[m.slot] ?? slotShelf[0])
    }
    mine.delete(m.tag)
    pendingTake = null
    cancelFlight(item)
    if (item.stage !== 'baked') item.setStage('baked')
    item.bakeScore = m.bakeScore
    item.burnt = !!m.burnt
    item.prepTime = m.prepTime ?? item.prepTime
    if (!receive(item, { dur: 0.5, arc: 0.5 })) dropItem(item)
    ui.banner(item.golden ? 'Golden pizza!' : 'Pizza ready!', m.owner !== share.me && m.ownerName ? `${m.ownerName}'s pizza: sell it at the counter` : 'Sell it at the counter')
  })
  share.on('refused', (m) => {
    if (m.kind === 'load') {
      const it = mine.get(m.tag)
      mine.delete(m.tag)
      if (it) {
        cancelFlight(it)
        if (!receive(it)) dropItem(it)
      }
      sfx.error()
      hud.toast('The oven is full!')
    } else {
      pendingTake = null
      sfx.error()
      hud.toast('Someone else took that one')
    }
  })
  function resetOvenVis() {
    for (const v of vis) releaseVis(v)
    for (const it of mine.values()) {
      cancelFlight(it)
      it.obj.parent?.remove(it.obj)
      it.dispose()
    }
    mine.clear()
    pendingTake = null
  }
  // A slot entered a new state.
  function onPhase(v, s, i, feet) {
    const item = v.item
    const me = share.me
    if (s.state === 'done') {
      item.setStage('baked')
      sfx.ding()
      fx.burst(ox + O.x, 1.6, oz + O.z + 1.1, { n: 18, speed: [0.3, 1], up: 1.2, color: '#ffffff', layer: 'soft', size: [0.2, 0.4], life: [0.8, 1.4], gravity: 0.6, shape: fx.DOT })
      if (s.owner === me) ui.banner('PULL IT NOW!', 'Take it out of the oven for a perfect bake', '')
      else hud.toast(`🔥 ${s.ownerName}'s pizza is done: pull it out before it burns!`)
    } else if (s.state === 'unload') {
      item.burnt = s.burnt
      item.bakeScore = s.bakeScore
    } else if (s.state === 'ready') {
      fx.burst(front.x + O.x, front.y + 0.1, front.z + O.z, { n: 24, speed: [0.8, 2], up: 1.2, colors: ['#ffe27a', '#ffffff', '#ff9a3a'], size: [0.05, 0.1], life: [0.5, 0.9], gravity: -2, ring: true })
      if (s.owner === me) sfx.perfect()
      const near = Math.hypot(feet.x - ox, feet.z - oz) < 6.5
      if (!(s.owner === me && near && !gunOut && takeSlot(i))) fly(item, slotShelf[i], { dur: 0.3, arc: 0.1 })
    }
  }
  function updateOven(dt, t, feet) {
    if (share.update(dt)) resetOvenVis()
    const sl = share.slots
    layout(sl.length)
    if (pendingTake && (pendingTake.t += dt) > 3) pendingTake = null
    const me = share.me
    let roarWant = 0
    let peelI = -1
    sl.forEach((s, i) => {
      const v = vis[i] ?? (vis[i] = { tag: '', item: null, own: false, phase: 'idle', inFx: false })
      if (s.state === 'idle') {
        if (v.item && !(pendingTake && pendingTake.tag === v.tag)) releaseVis(v)
        return
      }
      if (v.tag !== s.tag) {
        if (v.item) releaseVis(v)
        v.tag = s.tag
        v.own = s.owner === me && mine.has(s.tag)
        v.inFx = s.state !== 'load'
        if (v.own) v.item = mine.get(s.tag)
        else {
          const baked = s.state === 'done' || s.state === 'unload' || s.state === 'ready'
          v.item = makePizza(s, baked ? 'baked' : 'cheesed')
          if (s.state === 'unload' || s.state === 'ready') finishLook(v.item, s.burnt, s.bakeScore)
          place(v.item, s.state === 'load' ? peelAnchor : s.state === 'ready' ? slotShelf[i] : slotIn[i])
        }
        v.phase = s.state
      }
      const item = v.item
      if (v.phase !== s.state) {
        v.phase = s.state
        onPhase(v, s, i, feet)
      }
      if (s.state === 'bake') roarWant = 1
      else if ((s.state === 'load' || s.state === 'unload') && roarWant < 0.6) roarWant = 0.6
      if ((s.state === 'load' || s.state === 'unload') && peelI < 0) peelI = i
      if (!item || flying(item)) return
      if (s.state === 'load') {
        if (!v.inFx && s.t >= 0.45) {
          v.inFx = true
          sfx.ovenIn()
          fx.burst(ox + O.x, 1.4, oz + O.z + 1.0, { n: 22, speed: [0.5, 2], up: 1.5, colors: ['#ff8a1a', '#ffd04a'], size: [0.08, 0.18], life: [0.3, 0.7], gravity: 1 })
        }
        if (s.t >= 1.05 && item.obj.parent !== slotIn[i]) place(item, slotIn[i])
      } else if (s.state === 'bake') {
        if (item.obj.parent !== slotIn[i]) place(item, slotIn[i])
        const k = Math.min(1, s.t / s.bake)
        item.bake(k)
        if (Math.random() < k * 18 * dt) {
          item.obj.getWorldPosition(wp)
          const a = Math.random() * 6.28
          const r = Math.random() * 0.33
          fx.glow.emit({ pos: [wp.x + Math.cos(a) * r, wp.y + 0.06, wp.z + Math.sin(a) * r], vel: [0, 0.15, 0], life: 0.35, size: 0.05, grow: 1.5, color: '#fff1b0', alpha: 0.8 })
        }
        if (item.golden && Math.random() < dt * 10) {
          item.obj.getWorldPosition(wp)
          fx.glow.emit({ pos: [wp.x + fx.rnd(-0.4, 0.4), wp.y + 0.1, wp.z + fx.rnd(-0.4, 0.4)], vel: [0, 0.3, 0], life: 0.6, size: 0.1, color: '#ffe066', shape: fx.SPARK, twinkle: 12 })
        }
      } else if (s.state === 'done') {
        if (item.obj.parent !== slotIn[i]) place(item, slotIn[i])
        const Q = K.quality
        if (s.t > Q.perfect) item.overbake(Math.min(1, (s.t - Q.perfect) / (Q.overdone - Q.perfect)))
        if (s.t > Q.perfect && Math.random() < dt * (2 + s.t)) {
          item.obj.getWorldPosition(wp)
          fx.soft.emit({ pos: [wp.x + fx.rnd(-0.3, 0.3), wp.y + 0.1, wp.z + fx.rnd(-0.3, 0.3)], vel: [0, 0.6, 0.2], life: 1.6, size: 0.18, grow: 2.2, color: s.t > Q.overdone * 0.8 ? '#2a2a2a' : '#8a8a8a', alpha: 0.4 })
        }
      } else if (s.state === 'unload') {
        if (s.t >= 0.5 && item.obj.parent !== peelAnchor) place(item, peelAnchor)
      } else if (s.state === 'ready') {
        if (item.obj.parent !== slotShelf[i] && !(pendingTake && pendingTake.tag === v.tag)) place(item, slotShelf[i])
        if (Math.random() < dt * 4) {
          item.obj.getWorldPosition(wp)
          fx.soft.emit({ pos: [wp.x + fx.rnd(-0.3, 0.3), wp.y + 0.08, wp.z + fx.rnd(-0.3, 0.3)], vel: [0, 0.4, 0], life: 1.4, size: 0.12, grow: 2, color: '#ffffff', alpha: 0.3 })
        }
      }
    })
    // the one peel serves whichever slot is loading / unloading
    const ps = peelI >= 0 ? sl[peelI] : null
    const inside = peelI >= 0 ? slotInside[peelI] : null
    if (!ps) peelTo(peelLean.p, peelLean.r.x, peelLean.r.y, Math.min(1, dt * 6))
    else if (ps.state === 'load') {
      if (ps.t < 0.45) peelTo(front, 0, 0, Math.min(1, dt * 10))
      else if (ps.t < 1.05) peel.position.lerpVectors(front, inside, ease((ps.t - 0.45) / 0.6))
      else peel.position.lerpVectors(inside, front, ease(Math.min(1, (ps.t - 1.05) / 0.5)))
    } else if (ps.t < 0.5) {
      peelTo(front, 0, 0, Math.min(1, dt * 12))
      if (ps.t > 0.2) peel.position.lerpVectors(front, inside, ease((ps.t - 0.2) / 0.3))
    } else peel.position.lerpVectors(inside, front, ease(Math.min(1, (ps.t - 0.5) / 0.6)))
    // fire, embers, crackles, smoke out of the mouth
    oven.roar += (roarWant - oven.roar) * Math.min(1, dt * 3)
    ov.light.intensity = 3 + oven.roar * 14 + Math.sin(t * 23) * 0.6 + Math.sin(t * 37) * 0.5 + Math.random() * 0.4
    ov.embers.scale.y = 0.35 + Math.sin(t * 9) * 0.03 + oven.roar * 0.15
    const flameRate = 5 + oven.roar * 40
    if (Math.random() < flameRate * dt) {
      fx.glow.emit({ pos: [ox + O.x + fx.rnd(-0.5, 0.5), 1.2, oz + O.z - 0.75 + fx.rnd(-0.15, 0.15)], vel: [fx.rnd(-0.1, 0.1), fx.rnd(0.6, 1.2), fx.rnd(0, 0.3)], life: fx.rnd(0.3, 0.7), size: fx.rnd(0.12, 0.28), color: Math.random() < 0.5 ? '#ff7a1a' : '#ffcc33', grow: -0.5, alpha: 0.9 })
    }
    if (Math.random() < (1 + oven.roar * 8) * dt) sfx.crackle()
    if (Math.random() < oven.roar * 6 * dt) fx.soft.emit({ pos: [ox + O.x + fx.rnd(-0.3, 0.3), 2.0, oz + O.z + 1.3], vel: [0, 0.5, 0.15], life: 1.6, size: 0.25, grow: 2, color: '#9a9a9a', alpha: 0.28, drag: 0.6 })
  }
  // The most urgent slot: a done one (longest first), else the bake closest to done (yours first).
  function ovenFocus() {
    let best = -1
    let score = -1
    share.slots.forEach((s, i) => {
      const sc = s.state === 'done' ? 10 + s.t : s.state === 'bake' ? Math.min(1, s.t / s.bake) + (s.owner === share.me ? 1 : 0) : -1
      if (sc > score) {
        score = sc
        best = i
      }
    })
    return best
  }

  // --- Selling ------------------------------------------------------------------------------------------------------
  let streak = 0
  let streakT = 0
  let vipCooldown = 0
  let playTime = 0
  const mult = () => {
    const c = K.cashMult
    return Math.min(c.max, 1 + Math.floor(playTime / c.every) * c.step)
  }
  const streakMult = () => 1 + Math.min(K.streak.max - 1, streak * K.streak.step)
  const teamMult = () => 1 + Math.max(0, teamSize() - 1) * PROGRESS.teamBonus
  const boostMult = () => (progress.boostLeft() > 0 ? PROGRESS.boostMult : 1)
  // everything that multiplies kitchen cash on top of the play-time multiplier
  const friendMult = () => (friendHere() ? 1 + PROGRESS.friendBonus : 1)
  const bossMult = () => (S.bossFreed ? 1 + K.boss.raise : 1) // The Boss's raise (rescue.js)
  const bonusMult = () => perks().cash * progress.rebirthMult() * teamMult() * boostMult() * friendMult() * bossMult()
  // --- Quality: 1..3 stars from prep speed + oven timing ------------------------------------------
  function qualityOf(item) {
    const Q = K.quality
    const prep = item.machine ? Q.machinePrep : Math.max(0, Math.min(1, 1 - (item.prepTime - Q.parPrep) / (Q.slowPrep - Q.parPrep)))
    const bake = item.bakeScore ?? 0.7 // the conveyor oven: a steady, decent bake
    return (prep + bake) / 2
  }
  function starsOf(item) {
    if (item.burnt) return 1
    const q = qualityOf(item)
    const st = K.quality.stars
    return q >= st[1] ? 3 : q >= st[0] ? 2 : 1
  }
  const starsText = (n) => `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`
  // recipe id of a pizza ('plain' = cheese only)
  const recipeIdOf = (item) => (item.toppings ? (typeof item.toppings === 'object' ? item.toppings.id : 'toppings') : 'plain')
  // c (optional): the customer, for orders / types. Returns the price; `why` collects bonus labels.
  function priceOf(item, vip, c = null, why = []) {
    const pk = perks()
    const top = item.toppings ? (typeof item.toppings === 'object' ? item.toppings.bonus : K.toppingsBonus) : 0
    let p = K.pizzaPrice + top + pk.flat
    if (item.golden) p *= K.goldenMult
    if (owns('mixer')) p *= 2
    if (vip) p *= K.bell.mult + pk.vip
    const stars = starsOf(item)
    p *= K.quality.tips[stars - 1]
    if (item.burnt) p *= K.quality.burntMult
    if (c) {
      const T = K.customerTypes
      if (c.order) {
        const right = c.order === recipeIdOf(item)
        p *= right ? K.orders.right : K.orders.wrong
        why.push(right ? 'RIGHT ORDER' : 'WRONG ORDER')
      }
      if (c.kind === 'kid') {
        p *= T.kid.tip
        why.push('KID TIP')
      } else if (c.kind === 'regular') {
        p *= T.regular.tip
        why.push('REGULAR')
      } else if (c.kind === 'critic') {
        const ok = stars >= T.critic.needStars
        p *= ok ? T.critic.mult : T.critic.miss
        why.push(ok ? 'CRITIC LOVED IT' : 'CRITIC UNIMPRESSED')
      }
    }
    return Math.round(p * mult() * streakMult() * bonusMult())
  }
  // Pizzeria rating (1..5): nudged toward each pizza's stars (x5/3).
  function rate(stars) {
    const R = K.rating
    S.rating = Math.max(1, Math.min(5, S.rating + ((stars / 3) * 5 - S.rating) * R.weight))
  }
  const ratingRate = () => {
    const R = K.rating
    return R.rateAt1 + ((S.rating - 1) / 4) * (R.rateAt5 - R.rateAt1)
  }
  // $ earned over the last stretch of play (the Manager's pay rate, progress.trackEarnRate)
  const rateWindow = { earned: 0, t: 0 }
  // First-time tutorial: the first thing built or bought after the first sale pays a bonus.
  function finishTutorial() {
    if (S.tut === 'done') return
    S.tut = 'done'
    const R = PROGRESS.tutorialReward
    S.cash += R.cash
    progress.addWins(R.wins)
    ui.setCash(S.cash, true)
    setTimeout(() => ui.banner('Your first upgrade!', `Bonus: +$${R.cash}  ·  +${R.wins} Wins. Keep upgrading to earn more!`, 'green'), 2600)
  }
  // Every $ the kitchen pays goes through here: today's goal, lifetime stats and the Wins share.
  function earn(n, kind = 'sale') {
    n = Math.round(n)
    if (!(n > 0)) return
    S.cash += n
    S.todayEarn = (S.todayEarn || 0) + n
    P.stats.earned += n
    if (kind === 'catch') S.todayCatch = (S.todayCatch || 0) + 1
    S.dayStats.earned += n
    S.dayStats.wins += progress.winsFromCash(n)
    rateWindow.earned += n
    dirty = true
    ui.setCash(S.cash, true)
    checkGoal()
  }
  // --- Daily goal: one per in-game day; the kind rotates so days differ ---------------------------
  function goalOf(day) {
    const G = K.goals
    const kinds = ['sell', 'earn', 'sell', 'streak', 'catch']
    let kind = day <= 2 ? 'sell' : kinds[day % kinds.length]
    if (kind === 'catch' && !S.anomalyTut) kind = 'sell'
    const reward = day * G.reward
    if (kind === 'earn') {
      const count = day * G.earnPerDay
      return { kind, count, reward, text: `Earn $${count.toLocaleString()}`, done: S.todayEarn || 0 }
    }
    if (kind === 'streak') {
      const count = Math.min(G.streakCap, 2 + Math.floor(day / 3))
      return { kind, count, reward, text: `Sell ${count} in a row`, done: S.todayStreak || 0 }
    }
    if (kind === 'catch') {
      const count = Math.min(G.catchCap, 1 + Math.floor(day / 6))
      return { kind, count, reward, text: `Catch ${count} anomal${count > 1 ? 'ies' : 'y'}`, done: S.todayCatch || 0 }
    }
    const count = Math.min(G.sellCap, day * 2)
    return { kind: 'sell', count, reward, text: `Sell ${count} pizzas`, done: S.today }
  }
  function checkGoal() {
    const g = goalOf(S.day)
    if (S.goalClaimed || g.done < g.count) return
    S.goalClaimed = true
    S.cash += g.reward
    P.stats.earned += g.reward
    const wins = progress.addWins(PROGRESS.goalWins * S.day)
    dirty = true
    ui.setCash(S.cash, true)
    sfx.fanfare()
    ui.banner('Daily goal complete!', `+$${g.reward.toLocaleString()}  ·  +${wins.toLocaleString()} Wins`)
  }
  const tmpL = new Vector3()
  function sell(c) {
    const item = held
    setHeld(null)
    if (c.anomaly) {
      // it was never a customer: it takes the pizza and gets you
      c.state = 'paying'
      fly(item, (() => {
        const a = new Object3D()
        customers.handAt(c, a.position)
        root.add(a)
        return a
      })(), {
        dur: 0.4,
        arc: 0.4,
        onDone() {
          const a = item.obj.parent
          a?.remove(item.obj)
          item.dispose()
          if (a && a !== root) root.remove(a)
          customers.vanish(c)
          gotYou(c, 'It took your pizza')
        },
      })
      return
    }
    const anchor = new Object3D()
    customers.handAt(c, tmpL)
    anchor.position.copy(tmpL)
    root.add(anchor)
    c.state = 'paying'
    fly(item, anchor, {
      dur: 0.45,
      arc: 0.45,
      onDone() {
        const why = []
        const money = priceOf(item, c.vip, c, why)
        const stars = starsOf(item)
        const rid = recipeIdOf(item)
        const rightOrder = !c.order || c.order === rid
        item.obj.parent?.remove(item.obj)
        item.dispose()
        root.remove(anchor)
        // their reaction: stars, the order, the critic
        const T = K.customerTypes
        const line =
          c.kind === 'critic' ? (stars >= T.critic.needStars ? 'Magnifique! 5 stars!' : 'Hmm... mediocre.') : !rightOrder ? "That's not what I ordered..." : item.burnt ? 'Is this... burnt?' : stars === 3 ? 'PERFECT!! ★★★' : null
        customers.serve(c, line)
        streak = streakT > 0 ? streak + 1 : 1
        streakT = K.streak.window
        S.sold++
        S.today++
        S.todayStreak = Math.max(S.todayStreak || 0, streak)
        P.stats.sold++
        rate(c.kind === 'critic' && stars < T.critic.needStars ? 1 : rightOrder ? stars : Math.max(1, stars - 1))
        // lifetime counters (achievements, quests) + the collection book
        progress.count('sold')
        if (stars === 3) progress.count('perfect')
        if (item.golden) progress.count('golden')
        if (c.vip) progress.count('vips')
        if (c.order && rightOrder) progress.count('orders')
        if (c.kind === 'kid') progress.count('kids')
        if (c.kind === 'critic' && stars >= T.critic.needStars) progress.count('critics')
        progress.bookAdd('recipes', rid)
        progress.bookAdd('customers', c.vip ? 'vip' : c.kind || 'normal')
        if (item.golden) progress.bookAdd('kitchen', 'golden')
        if (stars === 3) progress.bookAdd('kitchen', 'perfect')
        P.regulars[c.name] = (P.regulars[c.name] || 0) + 1
        S.dayStats.sold++
        S.dayStats.stars += stars
        S.dayStats.best = Math.max(S.dayStats.best, streak)
        if (stars === 3) S.dayStats.perfect++
        if (S.tut === '') S.tut = 'buy'
        onSale()
        sfx.cash()
        const w = new Vector3(c.x + O.x, 1.4, c.z + O.z)
        fx.burst(w.x, w.y, w.z, { n: 30, speed: [1.5, 3.5], up: 2.5, colors: ['#ffe14a', '#7dff6a', '#ffffff'], size: [0.08, 0.16], life: [0.6, 1.1], gravity: -6 })
        if (c.vip) vipShow(c)
        else if (stars === 3) fx.burst(w.x, w.y + 0.6, w.z, { n: 16, speed: [1, 2.5], up: 2, color: '#ffe066', size: [0.14, 0.24], life: [0.7, 1.1], gravity: -3, shape: fx.SPARK })
        ui.popMoney(money, c.vip, `${starsText(stars)}${why.length ? `  ${why.join(' · ')}` : ''}`)
        earn(money)
      },
    })
  }

  // --- Dropping + picking up -----------------------------------------------------------------------------------------
  const dropped = [] // { item, body }
  const fwd = new Vector3()
  function drop() {
    if (shooting.dropBody()) return
    if (!held || flying(held) || prep.active || gunOut) return
    const item = held
    setHeld(null)
    dropItem(item)
  }
  // Throws an item out in front of you (Q, or a pizza that found no room in your hotbar).
  function dropItem(item) {
    cancelFlight(item)
    item.obj.visible = true
    if (!item.obj.parent) {
      handAnchor().getWorldPosition(wp)
      item.obj.position.copy(wp)
      scene.add(item.obj)
    }
    camera.getWorldDirection(fwd)
    fwd.y = 0
    fwd.normalize()
    item.obj.getWorldPosition(wp)
    scene.attach(item.obj)
    item.obj.rotation.set(0, 0, 0)
    item.obj.position.set(player.position.x + fwd.x * 1.1, player.position.y + 1.2, player.position.z + fwd.z * 1.1)
    const shape = item.flat ? RAPIER.ColliderDesc.cylinder(0.035, PIZZA_R) : RAPIER.ColliderDesc.ball(DOUGH_R * 0.85)
    if (!item.flat) item.obj.children.forEach((c) => c === item.ball && (c.position.y = 0))
    const body = addDynamic(item.obj, shape, { density: 0.6, friction: 0.8, restitution: 0.25, linearDamping: 0.3, angularDamping: 0.6 })
    body.setLinvel({ x: fwd.x * 2.5, y: 1.5, z: fwd.z * 2.5 }, true)
    dropped.push({ item, body })
    sfx.thud()
    if (dropped.length > K.maxDropped) {
      const old = dropped.shift()
      old.item.obj.getWorldPosition(wp)
      fx.burst(wp.x, wp.y, wp.z, { n: 12, color: '#ffffff', layer: 'soft', size: [0.2, 0.35], speed: [0.5, 1.5], gravity: 0.5, shape: fx.DOT })
      unbindMesh(old.item.obj)
      removeBody(old.body)
      scene.remove(old.item.obj)
      old.item.dispose()
    }
  }
  function pickUp(d) {
    dropped.splice(dropped.indexOf(d), 1)
    unbindMesh(d.item.obj)
    removeBody(d.body)
    if (!d.item.flat) d.item.ball.position.y = DOUGH_R * 0.5
    sfx.grab(d.item.golden)
    toHand(d.item)
  }
  ui.onDrop(drop)

  // --- Upgrades board ------------------------------------------------------------------------------------------------
  const boardItems = []
  {
    const mk = (id, x, build) => {
      const g = new Group()
      build(g)
      g.position.set(x, 2.15, 0.18)
      room.board.add(g)
      const up = K.upgrades.find((u) => u.id === id)
      const lbl = pillSign(`${up.name}  $${up.price.toLocaleString()}`, SCHEMES.cyan, { width: 1.5, aspect: 0.22 })
      lbl.sprite.position.set(x, 1.3, 0.2)
      room.board.add(lbl.sprite)
      boardItems.push({ id, g, lbl, up })
    }
    const red = new MeshStandardMaterial({ color: '#d8342c', roughness: 0.4 })
    const white = new MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.4 })
    const orange = new MeshStandardMaterial({ color: '#ff9a2a', roughness: 0.4 })
    mk('scoop', -1.6, (g) => {
      const bowl = new Mesh(new SphereGeometry(0.28, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.steel)
      bowl.rotation.x = Math.PI * 0.6
      const handle = new Mesh(new CylinderGeometry(0.05, 0.05, 0.45, 10), red)
      handle.rotation.z = Math.PI / 2
      handle.position.x = -0.45
      g.add(bowl, handle)
    })
    mk('magnet', 0, (g) => {
      const u = new Mesh(new TorusGeometry(0.25, 0.09, 12, 24, Math.PI), red)
      u.rotation.z = Math.PI / 2
      for (const s of [-1, 1]) {
        const tip = new Mesh(new CylinderGeometry(0.09, 0.09, 0.16, 12), m.steel)
        tip.position.set(0.08, s * 0.25, 0)
        tip.rotation.z = Math.PI / 2
        g.add(tip)
      }
      g.add(u)
    })
    mk('vacuum', 1.6, (g) => {
      const body = new Mesh(new CylinderGeometry(0.17, 0.17, 0.55, 16), white)
      body.rotation.z = Math.PI / 2
      const ring = new Mesh(new TorusGeometry(0.18, 0.04, 8, 20), orange)
      ring.rotation.y = Math.PI / 2
      ring.position.x = -0.2
      const nozzle = new Mesh(new CylinderGeometry(0.06, 0.1, 0.3, 12), m.steelDark)
      nozzle.rotation.z = Math.PI / 2
      nozzle.position.x = 0.42
      g.add(body, ring, nozzle)
    })
    for (const b of boardItems) b.g.traverse((o) => o.isMesh && (o.castShadow = true))
  }
  function buy(id) {
    const up = K.upgrades.find((u) => u.id === id)
    if (!up || owns(id)) return false
    if (up.needs && !owns(up.needs)) {
      sfx.error()
      hud.toast(`Buy the ${K.upgrades.find((u) => u.id === up.needs)?.name ?? 'first one'} first`)
      return false
    }
    if (S.cash < up.price) {
      sfx.error()
      hud.toast(`Need $${(up.price - S.cash).toLocaleString()} more`)
      return false
    }
    S.cash -= up.price
    S.owned.push(id)
    dirty = true
    save()
    sfx.cash()
    ui.setCash(S.cash, true)
    ui.banner(`${up.name}!`, up.flame ? 'Now go melt the dough on the cold room door (behind the kitchen)!' : up.desc)
    refreshBoard()
    if (S.tut === 'buy') finishTutorial()
    return true
  }
  function refreshBoard() {
    for (const b of boardItems) b.lbl.set(owns(b.id) ? `${b.up.name}  OWNED` : `${b.up.name}  $${b.up.price.toLocaleString()}`, owns(b.id) ? SCHEMES.green : SCHEMES.cyan)
  }
  refreshBoard()

  // --- Tools (Dough Scoop / Magnet / Vacuum) -----------------------------------------------------------------------
  // The best tool you own sets how many dough balls one grab takes; the spares go in your dough bag
  // (S.bag, S.bagGold of them golden) and come to your hands one by one.
  const TOOLS = K.upgrades.filter((u) => u.tool)
  const toolDough = () => TOOLS.reduce((n, u) => (owns(u.id) ? Math.max(n, u.dough) : n), 1)
  const toolReach = () => (owns('vacuum') ? K.vacuumReach : owns('magnet') ? K.magnetReach : K.reach + 0.6)
  function buyWithWins(id) {
    const up = K.upgrades.find((u) => u.id === id && (u.tool || u.flame))
    if (!up?.wins || owns(id)) return false
    if (!progress.spendWins(up.wins)) {
      sfx.error()
      hud.toast(`Need ${(up.wins - P.wins).toLocaleString()} more Wins`)
      return false
    }
    P.owned.push(`tool-${id}`)
    progress.save()
    sfx.cash()
    ui.banner(`${up.name}!`, up.flame ? 'Now go melt the dough on the cold room door (behind the kitchen)!' : up.desc)
    refreshBoard()
    if (S.tut === 'buy') finishTutorial()
    return true
  }
  const bagGeo = doughGeometry(2, 11)
  const sucks = [] // spare balls flying from the pile into your bag
  const suckTo = new Vector3()
  function gatherExtras(from, n) {
    if (n <= 0) return 0
    const b0 = pile.balls[from]
    const pick = []
    pile.balls.forEach((b, i) => {
      if (i !== from && b.state === 'on') pick.push([i, Math.hypot(b.x - b0.x, b.y - b0.y, b.z - b0.z) - (b.top ? 5 : 0)])
    })
    pick.sort((a, b) => a[1] - b[1])
    let got = 0
    for (const [i] of pick.slice(0, n)) {
      const b = pile.balls[i]
      const golden = pile.take(i)
      S.bag++
      if (golden) S.bagGold++
      S.dough = Math.max(0, S.dough - 1)
      const mesh = new Mesh(bagGeo, golden ? m.golden : m.dough)
      mesh.scale.setScalar(b.r)
      mesh.position.set(b.x + O.x, b.y, b.z + O.z)
      scene.add(mesh)
      sucks.push({ mesh, from: mesh.position.clone(), r: b.r, t: -got * 0.05, dur: 0.38 + Math.random() * 0.12, golden })
      got++
    }
    dirty = true
    return got
  }
  function updateSucks(dt) {
    if (!sucks.length) return
    handAnchor().getWorldPosition(suckTo)
    for (let i = sucks.length - 1; i >= 0; i--) {
      const s = sucks[i]
      s.t += dt
      if (s.t < 0) continue
      const k = Math.min(1, s.t / s.dur)
      const e = k * k * (3 - 2 * k)
      s.mesh.position.lerpVectors(s.from, suckTo, e)
      s.mesh.position.y += Math.sin(Math.PI * k) * 0.7
      s.mesh.scale.setScalar(s.r * (1 - 0.65 * k))
      s.mesh.rotation.x += dt * 9
      if (owns('vacuum') && Math.random() < dt * 30) fx.soft.emit({ pos: [s.mesh.position.x, s.mesh.position.y, s.mesh.position.z], vel: [0, 0.2, 0], life: 0.35, size: 0.08, grow: 0.5, color: '#f6efe0', alpha: 0.45, gravity: 0 })
      if (k >= 1) {
        scene.remove(s.mesh)
        sucks.splice(i, 1)
        if (s.golden) fx.burst(suckTo.x, suckTo.y, suckTo.z, { n: 8, speed: [0.3, 1], up: 0.5, colors: ['#ffe066', '#ffffff'], size: [0.04, 0.08], life: [0.3, 0.5], gravity: -2, shape: fx.SPARK, layer: 'glow' })
        if (i === 0) sfx.squish(1.4)
      }
    }
  }
  // Next dough from the bag into empty hands (E with nothing to use, the bag button, or by itself
  // right after your hands were freed by the oven / a sale / the conveyor).
  let popSoon = -1
  let afterSale = false // a sale freed your hands: the next pizza in your hotbar comes up first
  function popBag() {
    if (!S.bag || held || shooting.carrying || prep.active || gunOut || night.busy) return false
    const golden = S.bagGold > 0
    if (golden) S.bagGold--
    S.bag--
    dirty = true
    const item = new PizzaItem(golden, recipe())
    handAnchor().getWorldPosition(suckTo)
    item.obj.position.set(suckTo.x, suckTo.y - 0.5, suckTo.z)
    scene.add(item.obj)
    sfx.grab(golden)
    if (golden) ui.banner('Golden dough!', `${K.goldenMult}x cash for this pizza`)
    toHand(item, { dur: 0.25, arc: 0.2 })
    return true
  }
  ui.onBag(popBag)
  // A signed-in player's server save replaced S (progress.js): build what it owns, re-read the rest.
  progress.onChange(() => {
    if (S.conveyor && !conveyor.built) conveyor.build(false)
    for (const mc of K.machines) if (owns(mc.id) && !conveyor.has(mc.id)) conveyor.buildMachine(mc.id, false)
    showPads()
    refreshBoard()
    ui.setCash(S.cash)
    ui.setGun(S.gun, gunOut)
    lastDayMinute = -1
  })
  // Spark Trail (lobby shop): golden sparkles behind you while you move.
  let trailT = 0
  function trail(dt) {
    if (Math.hypot(player.velocity.x, player.velocity.z) < 0.5) return
    trailT += dt
    const p = player.renderPosition
    for (; trailT > 0.035; trailT -= 0.035) fx.glow.emit({ pos: [p.x + fx.rnd(-0.3, 0.3), p.y + fx.rnd(0.05, 0.5), p.z + fx.rnd(-0.3, 0.3)], vel: [0, fx.rnd(0.3, 0.9), 0], life: fx.rnd(0.5, 0.9), size: fx.rnd(0.05, 0.1), color: Math.random() < 0.6 ? '#ffe066' : '#ffffff', shape: fx.SPARK, twinkle: 10, gravity: -0.5 })
  }
  function ringBell(auto = false) {
    if (vipCooldown > 0) return
    if (S.cash < K.bell.price) {
      if (auto) return
      sfx.error()
      hud.toast(`The VIP bell costs $${K.bell.price}`)
      return
    }
    S.cash -= K.bell.price
    dirty = true
    ui.setCash(S.cash, true)
    vipCooldown = Math.max(5, K.bell.cooldown - perks().bellCd)
    sfx.bell()
    customers.callVip()
    room.bell.dome.position.y = 0.03
    hud.toast(`${auto ? 'VIP Sign: ' : ''}A VIP is on the way! They pay ${K.bell.mult + perks().vip}x`)
  }

  // Recipes: bought in order (the best owned goes on every pizza); Midnight needs a night survived.
  function recipeLock(r, i) {
    if (owns(r.id)) return 'Owned'
    if (i > 0 && !r.season && !owns(RECIPES[i - 1].id)) return `After ${RECIPES[i - 1].name}`
    if (r.night && P.stats.bestNight < r.night) return `Survive night ${r.night}`
    return null
  }
  function buyRecipe(i) {
    const r = RECIPES[i]
    if (!r || recipeLock(r, i)) return false
    if (S.cash < r.price) {
      sfx.error()
      hud.toast(`Need $${(r.price - S.cash).toLocaleString()} more`)
      return false
    }
    S.cash -= r.price
    S.owned.push(r.id)
    save()
    sfx.cash()
    ui.setCash(S.cash, true)
    ui.banner(`${r.name}!`, r.desc)
    if (S.tut === 'buy') finishTutorial()
    return true
  }

  ui.onRecipe(cycleRecipe)

  // Cosmetics (lobby shop): the kitchen theme tints walls / trim / counter; the box colour.
  const mats = materials()
  const BASE = { wall: mats.wall.color.clone(), trim: mats.trim.color.clone(), counter: mats.counterRed.color.clone(), box: mats.pizzaBox?.color.clone() }
  function applyCosmetics() {
    const th = progress.cosm('theme')
    mats.wall.color.copy(BASE.wall)
    mats.trim.color.copy(BASE.trim)
    mats.counterRed.color.copy(BASE.counter)
    if (th?.wall) mats.wall.color.set(th.wall)
    if (th?.trim) mats.trim.color.set(th.trim)
    if (th?.counter) mats.counterRed.color.set(th.counter)
    const bx = progress.cosm('box')
    if (bx?.color) mats.pizzaBox.color.set(bx.color)
    else mats.pizzaBox.color.copy(BASE.box)
  }
  applyCosmetics()

  // The Manager's pay for the time you were away (shown when you next walk in).
  let managerNote = progress.managerPay()

  // --- The Boss (rescue.js): trapped in the cold room until you melt the dough with the Flamethrower ---
  if (S.bossFreed) room.coldRoom.setFreed()
  const rescue = createRescue({
    cold: room.coldRoom,
    fx,
    camera,
    player,
    setStunned,
    sfx,
    ui,
    // He walked out: pay back part of the Flamethrower now, and the raise (bossMult) from here on.
    onFreed() {
      const R = K.boss.reward
      S.bossFreed = true
      S.cash += R.cash
      const wins = progress.addWins(R.wins)
      dirty = true
      save()
      progress.flush?.()
      ui.setCash(S.cash, true)
      setTimeout(() => ui.banner('THE BOSS IS FREE!', `+$${R.cash.toLocaleString()}  ·  +${(wins || R.wins).toLocaleString()} Wins  ·  +${Math.round(K.boss.raise * 100)}% on every pizza, forever`, 'green'), 900)
    },
    // what he says when you talk to him: your next goal first, then tips
    tips() {
      const nx = nextUnlock()
      const goal = nx ? (S.cash >= nx.price ? `Go buy the ${nx.name}!` : `Next: ${nx.name}, $${(nx.price - S.cash).toLocaleString()} to go!`) : 'Time for a rebirth, chef!'
      return [goal, 'Pull it the moment it dings!', 'Golden dough sells for 3x!', 'Never serve anyone who looks... wrong.', `Your raise: +${Math.round(K.boss.raise * 100)}% per pizza!`]
    },
  })

  // The cheapest thing you can buy next (the HUD's NEXT bar).
  function nextUnlock() {
    // freeing The Boss is the first big goal once you own something
    const flame = K.upgrades.find((u) => u.flame)
    if (!S.bossFreed && !owns(flame.id) && S.tut === 'done') return flame
    const c = []
    const ni = nextBuild()
    if (ni >= 0 && BUILDS[ni].price) c.push(BUILDS[ni])
    for (const u of K.upgrades) if (!owns(u.id) && !(u.flame && S.bossFreed) && !(u.needs && !owns(u.needs))) c.push(u)
    RECIPES.forEach((r, i) => {
      if (!recipeLock(r, i)) c.push(r)
    })
    if (owns('mixer')) c.push({ name: `Rebirth ${P.rebirths + 1}`, price: progress.rebirthPrice() })
    return c.sort((a, b) => a.price - b.price)[0] ?? null
  }

  // End of a day: what you did, and what is next.
  function daySummary(d) {
    if (hud.isPanelOpen() || prep.active) return setTimeout(() => daySummary(d), 2500)
    const avg = d.sold ? d.stars / d.sold : 0
    const nx = nextUnlock()
    const tile = (em, label, v) => `<div class="card"><div class="em">${em}</div><div class="kdesc">${label}</div><div class="t" style="font-size:inherit">${v}</div></div>`
    hud.showPanel(
      `<h2 class="t">DAY ${d.day} COMPLETE!</h2><p class="sub">${'★'.repeat(Math.round(avg))}${'☆'.repeat(3 - Math.round(avg))}  average pizza  ·  rating ${S.rating.toFixed(1)}★</p>
      <div class="grid">${tile('🍕', 'Pizzas sold', d.sold)}${tile('💵', 'Cash earned', `$${d.earned.toLocaleString()}`)}${tile('🪙', 'Wins earned', d.wins.toLocaleString())}${tile('⭐', '3-star pizzas', d.perfect)}${tile('🔥', 'Best streak', d.best)}${tile('📅', 'Next day', goalOf(S.day).text)}</div>
      ${nx ? `<p class="sub">NEXT UNLOCK: <b>${nx.name}</b>  $${Math.min(S.cash, nx.price).toLocaleString()} / $${nx.price.toLocaleString()}</p><div class="k-sumbar"><div style="width:${Math.round(Math.min(1, S.cash / nx.price) * 100)}%"></div></div>` : ''}`,
    )
    sfx.fanfare()
  }

  // VIP served: a spotlight on them, coins raining over the counter and a cheer.
  const spot = new Mesh(new CylinderGeometry(0.25, 1.3, 4.2, 24, 1, true), new MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }))
  spot.visible = false
  root.add(spot)
  let spotT = 0
  function vipShow(c) {
    spot.position.set(c.x, 2.1, c.z)
    spot.visible = true
    spotT = 2.2
    sfx.cheer()
    for (let i = 0; i < 3; i++) setTimeout(() => fx.burst(c.x + O.x + fx.rnd(-1, 1), 3.6, c.z + O.z + fx.rnd(-1, 1), { n: 26, speed: [0.5, 2], up: 0, colors: ['#ffd23a', '#fff2a0', '#ffb300'], size: [0.1, 0.18], life: [1, 1.6], gravity: -9, shape: fx.SPARK }), i * 220)
    ui.banner('VIP SERVED!', 'They loved it!', 'green')
  }
  function updateSpot(dt) {
    if (!spot.visible) return
    spotT -= dt
    spot.material.opacity = Math.max(0, Math.min(0.35, spotT * 0.3))
    spot.rotation.y += dt
    if (spotT <= 0) spot.visible = false
  }

  // Rebirth: needs the Golden Mixer + the price. Cash, day and the kitchen upgrades + recipes reset;
  // the conveyor line, revives and Wins stay; +cash forever and Wins now.
  let rebirthArmed = false
  function rebirthReady() {
    return owns('mixer') && S.cash >= progress.rebirthPrice()
  }
  function rebirth() {
    if (!rebirthReady()) return false
    P.rebirths++
    progress.checkAchievements()
    const wins = progress.addWins(PROGRESS.rebirth.wins * P.rebirths)
    const keep = new Set(K.machines.map((mc) => mc.id))
    S.owned = S.owned.filter((id) => keep.has(id))
    fitSlots() // the Pizza Racks are gone too
    S.cash = K.startCash + perks().start
    S.day = 1
    S.minutes = K.clock.start
    S.today = S.todayEarn = S.todayStreak = S.todayCatch = 0
    S.goalClaimed = false
    playTime = 0
    streak = 0
    lastDayMinute = -1
    night.onLeave()
    save()
    progress.flush()
    refreshBoard()
    ui.setCash(S.cash, true)
    sfx.fanfare()
    ui.banner(`REBIRTH ${P.rebirths}!`, `+${Math.round(PROGRESS.rebirth.cashBonus * 100 * P.rebirths)}% cash forever  ·  +${wins.toLocaleString()} Wins`, 'green')
    onTitle()
    night.onEnter(S.minutes, S.day)
    return true
  }

  // Night gear: revive packs + the revive pass ($ only, never gems/Robux).
  function nightRows(row) {
    const gear = K.upgrades.filter((u) => u.night).map(row).join('')
    const R = K.night.revive
    const pack = `<div class="card"><div class="t" style="font-size:inherit">${R.packCount} Revives</div><div class="kdesc">Get back up when something gets you at night (you have ${S.revives ?? 0})</div><span class="kcash">$${R.packPrice.toLocaleString()}</span><button class="go hit" data-night="pack" ${S.cash >= R.packPrice ? '' : 'disabled'}>${S.cash >= R.packPrice ? 'Buy' : 'Need $'}</button></div>`
    const pass = `<div class="card"><div class="t" style="font-size:inherit">Revive Pass</div><div class="kdesc">+${R.passFree} free revive every night, forever</div><span class="kcash">$${R.passPrice.toLocaleString()}</span><button class="go hit" data-night="pass" ${S.revivePass || S.cash < R.passPrice ? 'disabled' : ''}>${S.revivePass ? 'Owned' : S.cash >= R.passPrice ? 'Buy' : 'Need $'}</button></div>`
    return `<h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">NIGHT GEAR</h3><div class="grid">${gear}${pack}${pass}</div>`
  }
  function buyNight(kind) {
    const R = K.night.revive
    const price = kind === 'pass' ? R.passPrice : R.packPrice
    if ((kind === 'pass' && S.revivePass) || S.cash < price) {
      sfx.error()
      return false
    }
    S.cash -= price
    if (kind === 'pass') S.revivePass = true
    else S.revives = (S.revives ?? 0) + R.packCount
    save()
    sfx.cash()
    ui.setCash(S.cash, true)
    ui.banner(kind === 'pass' ? 'Revive Pass!' : `+${R.packCount} Revives!`, 'For when the night gets you')
    return true
  }

  // Kitchen shop panel (B): every upgrade and the conveyor line, priced in $ only.
  function lineRow(b, i) {
    const done = isBuilt(b)
    const next = i === nextBuild()
    const can = next && S.cash >= b.price
    const label = done ? 'Built' : !next ? `After ${BUILDS[i - 1].name}` : can ? (b.price ? 'Buy' : 'Build') : 'Need $'
    return `<div class="card"><div class="t" style="font-size:inherit">${b.name}</div><div class="kdesc">${b.desc}</div><span class="kcash">${b.price ? `$${b.price.toLocaleString()}` : 'FREE'}</span><button class="go hit" data-line="${i}" ${can && !done ? '' : 'disabled'}>${label}</button></div>`
  }
  // Tool art for the TOOLS tab cards.
  const TOOL_ART = {
    scoop: `<svg viewBox="0 0 100 100"><g transform="rotate(-28 52 54)"><rect x="10" y="40" width="50" height="30" rx="4" fill="#f4f6f8" stroke="#1b1f33" stroke-width="3.5"/><rect x="12" y="42" width="46" height="7" fill="#d5dbe3"/><rect x="58" y="49" width="9" height="12" fill="#9aa3ad" stroke="#1b1f33" stroke-width="3"/><rect x="65" y="46" width="30" height="18" rx="8" fill="#e0342c" stroke="#1b1f33" stroke-width="3.5"/><path d="M72 49v12M79 49v12M86 49v12" stroke="#a81e18" stroke-width="2.5"/></g></svg>`,
    magnet: `<svg viewBox="0 0 100 100"><g transform="rotate(-32 50 55)"><path d="M22 30v22a28 28 0 0 0 56 0V30H60v22a10 10 0 0 1-20 0V30z" fill="#e2332b" stroke="#1b1f33" stroke-width="3.5" stroke-linejoin="round"/><path d="M27 54a23 23 0 0 0 9 16" stroke="#ff8f86" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="22" y="16" width="18" height="15" fill="#f4f6f8" stroke="#1b1f33" stroke-width="3.5"/><rect x="60" y="16" width="18" height="15" fill="#f4f6f8" stroke="#1b1f33" stroke-width="3.5"/></g></svg>`,
    vacuum: `<svg viewBox="0 0 100 100"><ellipse cx="50" cy="81" rx="30" ry="10" fill="#2a2e3a" stroke="#1b1f33" stroke-width="3"/><path d="M26 75C24 53 34 41 50 41s26 12 24 34z" fill="#f4f6f8" stroke="#1b1f33" stroke-width="3.5"/><rect x="24" y="67" width="52" height="9" rx="3" fill="#3a3f4f" stroke="#1b1f33" stroke-width="3"/><rect x="57" y="69" width="10" height="5" rx="2" fill="#3fe0ff"/><path d="M38 43C33 17 66 13 62 41" stroke="#1b1f33" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M38 43C33 17 66 13 62 41" stroke="#ff8a1f" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M33 56c2-6 6-9 12-10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`,
  }
  TOOL_ART.flamethrower = `<svg viewBox="0 0 100 100"><g transform="rotate(-18 50 50)"><path d="M70 38c10 4 22 0 26-8-2 10 2 16 0 22-3 9-16 12-26 6z" fill="#ffb21f" stroke="#1b1f33" stroke-width="3"/><path d="M76 42c6 2 12 0 15-4-1 6 0 9-2 12-3 4-9 5-13 2z" fill="#fff2a0"/><rect x="18" y="40" width="54" height="12" rx="5" fill="#2a2e3a" stroke="#1b1f33" stroke-width="3.5"/><rect x="22" y="52" width="10" height="20" rx="3" fill="#2a2e3a" stroke="#1b1f33" stroke-width="3"/><rect x="34" y="55" width="22" height="30" rx="10" fill="#e0342c" stroke="#1b1f33" stroke-width="3.5"/><path d="M40 62v16" stroke="#ff8f86" stroke-width="4" stroke-linecap="round"/><rect x="64" y="38" width="10" height="16" rx="3" fill="#e0342c" stroke="#1b1f33" stroke-width="3"/></g></svg>`
  // The Flamethrower: the story tool that frees The Boss (KITCHEN.boss), on its own wide card.
  function flameCard(u) {
    const have = owns(u.id)
    const R = K.boss.reward
    const state = S.bossFreed ? 'BOSS FREED' : have ? 'GO MELT THE DOOR!' : ''
    const buyBtn = state
      ? `<button class="kt-buy hit owned" disabled><span class="t">${state}</span></button>`
      : `<button class="kt-buy hit ${S.cash >= u.price ? '' : 'off'}" data-id="${u.id}"><i>${ICON.dollar}</i><span class="t">${u.price.toLocaleString()}</span></button>`
    const winsBtn = !state ? `<button class="kt-wins hit ${P.wins >= u.wins ? '' : 'off'}" data-wins="${u.id}"><i>${SVG.coin}</i><span class="t">${u.wins.toLocaleString()}</span></button>` : ''
    return `<div class="ktool kt-flame${have || S.bossFreed ? ' have' : ''}"><div class="t kt-name">${u.name}</div><div class="kt-art">${TOOL_ART.flamethrower}</div><div class="t kt-desc">${u.desc}<small>The Boss pays you back $${R.cash.toLocaleString()} + ${R.wins} Wins and gives you a +${Math.round(K.boss.raise * 100)}% raise on every pizza, forever.</small></div><div class="kt-dough"><span class="t">FREE THE BOSS</span></div>${buyBtn}${winsBtn}</div>`
  }
  let shopTab = 'tools'
  function toolCard(u) {
    const have = owns(u.id)
    const best = have && toolDough() === u.dough
    const can = S.cash >= u.price
    const buyBtn = have
      ? `<button class="kt-buy hit owned" disabled><span class="t">${best ? 'EQUIPPED' : 'OWNED'}</span></button>`
      : `<button class="kt-buy hit ${can ? '' : 'off'}" data-id="${u.id}"><i>${ICON.dollar}</i><span class="t">${u.price.toLocaleString()}</span></button>`
    const winsBtn = u.wins && !have ? `<button class="kt-wins hit ${P.wins >= u.wins ? '' : 'off'}" data-wins="${u.id}"><i>${SVG.coin}</i><span class="t">${u.wins.toLocaleString()}</span></button>` : ''
    return `<div class="ktool kt-${u.id}${have ? ' have' : ''}"><div class="t kt-name">${u.name}</div><div class="kt-art">${TOOL_ART[u.id] ?? ''}</div><div class="t kt-desc">${u.desc}${u.extra ? `<small>${u.extra}</small>` : ''}</div><div class="kt-dough"><i>${ICON.dough}</i><span class="t">x${u.dough} dough</span></div>${buyBtn}${winsBtn}</div>`
  }
  function shopPanel() {
    const row = (u) => {
      const have = owns(u.id)
      const lock = u.needs && !owns(u.needs) ? `After ${K.upgrades.find((x) => x.id === u.needs)?.name ?? ''}` : ''
      return `<div class="card"><div class="t" style="font-size:inherit">${u.name}</div><div class="kdesc">${u.desc}</div><span class="kcash">$${u.price.toLocaleString()}</span><button class="go hit" data-id="${u.id}" ${have || lock || S.cash < u.price ? 'disabled' : ''}>${have ? 'Owned' : lock || (S.cash >= u.price ? 'Buy' : 'Need $')}</button></div>`
    }
    const recipeRow = (r, i) => {
      const lock = recipeLock(r, i)
      const can = !lock && S.cash >= r.price
      return `<div class="card"><div class="t" style="font-size:inherit">${r.name}</div><div class="kdesc">${r.desc}</div><span class="kcash">$${r.price.toLocaleString()}</span><button class="go hit" data-recipe="${i}" ${can ? '' : 'disabled'}>${lock ?? (can ? 'Buy' : 'Need $')}</button></div>`
    }
    const H = (t) => `<h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">${t}</h3>`
    const rbPrice = progress.rebirthPrice()
    const rbNext = Math.round(PROGRESS.rebirth.cashBonus * 100 * (P.rebirths + 1))
    const rbLabel = !owns('mixer') ? 'Needs Golden Mixer' : S.cash < rbPrice ? 'Need $' : rebirthArmed ? 'Tap again to confirm' : 'Rebirth'
    const rebirthCard = `<div class="card ${rebirthArmed ? 'sel' : ''}"><div class="t" style="font-size:inherit">Rebirth ${P.rebirths + 1}</div><div class="kdesc">+${rbNext}% cash forever and +${(PROGRESS.rebirth.wins * (P.rebirths + 1)).toLocaleString()} Wins. Resets cash, day, upgrades and recipes (the conveyor line, revives and Wins stay)</div><span class="kcash">$${rbPrice.toLocaleString()}</span><button class="go hit" data-rebirth="1" ${rebirthReady() ? '' : 'disabled'}>${rbLabel}</button></div>`
    const upgradesHtml = `<p class="sub">Your cash: <span class="kcash">$${S.cash.toLocaleString()}</span>  ·  Wins: ${P.wins.toLocaleString()}  ·  Rating ${S.rating.toFixed(1)}★${P.rebirths ? `  ·  Rebirth bonus x${progress.rebirthMult().toFixed(2)}` : ''}</p>${H('UPGRADES')}<div class="grid">${K.upgrades.filter((u) => !u.night && !u.tool && !u.flame).map(row).join('')}</div>${H(`RECIPES${SEASON ? ` · ${SEASON.name}` : ''} <span class="kdesc">(pick what goes on new pizzas with the recipe button or T)</span>`)}<div class="grid">${RECIPES.map(recipeRow).join('')}</div>${H('CONVEYOR LINE')}<div class="grid">${BUILDS.map(lineRow).join('')}</div>${nightRows(row)}${H('REBIRTH')}<div class="grid">${rebirthCard}</div>`
    const head = `<div class="kshop-top"><div class="t kshop-title">Kitchen Shop</div><button class="kshop-x hit" type="button" aria-label="Close">✕</button></div><div class="kshop-tabs"><button class="kshop-tab hit ${shopTab === 'tools' ? 'on' : ''}" data-tab="tools"><i>${TOOL_ART.scoop}</i><span class="t">Tools</span></button><button class="kshop-tab hit ${shopTab === 'upgrades' ? 'on' : ''}" data-tab="upgrades"><i class="kshop-up">⬆</i><span class="t">Upgrades</span></button><div class="kshop-cash"><i>${ICON.dollar}</i><span class="t">${S.cash.toLocaleString()}</span></div></div>`
    const body = shopTab === 'tools' ? `<div class="ktools">${K.upgrades.filter((u) => u.flame).map(flameCard).join('')}${TOOLS.map(toolCard).join('')}</div><p class="kshop-note">Your dough bag holds the extra dough: it comes to your hands one at a time (E or tap the bag). Wins: ${P.wins.toLocaleString()}</p>` : upgradesHtml
    hud.showPanel(
      head + body,
      (panel) => {
        panel.classList.add('kshop')
        panel.querySelector('.kshop-x').addEventListener('click', () => hud.closePanel())
        panel.querySelectorAll('.kshop-tab').forEach((b) =>
          b.addEventListener('click', () => {
            if (shopTab === b.dataset.tab) return
            shopTab = b.dataset.tab
            sfx.click()
            shopPanel()
          }),
        )
        panel.querySelectorAll('.kt-buy[data-id]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buy(b.dataset.id)) shopPanel()
          }),
        )
        panel.querySelectorAll('.kt-wins[data-wins]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buyWithWins(b.dataset.wins)) shopPanel()
          }),
        )
        panel.querySelectorAll('.go[data-recipe]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buyRecipe(+b.dataset.recipe)) shopPanel()
          }),
        )
        panel.querySelectorAll('.go[data-rebirth]').forEach((b) =>
          b.addEventListener('click', () => {
            if (!rebirthArmed) {
              rebirthArmed = true
              setTimeout(() => (rebirthArmed = false), 4000)
              sfx.click()
              return shopPanel()
            }
            rebirthArmed = false
            if (rebirth()) hud.closePanel()
          }),
        )
        panel.querySelectorAll('.go[data-night]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buyNight(b.dataset.night)) shopPanel()
          }),
        )
        panel.querySelectorAll('.go[data-id]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buy(b.dataset.id)) shopPanel()
          }),
        )
        panel.querySelectorAll('.go[data-line]').forEach((b) =>
          b.addEventListener('click', () => {
            if (buildLine(+b.dataset.line, 'shop')) shopPanel()
          }),
        )
      },
    )
  }

  // --- Anomalies: shooting, getting got, the tutorial ------------------------------------------------------------------
  const takeOut = COARSE_POINTER ? 'Tap the shotgun to take it out!' : 'Take out your shotgun! (Press 1)'
  let tutCalled = false
  // monster hours (midnight to 2 AM): no customers come in
  custHooks.closed = () => night.monsterHours
  custHooks.anomalyChance =() => (S.anomalyTut ? K.anomaly.chance : 0)
  // customer arrival rate: Neon Sign, Billboard Ad, Delivery Scooter
  // (and the pizzeria rating)
  custHooks.rate = () => (1 + K.upgrades.reduce((a, u) => a + (u.rate && owns(u.id) ? u.rate : 0), 0) + perks().rate) * ratingRate()
  // Who walks in: { kind, order, title, scale } (customers.js draws it). A name served often enough
  // is a regular; kids and (from minDay) food critics are rolled; everyone orders a recipe you make.
  custHooks.makeCustomer = (name, vip, anomaly) => {
    const T = K.customerTypes
    let kind = 'normal'
    if (!vip && !anomaly) {
      const r = Math.random()
      if (S.day >= T.critic.minDay && r < T.critic.chance) kind = 'critic'
      else if (r < T.critic.chance + T.kid.chance) kind = 'kid'
      else if ((P.regulars[name] || 0) >= T.regular.after) kind = 'regular'
    }
    const ch = recipeChoices()
    const order = ch.length > 1 ? ch[Math.floor(Math.random() * ch.length)] : null
    const title = vip ? 'VIP CUSTOMER' : kind === 'critic' ? 'FOOD CRITIC' : kind === 'kid' ? 'KID' : kind === 'regular' ? 'REGULAR' : 'CUSTOMER'
    let text = order ? `${RECIPE_EM[order] ?? '🍕'} ${recipeName(order)}` : ''
    // an anomaly's order is always a little wrong (a tell)
    if (anomaly && !anomaly.tutorial) text = glitchText(text || '🍕 Pizza')
    if (kind === 'critic') text = `${text || '🍕'} ★★★ only!`
    return { kind, order, title, text, patience: kind === 'kid' ? T.kid.patience : 0, scale: kind === 'kid' ? T.kid.scale : 1 }
  }
  // A kid waited too long: they leave, and the rating drops.
  custHooks.onLeft = (c) => {
    rate(1)
    hud.toast(`${c.name} got tired of waiting!`)
  }
  custHooks.onArrive = (c) => {
    if (c.anomaly && c.tutorial) {
      if (!S.gun) {
        S.gun = true
        dirty = true
        save()
      }
      sfx.sting()
      return
    }
    sfx.bell()
    ui.notify(c.vip ? 'A VIP arrived!' : 'New customer arrived!')
  }
  custHooks.onGotYou = (c) => gotYou(c)
  function gotYou(c, why = 'It got you') {
    const stolen = Math.min(S.cash, Math.round(Math.min(K.anomaly.stealMax, S.cash * K.anomaly.steal)))
    S.cash -= stolen
    dirty = true
    ui.setCash(S.cash, true)
    const lvl = bloxitySettings.jumpscares || 'Full'
    if (lvl === 'Full') {
      ui.scare()
      sfx.scream()
    } else if (lvl === 'Mild') sfx.heartbeat(0.6)
    fx.burst(c.x + O.x, 1.2, c.z + O.z, { n: 40, speed: [1, 3], up: 1.5, colors: ['#1a0610', '#4a0a1a', '#000000'], layer: 'soft', size: [0.3, 0.6], life: [0.8, 1.4], gravity: 0.5, shape: fx.DOT })
    setTimeout(() => ui.banner(`${why}!`, stolen > 0 ? `That was an anomaly. It stole $${stolen.toLocaleString()}` : 'That was an anomaly!', 'red'), 900)
  }
  // Shooting, its effects + camera juice, and the body -> Golden Mixer loop live in shooting.js.
  function fire() {
    if (!gunOut || prep.active) return
    shooting.fire((o, d) => night.shoot(o, d))
  }
  ui.onGunSlot(() => setGunOut(!gunOut))
  ui.onItemSlot((i) => selectSlot(i))
  ui.onFire(fire)
  const tutAnomaly = () => customers.list.find((c) => c.tutorial && c.anomaly && (c.state === 'wait' || c.state === 'in'))
  function updateAnomalies() {
    // the tutorial: the next customer after your first sale is an anomaly
    if (!S.anomalyTut && !tutCalled && S.sold >= 1 && !prep.active) {
      tutCalled = true
      customers.callAnomaly(true)
    }
    const a = tutAnomaly()
    if (a && a.state === 'wait') ui.alert("THAT'S AN ANOMALY!", gunOut ? 'Shoot it before it gets you!' : takeOut)
    else ui.alert(null)
    ui.setGun(S.gun, gunOut, !!(a && a.state === 'wait'))
  }

  const shooting = createShooting({
    scene,
    root,
    O,
    camera,
    fx,
    ui,
    customers,
    gun,
    room,
    playerGroup,
    S,
    hooks: custHooks,
    save,
    mult: () => mult() * bonusMult(),
    earn,
    onAnomalyKill(head) {
      progress.count('anomalies')
      progress.bookAdd('customers', 'anomaly')
      if (head) {
        progress.count('headshots')
        progress.bookAdd('kitchen', 'headshot')
      }
    },
    markDirty: () => (dirty = true),
    firstPerson: () => firstPerson,
    feet: () => feetL,
    facing: () => player.facing,
    speed: () => Math.hypot(player.velocity.x, player.velocity.z),
  })

  // --- Night: monsters, hiding, revives (night.js) ------------------------------------------------------------------
  const night = createNight({
    root,
    room,
    camera,
    canvas,
    hud,
    ui,
    fx,
    lighting,
    customers,
    player,
    api: {
      S,
      mult: () => mult() * bonusMult(),
      save,
      addCash(n) {
        if (n > 0) return earn(n, 'night')
        S.cash = Math.max(0, S.cash + n)
        dirty = true
        ui.setCash(S.cash, true)
      },
      goalText: () => goalOf(S.day).text,
      // free revives every night: 1, +1 with the Revive Pass, + the Lucky Apron
      freeRevives: () => 1 + (S.revivePass ? K.night.revive.passFree : 0) + perks().freeRevives,
      gear: () => ({ lock: owns('lock'), generator: owns('generator'), flashlight: owns('flashlight') }),
      scareLevel: () => bloxitySettings.jumpscares || 'Full',
      // a night event survived: its book entry
      eventSurvived(kind) {
        progress.bookAdd('night', kind)
      },
      // Dawn after a survived night: Wins, best night, night titles. Returns the extra banner text.
      nightSurvived(n, { bloodMoon = false, clean = false } = {}) {
        progress.count('nights')
        if (clean) progress.count('cleanNights')
        if (bloodMoon) {
          progress.count('bloodMoons')
          progress.bookAdd('night', 'bloodmoon')
        }
        P.stats.bestNight = Math.max(P.stats.bestNight, n)
        let wins = progress.addWins(PROGRESS.nightWins * n)
        const t = PROGRESS.nightTitles.find((x) => x.night === n && !P.titles.includes(x.title))
        if (t) {
          P.titles.push(t.title)
          P.title = t.title
          wins += progress.addWins(t.wins)
          onTitle()
          setTimeout(() => ui.banner(`NEW TITLE: ${t.title.toUpperCase()}`, 'Shown over your name (change it at the Classes post)', 'green'), 2800)
        }
        dirty = true
        return `+${wins.toLocaleString()} Wins`
      },
      popMoney: (n) => ui.popMoney(n),
      setStunned,
      setGunOut,
      exitPrep() {
        if (!prep.active) return
        prep.exit()
        endPrepUi()
      },
      // Bled out: half the cash (15% with the Cash Safe), the multiplier and the day are gone
      // (upgrades stay). Morning again. Returns the cash lost.
      loseRun() {
        const before = S.cash
        S.cash = Math.round(S.cash * (owns('safe') ? K.night.safeKeep : K.night.keep))
        const lostCash = before - S.cash
        playTime = 0
        streak = 0
        S.day = 1
        S.minutes = K.clock.start
        S.today = S.todayEarn = S.todayStreak = S.todayCatch = 0
        S.goalClaimed = false
        lastDayMinute = -1
        dirty = true
        save()
        ui.setCash(S.cash, true)
        return lostCash
      },
    },
  })

  // --- Interaction targets ----------------------------------------------------------------------------------------------
  const eye = new Vector3()
  const dir = new Vector3()
  const feetL = { x: 0, z: 0 }
  let digT = -1
  let digBall = -1
  let target = null
  const tmpV = new Vector3()
  const candidates = []

  function cand(c) {
    const d = Math.hypot(c.at[0] - feetL.x, c.at[2] - feetL.z)
    if (d > (c.reach ?? K.reach)) return
    tmpV.set(c.at[0] - eye.x, c.at[1] - eye.y, c.at[2] - eye.z).normalize()
    c.score = d * (1.7 - Math.max(0, tmpV.dot(dir)))
    candidates.push(c)
  }
  function findTarget() {
    candidates.length = 0
    const here = roomOf(feetL.x, feetL.z)
    const hand = held && !flying(held) ? held.stage : null
    const empty = !held && !shooting.carrying
    // dough pile
    if (empty && here === 'dough') {
      const reach = toolReach()
      const i = pile.pick(eye, dir, reach, feetL)
      if (i >= 0) {
        const b = pile.balls[i]
        cand({ kind: 'pile', i, name: b.golden ? 'Golden Dough' : 'Dough Pile', action: digT >= 0 ? 'Digging...' : 'Grab Dough', at: [b.x, b.y + 0.3, b.z], reach, gold: b.golden })
      }
    }
    // conveyor: grab from the crate at the end, or put carried dough on the load spot
    // (a finished pizza from the crate may also go into a free hotbar slot)
    if ((empty || (conveyor.topStage === 'baked' && canReceive() && !shooting.carrying)) && conveyor.waiting > 0) {
      conveyor.crateAt(tmpV)
      const st = conveyor.topStage
      cand({ kind: 'crate', name: 'Conveyor Crate', action: st === 'baked' ? 'Grab Pizza' : st === 'dough' ? 'Grab Dough' : 'Grab Base', at: [tmpV.x - O.x, tmpV.y, tmpV.z - O.z], reach: K.reach + 0.4, green: st === 'baked' })
    }
    if (hand === 'dough' && conveyor.canLoad()) {
      const l = conveyor.loadLocal
      cand({ kind: 'load', name: 'Conveyor', action: 'Place Dough', at: [l[0], l[1], l[2]], reach: K.reach + 0.4 })
    }
    // prep table
    if (tableItem && !flying(tableItem)) {
      if (empty) cand({ kind: 'prep', name: 'Prep Table', action: 'Continue', at: prepAt })
    } else if (hand === 'dough' || hand === 'rolled' || hand === 'sauced') {
      cand({ kind: 'prep', name: 'Table', action: hand === 'dough' ? 'Roll Dough' : hand === 'rolled' ? 'Add Sauce' : 'Add Cheese', at: prepAt })
    }
    // oven (shared): pulling a done pizza out comes first, whoever's it is
    const ovenAt = [ox, 1.9, oz + 1.6]
    const sl = share.slots
    const me = share.me
    const whose = (s) => (s.owner === me ? '' : `${s.ownerName}'s `)
    const fi = ovenFocus()
    const fs = fi >= 0 ? sl[fi] : null
    const free = share.freeSlot()
    const readyI = sl.findIndex((s, i) => share.canTake(i, ownerHere))
    const heldReady = sl.findIndex((s, i) => s.state === 'ready' && !share.canTake(i, ownerHere))
    if (fs && fs.state === 'done') {
      const ok = fs.t <= K.quality.perfect
      cand({ kind: 'pull', slot: fi, name: 'Oven', action: ok ? `PULL ${whose(fs)}pizza NOW! (perfect)` : `Pull ${whose(fs)}pizza! (over-baking)`, at: ovenAt, green: ok, reach: 4.5 })
    } else if (hand === 'cheesed' && free >= 0) cand({ kind: 'bake', name: 'Oven', action: 'Bake Pizza', at: ovenAt })
    else if (readyI >= 0 && canReceive() && !shooting.carrying && !pendingTake) cand({ kind: 'takeout', slot: readyI, name: 'Oven', action: `Take ${whose(sl[readyI])}Pizza`, at: ovenAt, green: true })
    else if (hand === 'cheesed') cand({ kind: 'none', name: 'Oven', action: 'Oven full! Wait a moment', at: ovenAt })
    else if (fs && fs.state === 'bake') cand({ kind: 'none', name: 'Oven', action: `Baking ${whose(fs)}pizza ${Math.round(Math.min(1, fs.t / fs.bake) * 100)}%`, at: ovenAt })
    else if (heldReady >= 0) cand({ kind: 'none', name: 'Oven', action: `${sl[heldReady].ownerName}'s pizza (${Math.ceil(sl[heldReady].reserve)}s)`, at: ovenAt })
    else if (sl.some((s) => s.state === 'load' || s.state === 'unload')) cand({ kind: 'none', name: 'Oven', action: 'Working...', at: ovenAt })
    else if (hand && hand !== 'baked') cand({ kind: 'none', name: 'Oven', action: 'Add cheese first!', at: ovenAt })
    else if (readyI >= 0 && !canReceive()) cand({ kind: 'none', name: 'Oven', action: 'Hotbar full!', at: ovenAt })
    // customers: any finished pizza in your hotbar can be sold
    if (bakedSlots().length && !shooting.carrying) {
      const c = customers.nearest(feetL.x, feetL.z, K.reach + 0.6)
      if (c && c.tutorial) cand({ kind: 'none', name: c.name, action: 'Shoot it!', at: [c.x, 2.0, c.z], reach: K.reach + 0.6 })
      else if (c) cand({ kind: 'sell', c, name: c.name, action: 'Sell Pizza', at: [c.x, 2.0, c.z], green: true, reach: K.reach + 0.6 })
    }
    // dropped items
    if (empty) {
      for (const d of dropped) {
        d.item.obj.getWorldPosition(tmpV)
        cand({ kind: 'pickup', d, name: d.item.flat ? 'Pizza' : 'Dough', action: 'Pick Up', at: [tmpV.x - O.x, tmpV.y + 0.3, tmpV.z - O.z], reach: 2.4 })
      }
    }
    // upgrades board
    for (const b of boardItems) {
      b.g.getWorldPosition(tmpV)
      cand({ kind: 'buy', b, name: b.up.name, action: owns(b.id) ? 'Owned' : `Buy $${b.up.price.toLocaleString()}`, at: [tmpV.x - O.x, tmpV.y, tmpV.z - O.z], reach: 3.6 })
    }
    // VIP bell
    const bl = room.bell.group.position
    cand({ kind: 'bell', name: 'VIP Bell', action: vipCooldown > 0 ? `Ready in ${Math.ceil(vipCooldown)}s` : `Ring $${K.bell.price}`, at: [bl.x, bl.y + 0.3, bl.z], reach: 2.8 })
    // the cold room door (dough) / The Boss once he is free (rescue.js)
    if (!rescue.busy && empty) {
      const cd = room.coldRoom.door
      const flame = K.upgrades.find((u) => u.flame)
      if (!room.coldRoom.freed) {
        if (owns(flame.id)) cand({ kind: 'melt', name: 'Dough Wall', action: 'Melt it! (Flamethrower)', at: [cd.x, 1.4, cd.z + 0.6], reach: K.boss.reach, green: true })
        else cand({ kind: 'flameshop', name: 'The Boss is trapped!', action: `Flamethrower $${flame.price.toLocaleString()}`, at: [cd.x, 1.4, cd.z + 0.6], reach: K.boss.reach })
      } else {
        const bd = K.boss.doorway
        cand({ kind: 'boss', name: 'The Boss', action: 'Talk', at: [bd.x, 1.8, bd.z], reach: K.boss.reach })
      }
    }
    // lockers (night): hide
    night.candidates(cand)
    // knocked-out customers / the Golden Mixer (shooting.js)
    shooting.candidates(cand, empty, feetL)
    candidates.sort((a, b) => a.score - b.score)
    return candidates[0] ?? null
  }

  function interact() {
    if (night.interact()) return
    if (target?.kind === 'hide') return night.hide(target.i)
    if (gunOut) return fire()
    if (prep.active) return
    if (!target) return void popBag()
    if (shooting.interact(target)) return
    const tg = target
    if (tg.kind === 'pile') {
      if (digT >= 0) return
      if (toolDough() > 1) grabPile(tg.i)
      else {
        digT = 0
        digBall = tg.i
      }
    } else if (tg.kind === 'crate') {
      if (held && !(conveyor.topStage === 'baked' && canReceive())) return
      const got = conveyor.take()
      if (!got) return
      sfx.grab(got.item.golden)
      if (got.hopper) {
        S.dough = Math.max(0, S.dough - 1)
        dirty = true
      }
      if (!receive(got.item, { dur: 0.38, arc: 0.35 })) dropItem(got.item)
    } else if (tg.kind === 'load') {
      const item = held
      setHeld(null)
      conveyor.reserveLoad()
      sfx.grab(false)
      fly(item, conveyor.loadAnchor, { dur: 0.35, arc: 0.4, onDone: () => conveyor.place(item) })
      popSoon = 0.45
    } else if (tg.kind === 'prep') {
      if (tableItem) return startPrep()
      const item = held
      setHeld(null)
      tableItem = item
      fly(item, prep.anchor, { dur: 0.3, arc: 0.25, onDone: startPrep })
      setStunned(true)
    } else if (tg.kind === 'bake') {
      if (startBake()) popSoon = 0.7
    }
    else if (tg.kind === 'pull') share.pull(tg.slot)
    else if (tg.kind === 'takeout') takeSlot(tg.slot)
    else if (tg.kind === 'sell') {
      // the pizza this customer ordered, if one of your slots has it; else the one in your hands
      const c = tg.c
      const pick = bakedSlots()
      const want = c.order ? pick.find((i) => recipeIdOf(slots[i]) === c.order) : undefined
      const j = want ?? (isBaked(held) ? sel : pick[0])
      if (j == null || !selectSlot(j) || !isBaked(held) || flying(held)) return
      sell(c)
      afterSale = true
      popSoon = 0.9
    }
    else if (tg.kind === 'pickup') pickUp(tg.d)
    else if (tg.kind === 'buy') buy(tg.b.id)
    else if (tg.kind === 'bell') ringBell()
    else if (tg.kind === 'melt') rescue.start()
    else if (tg.kind === 'boss') rescue.talk()
    else if (tg.kind === 'flameshop') {
      shopTab = 'tools'
      shopPanel()
    }
    else if (tg.kind === 'none') sfx.error()
  }

  function grabPile(i) {
    const b = pile.balls[i]
    const golden = pile.take(i)
    const item = new PizzaItem(golden, recipe())
    item.obj.position.set(b.x + O.x, b.y - DOUGH_R * 0.5, b.z + O.z)
    scene.add(item.obj)
    S.dough = Math.max(0, S.dough - 1)
    dirty = true
    sfx.grab(golden)
    fx.burst(b.x + O.x, b.y, b.z + O.z, { n: golden ? 26 : 10, speed: [0.6, 1.8], up: 1, colors: golden ? ['#ffe066', '#ffffff'] : ['#f3e6c8', '#ffffff'], size: [0.05, 0.12], life: [0.4, 0.8], gravity: -4, shape: golden ? fx.SPARK : fx.DOT, layer: golden ? 'glow' : 'soft' })
    if (golden) ui.banner('Golden dough!', `${K.goldenMult}x cash for this pizza`)
    toHand(item, { dur: owns('magnet') || owns('vacuum') ? 0.5 : 0.32 })
    gatherExtras(i, Math.max(0, toolDough() - 1 - S.bag))
  }

  // --- Objective + guide --------------------------------------------------------------------------------------------------
  const OBJ = {
    roll: [1, 'Roll it out flat!', 'pin'],
    sauce: [2, 'Squeeze on the sauce!', 'sauce'],
    cheese: [3, 'Sprinkle on the cheese!', 'cheese'],
    peps: [3, 'Pepperoni time!', 'cheese'],
    done: [3, 'Looking good!', 'cheese'],
  }
  const pileFloor = [(K.pile.x0 + K.pile.x1) / 2, K.pile.z1 + 0.9]
  function objective() {
    const ob = baseObjective()
    const no = night.objective()
    if (no) return { ...no, i: ob.i }
    const so = !prep.active && shooting.objective(gunOut, !!held)
    if (so) return { ...so, i: ob.i }
    const a = !prep.active && tutAnomaly()
    if (a && a.state === 'wait') return { i: ob.i, text: gunOut ? 'Shoot the anomaly!' : 'Take out your shotgun!', icon: 'gun', target: { at: [a.x, 2.3, a.z], floor: [a.x, 4.6] } }
    return ob
  }
  function baseObjective() {
    if (prep.active) {
      const [i, text, icon] = OBJ[prep.step] ?? OBJ.roll
      return { i, text, icon, target: null }
    }
    const tableT = { at: [prepX, top + 0.1, isl.z], floor: [prepX, isl.z + isl.depth / 2 + 1.1] }
    const ovenT = { at: [ox, 2.0, oz + 1.5], floor: [ox, oz + 2.9] }
    const hand = held?.stage
    const sl = share.slots
    const fi = ovenFocus()
    const fs = fi >= 0 ? sl[fi] : null
    if (fs && fs.state === 'done') {
      const mineDone = fs.owner === share.me
      return { i: 4, text: mineDone ? (fs.t <= K.quality.perfect ? 'PULL your pizza out NOW!' : 'Hurry, it is burning!') : `Pull ${fs.ownerName}'s pizza out before it burns!`, icon: 'oven', target: ovenT }
    }
    if (S.tut === 'buy' && !hand && !tableItem) {
      const n = nextBuild()
      const pad = n >= 0 ? room.pads[n] : null
      if (pad) return { i: 0, text: `Build your first upgrade: ${BUILDS[n].name}!`, icon: 'dough', target: { at: [pad.x, 1.2, pad.z], floor: [pad.x, pad.z] } }
    }
    if (hand === 'dough' && conveyor.has('press') && conveyor.canLoad()) {
      const l = conveyor.loadLocal
      return { i: 1, text: 'Put it on the conveyor!', icon: 'dough', target: { at: [l[0], l[1] + 0.2, l[2]], floor: [l[0], l[2] - 1.3] } }
    }
    if (hand === 'dough') return { i: 1, text: 'Take it to the table!', icon: 'dough', target: tableT }
    if (hand === 'rolled') return { i: 2, text: 'Back to the table: sauce!', icon: 'sauce', target: tableT }
    if (hand === 'sauced') return { i: 3, text: 'Back to the table: cheese!', icon: 'cheese', target: tableT }
    if (hand === 'cheesed') return { i: 4, text: share.freeSlot() >= 0 ? 'Bake it in the oven!' : 'Oven full: wait for a spot!', icon: 'oven', target: ovenT }
    if (hand === 'baked' || (!hand && bakedSlots().length)) {
      const c = customers.nearest(K.counter.sell[0], 7.6, 30)
      return { i: 5, text: c ? 'Sell it to a customer!' : 'Wait for a customer...', icon: 'pizza', target: { at: c ? [c.x, 2.4, c.z] : [K.counter.sell[0], 1.6, K.counter.z], floor: [c ? c.x : K.counter.sell[0], 4.6] } }
    }
    if (sl.some((s, i) => s.owner === share.me && share.canTake(i, ownerHere))) return { i: 4, text: 'Take your pizza out!', icon: 'oven', target: ovenT }
    if (tableItem) return { i: Math.max(1, STAGES.indexOf(tableItem.stage) + 1), text: 'Finish your pizza!', icon: 'pin', target: tableT }
    if (conveyor.waiting > 0) {
      const st = conveyor.topStage
      const c = conveyor.crateLocal
      return { i: Math.max(0, STAGES.indexOf(st)), text: st === 'baked' ? 'Grab your pizza from the crate!' : 'Grab it from the conveyor crate!', icon: st === 'baked' ? 'pizza' : 'dough', target: { at: [c[0], c[1] + 0.3, c[2]], floor: [c[0], c[2] + 1.3] } }
    }
    if (!hand && !tableItem && !room.coldRoom.freed && owns('flamethrower')) {
      const cd = room.coldRoom.door
      return { i: 0, text: 'Free The Boss: melt the dough on the cold room door!', icon: 'oven', target: { at: [cd.x, 1.6, cd.z + 0.3], floor: [cd.x, cd.z + 1.6] } }
    }
    if (!hand && S.bag > 0 && !tableItem) return { i: 0, text: COARSE_POINTER ? 'Tap your dough bag for the next dough!' : 'Press E for dough from your bag!', icon: 'dough', target: tableT }
    return { i: 0, text: sl.some((s) => s.owner === share.me && s.state !== 'idle') ? 'Baking! Grab more dough!' : 'Grab dough from the pile!', icon: 'dough', target: { at: [pile.frontCentre.x, 1.0, pile.frontCentre.z], floor: pileFloor } }
  }

  // --- Per-frame -------------------------------------------------------------------------------------------------------
  let saveT = 0
  let lastDayMinute = -1
  const kitchen = {
    root,
    coldRoom: room.coldRoom, // the trapped Boss + plugged door (intro cutscene)
    street, // the cutscene drives the traffic while the kitchen itself waits
    fx,
    ui,
    get prepActive() {
      return prep.active
    },
    get holding() {
      return held
    },
    get carrying() {
      return shooting.carrying
    },
    // hit-stop + slow motion around a kill (main.js scales dt by it)
    timeScale: (realDt) => shooting.timeScale(realDt),
    interact,
    drop,
    fire,
    get gunOut() {
      return gunOut
    },
    setGunOut,
    // hotbar slot i (0-based; keys 2-5)
    selectSlot,
    toggleGun() {
      setGunOut(!gunOut)
    },
    // dev: the economy internals (price of a pizza, paying out, today's goal, rebirth)
    dev: import.meta.env.DEV ? { priceOf, earn, goalOf, recipe, rebirth, mult, bonusMult, starsOf, oven, pullOven: (i = ovenFocus()) => share.pull(i), slots, selectSlot, PizzaItem, customers, daySummary, setPlayTime: (s) => (playTime = s), get held() { return held }, serve: (c, item) => { setHeld(item); root.add(item.obj); sell(c) } } : null,
    // dev: unlock the shotgun
    giveGun() {
      S.gun = true
      ui.setGun(S.gun, gunOut)
    },
    // dev: skip straight to the anomaly tutorial
    anomalyTutorial() {
      S.anomalyTut = false
      tutCalled = true
      customers.callAnomaly(true)
    },
    openShop: shopPanel,
    customers,
    setFirstPerson,
    // Called when the player walks in (from the lobby).
    cycleRecipe,
    applyCosmetics,
    enter() {
      ui.show(true)
      ui.setCash(S.cash)
      ui.setGun(S.gun, gunOut)
      setStunned(false)
      night.onEnter(S.minutes, S.day)
      applyCosmetics()
      // the first big goal: free The Boss (until you have)
      if (!S.bossFreed) {
        const f = K.upgrades.find((u) => u.flame)
        setTimeout(() => ui.banner('SAVE THE BOSS!', owns(f.id) ? 'Melt the dough on the cold room door with your Flamethrower!' : `He is trapped in the cold room. Earn $${f.price.toLocaleString()} for the Flamethrower (shop, TOOLS)`), 1200)
      }
      if (managerNote) {
        const m = managerNote
        managerNote = null
        setTimeout(() => ui.banner('YOUR MANAGER WORKED!', `+$${m.cash.toLocaleString()} while you were away (${m.minutes} min)`, 'green'), 900)
      }
    },
    leave() {
      rescue.abort()
      night.onLeave()
      shooting.onLeave()
      setGunOut(false)
      ui.alert(null)
      if (prep.active) {
        prep.exit()
        endPrepUi()
      }
      ui.show(false)
      save()
    },
    afterCamera(dt) {
      prep.afterCamera(dt)
      night.afterCamera(dt)
      if (!prep.active) shooting.afterCamera(dt)
    },
    night,
    // Returns the prompt target ({ name, action, at: world [x,y,z], green }) or null.
    update(dt, t, renderer) {
      const p = player.renderPosition
      feetL.x = p.x - O.x
      feetL.z = p.z - O.z
      camera.getWorldPosition(eye)
      eye.x -= O.x
      eye.z -= O.z
      camera.getWorldDirection(dir)
      playTime += dt
      streakT = Math.max(0, streakT - dt)
      if (streakT <= 0) streak = 0
      vipCooldown = Math.max(0, vipCooldown - dt)
      room.bell.dome.position.y += (0.06 - room.bell.dome.position.y) * Math.min(1, dt * 10)

      // clock
      if (!night.freezeClock) S.minutes += dt * K.clock.minutesPerSecond
      if (S.minutes >= K.clock.end) {
        const ended = { day: S.day, ...S.dayStats }
        S.dayStats = { sold: 0, earned: 0, wins: 0, stars: 0, best: 0, perfect: 0 }
        setTimeout(() => daySummary(ended), 3600)
        S.day++
        S.minutes = K.clock.start
        S.today = S.todayEarn = S.todayStreak = S.todayCatch = 0
        S.goalClaimed = false
        const g = goalOf(S.day)
        // class perk "Start: $X": paid every morning
        const startCash = perks().start
        if (startCash > 0) {
          S.cash += startCash
          ui.setCash(S.cash, true)
        }
        if (!night.dawn()) {
          sfx.fanfare()
          ui.banner(`Day ${S.day}!`, `Today: ${g.text} (+$${g.reward.toLocaleString()})${startCash > 0 ? `  ·  ${P.role}: +$${startCash}` : ''}`)
        }
        dirty = true
      }
      const shown = Math.floor(S.minutes / 10) * 10
      if (shown !== lastDayMinute) {
        lastDayMinute = shown
        ui.setClock(shown, S.day)
      }
      for (const c of room.clocks) c.set(S.minutes)
      const g = goalOf(S.day)
      ui.setGoal(Math.min(g.done, g.count), g.count, g.reward, S.goalClaimed, g.text, g.kind === 'earn')
      ui.setExtras({ wins: P.wins, boost: progress.boostLeft(), team: teamSize() - 1, bonus: PROGRESS.teamBonus, rebirth: P.rebirths ? progress.rebirthMult() : 0, friend: friendHere(), goal: teamGoal() })
      // VIP Sign: rings the bell by itself when it is ready and you can spare the cash
      if (owns('autobell') && vipCooldown <= 0 && !customers.blocked && S.cash >= K.bell.price * K.bell.autoReserve) ringBell(true)
      ui.setDough(S.dough)
      ui.setBag(S.bag ?? 0, S.bagGold ?? 0)
      updateSucks(dt)
      if (popSoon >= 0 && (popSoon -= dt) < 0) {
        const next = afterSale && !held ? bakedSlots()[0] : undefined
        afterSale = false
        if (next == null || !selectSlot(next)) popBag()
      }
      ui.setCash(S.cash)
      const cm = K.cashMult
      const mNow = mult()
      ui.setMult(mNow, mNow >= cm.max ? 1 : (playTime % cm.every) / cm.every, mNow >= cm.max ? 0 : cm.every - (playTime % cm.every), mNow + cm.step)
      ui.setStreak(streak > 0 ? streakMult() : 0)
      const n = slotCount()
      ui.setSlots(slots.slice(0, n).map(iconOf), gunOut ? -1 : sel, bakedSlots().length)
      syncSeat()
      syncTables()

      // world systems
      pile.update(dt)
      conveyor.update(dt, t, { holdingDough: held?.stage === 'dough' && !flying(held) })
      customers.update(dt, t, feetL)
      street.update(dt, feetL)
      updateFlights(dt)
      updateOven(dt, t, feetL)
      prep.update(dt)
      if (held && !flying(held)) {
        // steam off a hot pizza, sparkle off golden dough
        if (held.stage === 'baked' && Math.random() < dt * 5) {
          held.obj.getWorldPosition(wp)
          fx.soft.emit({ pos: [wp.x + fx.rnd(-0.2, 0.2), wp.y + 0.1, wp.z + fx.rnd(-0.2, 0.2)], vel: [0, 0.35, 0], life: 1.2, size: 0.1, grow: 2.2, color: '#ffffff', alpha: 0.25 })
        }
        if (held.golden && Math.random() < dt * 6) {
          held.obj.getWorldPosition(wp)
          fx.glow.emit({ pos: [wp.x + fx.rnd(-0.3, 0.3), wp.y + fx.rnd(0, 0.3), wp.z + fx.rnd(-0.3, 0.3)], vel: [0, 0.2, 0], life: 0.6, size: 0.06, color: '#ffe066', shape: fx.SPARK, twinkle: 10 })
        }
        // walk bob in first person
        const sp = Math.hypot(player.velocity.x, player.velocity.z)
        if (handFP.userData.baseY != null) {
          handFP.position.y = handFP.userData.baseY + Math.sin(t * 9) * 0.014 * Math.min(1, sp / 6)
          handFP.position.x = Math.sin(t * 4.5) * 0.01 * Math.min(1, sp / 6)
        }
      }
      night.update(dt, t, S.minutes, S.day, feetL)
      handFP.visible = !night.viewBusy
      arms.visible = firstPerson && !!held && !prep.active && !gunOut && !night.viewBusy
      gun.update(dt, t, Math.hypot(player.velocity.x, player.velocity.z), () => sfx.pump())
      updateAnomalies()
      shooting.update(dt, t)
      if (held && !flying(held) && held.obj.parent !== handAnchor()) setFirstPerson(firstPerson)

      // conveyor line build pad (the next thing to build)
      const ni = nextBuild()
      if (ni >= 0) {
        const pad = room.pads[ni]
        const on = Math.hypot(feetL.x - pad.x, feetL.z - pad.z) < 1.3
        if (on && padArmed) {
          padArmed = false
          buildLine(ni, 'pad')
        } else if (!on) padArmed = true
        pad.disc.material.emissiveIntensity = 0.5 + Math.sin(t * 4) * 0.25
      }
      room.slice.rotation.y = Math.sin(t * 0.6) * 0.15

      // digging (no scoop yet)
      if (digT >= 0) {
        digT += dt
        const b = pile.balls[digBall]
        if (Math.random() < dt * 20) fx.soft.emit({ pos: [b.x + O.x + fx.rnd(-0.2, 0.2), b.y + 0.2, b.z + O.z + fx.rnd(-0.2, 0.2)], vel: [fx.rnd(-0.4, 0.4), 0.8, fx.rnd(-0.4, 0.4)], life: 0.6, size: 0.12, grow: 1, color: '#f6efe0', alpha: 0.5, gravity: -1 })
        if (Math.random() < dt * 8) sfx.squish(1.2)
        if (digT >= K.dig) {
          digT = -1
          if (!held && pile.balls[digBall].state === 'on') grabPile(digBall)
        }
      }

      if (S.bossFreed && !room.coldRoom.freed && !rescue.busy) room.coldRoom.setFreed() // a server save freed him
      rescue.update(dt, t)
      // objective, guide, prompt
      const ob = objective()
      ui.setTask(ob.i, ob.text, ob.icon, prep.active ? prep.progress() : null)
      guide.update(dt, t, feetL, prep.active ? null : ob.target)
      target = prep.active || gunOut || night.busy || rescue.busy ? null : findTarget()
      pile.highlight(target?.kind === 'pile' ? target.i : -1)
      // oven progress ring
      // (after the ding it counts down to burnt: green while perfect, red after)
      const rf = ovenFocus()
      const rs = rf >= 0 ? share.slots[rf] : null
      if (rs) {
        tmpV.set(ox + O.x, 2.6, oz + O.z + 1.1).project(camera)
        const done = rs.state === 'done'
        const k = done ? 1 - rs.t / K.quality.overdone : rs.t / rs.bake
        if (tmpV.z < 1) ui.setOvenRing((tmpV.x * 0.5 + 0.5) * window.innerWidth, (-tmpV.y * 0.5 + 0.5) * window.innerHeight, k, done ? (rs.t <= K.quality.perfect ? 'perfect' : 'burning') : '')
        else ui.setOvenRing(0, 0, null)
      } else ui.setOvenRing(0, 0, null)

      fx.update(dt, camera, renderer)
      if (perks().trail) trail(dt)
      updateSpot(dt)
      // recipe picker, rating, next unlock
      const rc = recipeChoices()
      const rid = recipe()?.id ?? 'plain'
      ui.setRecipe(`${RECIPE_EM[rid] ?? '🍕'} ${recipeName(rid)} ▸`, rc.length > 1 && !prep.active)
      ui.setRating(S.rating)
      const nx = nextUnlock()
      ui.setNext(nx ? (S.cash >= nx.price ? `NEXT: ${nx.name} · you can buy it! (B)` : `NEXT: ${nx.name}  $${S.cash.toLocaleString()} / $${nx.price.toLocaleString()}`) : '', nx ? S.cash / nx.price : 0)
      // golden dough in the pile glints (easier to spot, colour-blind friendly)
      if (Math.random() < dt * 3) {
        const gb = pile.balls.filter((b) => b.golden && b.state === 'on')
        const b = gb[Math.floor(Math.random() * gb.length)]
        if (b) fx.glow.emit({ pos: [b.x + O.x + fx.rnd(-0.15, 0.15), b.y + 0.25, b.z + O.z + fx.rnd(-0.15, 0.15)], vel: [0, 0.4, 0], life: 0.8, size: 0.12, color: '#fff3a0', shape: fx.SPARK, twinkle: 12 })
      }
      // the Manager's pay rate: $ per minute over each minute of play
      rateWindow.t += dt
      if (rateWindow.t >= 60) {
        progress.trackEarnRate(rateWindow.earned, rateWindow.t)
        rateWindow.t = rateWindow.earned = 0
      }
      saveT += dt
      if (saveT > 4) {
        saveT = 0
        if (dirty) save()
      }
      if (!target) return null
      return { name: target.name, action: target.action, at: [target.at[0] + O.x, target.at[1], target.at[2] + O.z], green: target.green, gold: target.gold }
    },
  }
  window.addEventListener('beforeunload', save)
  return kitchen
}
