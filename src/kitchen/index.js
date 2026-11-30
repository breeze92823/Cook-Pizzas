import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { CHARACTER_COLORS, COARSE_POINTER, KITCHEN, TIME_OF_DAY } from '../config.js'
import { RAPIER, addDynamic, removeBody, unbindMesh } from '../physics.js'
import { pillSign, SCHEMES } from '../lobby/kit.js'
import { createFx } from '../lobby/fx.js'
import { sfx } from '../audio.js'
import { materials, PIZZA_R } from './models.js'
import { buildRoom } from './room.js'
import { buildPile } from './pile.js'
import { buildConveyor } from './conveyor.js'
import { createCustomers } from './customers.js'
import { createGuide, roomOf } from './guide.js'
import { createPrep } from './prep.js'
import { createStreet } from './street.js'
import { DOUGH_R, PizzaItem } from './pizza.js'
import { createKitchenHud } from '../ui/kitchenHud.js'
import { createGun } from './anomaly.js'
import { createShooting } from './shooting.js'
import { createNight } from './night.js'

// The playable pizzeria. Loop: grab dough (pile / conveyor) -> prep table (roll, sauce, cheese by
// hand, prep.js) -> oven (peel in, bake, peel out, back to your hands) -> sell to a customer at the
// counter. Money ($) buys upgrades; nothing is ever sold for gems (see ../CLAUDE.md).

// Interior lighting mood: the sun stands high so its light reads as ceiling light.
export const KITCHEN_SKY = {
  day: { ...TIME_OF_DAY.day, sunElevation: 64, sunAzimuth: 25, sunIntensity: 2.3, hemiIntensity: 1.0, envIntensity: 0.55, exposure: 1.0 },
  // Night (night.js): the street outside goes dark, the room light turns cold and dim.
  night: { ...TIME_OF_DAY.night, sunElevation: 64, sunAzimuth: 25, sunColor: '#8fa4e8', sunIntensity: 0.85, hemiSky: '#5a6490', hemiGround: '#1a1420', hemiIntensity: 0.55, envIntensity: 0.25, exposure: 1.0 },
}

const STAGES = ['dough', 'rolled', 'sauced', 'cheesed', 'baked']
const SAVE_KEY = 'cookpizzas.kitchen'
function loadSave() {
  const def = { cash: KITCHEN.startCash, owned: [], day: 1, minutes: KITCHEN.clock.start, dough: KITCHEN.doughStart, sold: 0, today: 0, goalClaimed: false, conveyor: false, gun: false, anomalyTut: false, revives: 0, revivePass: false }
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }
  } catch {
    return def
  }
}
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

export function buildKitchen(scene, { preset, camera, canvas, playerGroup, hud, player, setStunned, lighting }) {
  const K = KITCHEN
  const O = K.origin
  const fx = createFx(scene, preset.particles ?? 1)
  const room = buildRoom(scene, { shadows: preset.shadows })
  const root = room.root
  const pile = buildPile(root)
  const conveyor = buildConveyor(root, room.solid, fx, { toppings: () => owns('toppings'), golden: () => Math.random() < K.goldenChance })
  const custHooks = {}
  const customers = createCustomers(root, room, custHooks)
  const guide = createGuide(root)
  const street = createStreet(root)
  const ui = createKitchenHud(hud)
  const S = loadSave()
  const owns = (id) => S.owned.includes(id)
  // The conveyor line: the belt (free), then each machine in order; one green pad at a time.
  const BUILDS = [{ id: 'conveyor', name: 'Conveyor', price: 0, desc: K.conveyor.desc }, ...K.machines]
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
    return true
  }
  let dirty = false
  const save = () => {
    dirty = false
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(S))
    } catch {
      // storage blocked: progress lives for this session only
    }
  }
  const speedMult = () => (owns('vacuum') ? 1.5 : 1)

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

  let held = null
  function toHand(item, opts = {}) {
    held = item
    fly(item, handAnchor(), { pose: handPose, dur: 0.32, arc: 0.3, ...opts })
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
  let tableItem = null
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

  // --- Oven ------------------------------------------------------------------------------------------------------
  const ov = room.oven
  const ox = K.oven.x
  const oz = K.oven.z
  const peel = ov.peel
  const peelLean = { p: peel.position.clone(), r: peel.rotation.clone() }
  const peelAnchor = new Object3D()
  peelAnchor.position.y = 0.014
  peel.add(peelAnchor)
  const ovenIn = new Object3D()
  ovenIn.position.set(ox, ov.mouthY + 0.001, oz + 0.05)
  root.add(ovenIn)
  const ovenReady = new Object3D()
  ovenReady.position.set(ox, 1.0 + 0.12 + 0.002, oz + 1.25)
  root.add(ovenReady)
  const front = new Vector3(ox, ov.mouthY + 0.02, oz + 2.25)
  const inside = new Vector3(ox, ov.mouthY + 0.02, oz + 0.15)
  const oven = { item: null, state: 'idle', t: 0, roar: 0 }
  const peelTo = (pos, rx, ry, k) => {
    peel.position.lerp(pos, k)
    peel.rotation.x += (rx - peel.rotation.x) * k
    peel.rotation.y += (ry - peel.rotation.y) * k
    peel.rotation.z += (0 - peel.rotation.z) * k
  }
  function startBake() {
    const item = held
    held = null
    oven.item = item
    oven.state = 'load'
    oven.t = 0
    fly(item, peelAnchor, { dur: 0.45, arc: 0.35 })
  }
  const bakeTime = () => K.bake / speedMult()
  const wp = new Vector3()
  function updateOven(dt, t, feet) {
    oven.t += dt
    const st = oven.state
    const roarWant = st === 'bake' ? 1 : st === 'load' || st === 'unload' ? 0.6 : 0
    oven.roar += (roarWant - oven.roar) * Math.min(1, dt * 3)
    ov.light.intensity = 3 + oven.roar * 14 + Math.sin(t * 23) * 0.6 + Math.sin(t * 37) * 0.5 + Math.random() * 0.4
    ov.embers.scale.y = 0.35 + Math.sin(t * 9) * 0.03 + oven.roar * 0.15
    // flames + embers inside, crackles, smoke out of the mouth
    const flameRate = 5 + oven.roar * 40
    if (Math.random() < flameRate * dt) {
      fx.glow.emit({ pos: [ox + O.x + fx.rnd(-0.5, 0.5), 1.2, oz + O.z - 0.75 + fx.rnd(-0.15, 0.15)], vel: [fx.rnd(-0.1, 0.1), fx.rnd(0.6, 1.2), fx.rnd(0, 0.3)], life: fx.rnd(0.3, 0.7), size: fx.rnd(0.12, 0.28), color: Math.random() < 0.5 ? '#ff7a1a' : '#ffcc33', grow: -0.5, alpha: 0.9 })
    }
    if (Math.random() < (1 + oven.roar * 8) * dt) sfx.crackle()
    if (Math.random() < oven.roar * 6 * dt) fx.soft.emit({ pos: [ox + O.x + fx.rnd(-0.3, 0.3), 2.0, oz + O.z + 1.3], vel: [0, 0.5, 0.15], life: 1.6, size: 0.25, grow: 2, color: '#9a9a9a', alpha: 0.28, drag: 0.6 })
    const item = oven.item
    if (st === 'idle' || st === 'ready') {
      peelTo(peelLean.p, peelLean.r.x, peelLean.r.y, Math.min(1, dt * 6))
      if (st === 'ready' && item && Math.random() < dt * 4) {
        item.obj.getWorldPosition(wp)
        fx.soft.emit({ pos: [wp.x + fx.rnd(-0.3, 0.3), wp.y + 0.08, wp.z + fx.rnd(-0.3, 0.3)], vel: [0, 0.4, 0], life: 1.4, size: 0.12, grow: 2, color: '#ffffff', alpha: 0.3 })
      }
      return
    }
    if (st === 'load') {
      // peel comes to the mouth, the pizza lands on it, then it slides in
      if (oven.t < 0.45) peelTo(front, 0, 0, Math.min(1, dt * 10))
      else if (oven.t < 1.05) {
        if (oven.t - dt < 0.45) {
          sfx.ovenIn()
          fx.burst(ox + O.x, 1.4, oz + O.z + 1.0, { n: 22, speed: [0.5, 2], up: 1.5, colors: ['#ff8a1a', '#ffd04a'], size: [0.08, 0.18], life: [0.3, 0.7], gravity: 1 })
        }
        const k = ease((oven.t - 0.45) / 0.6)
        peel.position.lerpVectors(front, inside, k)
      } else if (oven.t < 1.55) {
        if (item.obj.parent !== ovenIn) {
          ovenIn.attach(item.obj)
          item.obj.position.set(0, 0, 0)
        }
        const k = ease((oven.t - 1.05) / 0.5)
        peel.position.lerpVectors(inside, front, k)
      } else {
        oven.state = 'bake'
        oven.t = 0
      }
    } else if (st === 'bake') {
      peelTo(peelLean.p, peelLean.r.x, peelLean.r.y, Math.min(1, dt * 5))
      const k = Math.min(1, oven.t / bakeTime())
      item.bake(k)
      // bubbling cheese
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
      if (k >= 1) {
        item.setStage('baked')
        oven.state = 'unload'
        oven.t = 0
        sfx.ding()
        fx.burst(ox + O.x, 1.6, oz + O.z + 1.1, { n: 18, speed: [0.3, 1], up: 1.2, color: '#ffffff', layer: 'soft', size: [0.2, 0.4], life: [0.8, 1.4], gravity: 0.6, shape: fx.DOT })
      }
    } else if (st === 'unload') {
      if (oven.t < 0.5) {
        peelTo(front, 0, 0, Math.min(1, dt * 12))
        if (oven.t > 0.2) peel.position.lerpVectors(front, inside, ease((oven.t - 0.2) / 0.3))
      } else if (oven.t < 1.1) {
        if (item.obj.parent !== peelAnchor) {
          peelAnchor.attach(item.obj)
          item.obj.position.set(0, 0, 0)
          item.obj.quaternion.identity()
        }
        peel.position.lerpVectors(inside, front, ease((oven.t - 0.5) / 0.6))
      } else {
        oven.item = null
        oven.state = 'idle'
        const near = Math.hypot(feet.x - ox, feet.z - oz) < 6.5
        fx.burst(front.x + O.x, front.y + 0.1, front.z + O.z, { n: 24, speed: [0.8, 2], up: 1.2, colors: ['#ffe27a', '#ffffff', '#ff9a3a'], size: [0.05, 0.1], life: [0.5, 0.9], gravity: -2, ring: true })
        sfx.perfect()
        if (!held && near && !gunOut) {
          toHand(item, { dur: 0.5, arc: 0.5 })
          ui.banner(item.golden ? 'Golden pizza!' : 'Pizza ready!', 'Sell it at the counter')
        } else {
          oven.item = item
          oven.state = 'ready'
          fly(item, ovenReady, { dur: 0.3, arc: 0.1 })
        }
      }
    }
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
  function priceOf(item, vip) {
    let p = K.pizzaPrice + (item.toppings ? K.toppingsBonus : 0)
    if (item.golden) p *= K.goldenMult
    if (owns('mixer')) p *= 2
    if (vip) p *= K.bell.mult
    return Math.round(p * mult() * streakMult())
  }
  const tmpL = new Vector3()
  function sell(c) {
    const item = held
    held = null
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
        const money = priceOf(item, c.vip)
        item.obj.parent?.remove(item.obj)
        item.dispose()
        root.remove(anchor)
        customers.serve(c)
        streak = streakT > 0 ? streak + 1 : 1
        streakT = K.streak.window
        S.cash += money
        S.sold++
        S.today++
        dirty = true
        sfx.cash()
        const w = new Vector3(c.x + O.x, 1.4, c.z + O.z)
        fx.burst(w.x, w.y, w.z, { n: 30, speed: [1.5, 3.5], up: 2.5, colors: ['#ffe14a', '#7dff6a', '#ffffff'], size: [0.08, 0.16], life: [0.6, 1.1], gravity: -6 })
        ui.popMoney(money, c.vip)
        ui.setCash(S.cash, true)
        const g = K.goal(S.day)
        if (!S.goalClaimed && S.today >= g.count) {
          S.goalClaimed = true
          S.cash += g.reward
          ui.setCash(S.cash, true)
          sfx.fanfare()
          ui.banner('Daily goal complete!', `+$${g.reward.toLocaleString()}`)
        }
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
    held = null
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
    ui.banner(`${up.name}!`, up.desc)
    refreshBoard()
    return true
  }
  function refreshBoard() {
    for (const b of boardItems) b.lbl.set(owns(b.id) ? `${b.up.name}  OWNED` : `${b.up.name}  $${b.up.price.toLocaleString()}`, owns(b.id) ? SCHEMES.green : SCHEMES.cyan)
  }
  refreshBoard()
  function ringBell() {
    if (vipCooldown > 0) return
    if (S.cash < K.bell.price) {
      sfx.error()
      hud.toast(`The VIP bell costs $${K.bell.price}`)
      return
    }
    S.cash -= K.bell.price
    dirty = true
    ui.setCash(S.cash, true)
    vipCooldown = K.bell.cooldown
    sfx.bell()
    customers.callVip()
    room.bell.dome.position.y = 0.03
    hud.toast(`A VIP is on the way! They pay ${K.bell.mult}x`)
  }

  // Night gear: revive packs + the revive pass ($ only, never gems/Robux).
  function nightRows() {
    const R = K.night.revive
    const pack = `<div class="card"><div class="t" style="font-size:inherit">${R.packCount} Revives</div><div class="kdesc">Get back up when something gets you at night (you have ${S.revives ?? 0})</div><span class="kcash">$${R.packPrice.toLocaleString()}</span><button class="go hit" data-night="pack" ${S.cash >= R.packPrice ? '' : 'disabled'}>${S.cash >= R.packPrice ? 'Buy' : 'Need $'}</button></div>`
    const pass = `<div class="card"><div class="t" style="font-size:inherit">Revive Pass</div><div class="kdesc">Every revive is free, forever</div><span class="kcash">$${R.passPrice.toLocaleString()}</span><button class="go hit" data-night="pass" ${S.revivePass || S.cash < R.passPrice ? 'disabled' : ''}>${S.revivePass ? 'Owned' : S.cash >= R.passPrice ? 'Buy' : 'Need $'}</button></div>`
    return `<h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">NIGHT GEAR</h3><div class="grid">${pack}${pass}</div>`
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
  function shopPanel() {
    const row = (u) => {
      const have = owns(u.id)
      return `<div class="card"><div class="t" style="font-size:inherit">${u.name}</div><div class="kdesc">${u.desc}</div><span class="kcash">$${u.price.toLocaleString()}</span><button class="go hit" data-id="${u.id}" ${have || S.cash < u.price ? 'disabled' : ''}>${have ? 'Owned' : S.cash >= u.price ? 'Buy' : 'Need $'}</button></div>`
    }
    hud.showPanel(
      `<h2 class="t">KITCHEN SHOP</h2><p class="sub">Your cash: <span class="kcash">$${S.cash.toLocaleString()}</span></p><div class="grid">${K.upgrades.map(row).join('')}</div><h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">CONVEYOR LINE</h3><div class="grid">${BUILDS.map(lineRow).join('')}</div>${nightRows()}`,
      (panel) => {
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
  custHooks.anomalyChance = () => (S.anomalyTut ? K.anomaly.chance : 0)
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
    ui.scare()
    sfx.scream()
    fx.burst(c.x + O.x, 1.2, c.z + O.z, { n: 40, speed: [1, 3], up: 1.5, colors: ['#1a0610', '#4a0a1a', '#000000'], layer: 'soft', size: [0.3, 0.6], life: [0.8, 1.4], gravity: 0.5, shape: fx.DOT })
    setTimeout(() => ui.banner(`${why}!`, stolen > 0 ? `That was an anomaly. It stole $${stolen.toLocaleString()}` : 'That was an anomaly!', 'red'), 900)
  }
  // Shooting, its effects + camera juice, and the body -> Golden Mixer loop live in shooting.js.
  function fire() {
    if (!gunOut || prep.active) return
    shooting.fire((o, d) => night.shoot(o, d))
  }
  ui.onGunSlot(() => setGunOut(!gunOut))
  ui.onItemSlot(() => setGunOut(false))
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
    mult,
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
      mult,
      save,
      addCash(n) {
        S.cash = Math.max(0, S.cash + n)
        dirty = true
        ui.setCash(S.cash, true)
      },
      popMoney: (n) => ui.popMoney(n),
      setStunned,
      setGunOut,
      exitPrep() {
        if (!prep.active) return
        prep.exit()
        endPrepUi()
      },
      // Bled out: the run's cash, multiplier and day are gone (upgrades stay). Morning again.
      loseRun() {
        S.cash = 0
        playTime = 0
        streak = 0
        S.day = 1
        S.minutes = K.clock.start
        S.today = 0
        S.goalClaimed = false
        lastDayMinute = -1
        dirty = true
        save()
        ui.setCash(S.cash, true)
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
  const isl = K.island
  const top = isl.top
  const prepAt = [K.prep, top + 0.25, isl.z]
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
      const reach = owns('magnet') ? K.magnetReach : K.reach + 0.6
      const i = pile.pick(eye, dir, reach, feetL)
      if (i >= 0) {
        const b = pile.balls[i]
        cand({ kind: 'pile', i, name: b.golden ? 'Golden Dough' : 'Dough Pile', action: digT >= 0 ? 'Digging...' : 'Grab Dough', at: [b.x, b.y + 0.3, b.z], reach, gold: b.golden })
      }
    }
    // conveyor: grab from the crate at the end, or put carried dough on the load spot
    if (empty && conveyor.waiting > 0) {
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
    // oven
    const ovenAt = [ox, 1.9, oz + 1.6]
    if (oven.state === 'idle' && hand === 'cheesed') cand({ kind: 'bake', name: 'Oven', action: 'Bake Pizza', at: ovenAt })
    else if (oven.state === 'ready' && empty) cand({ kind: 'takeout', name: 'Oven', action: 'Take Pizza', at: ovenAt })
    else if (oven.state !== 'idle' && oven.state !== 'ready') cand({ kind: 'none', name: 'Oven', action: oven.state === 'bake' ? `Baking ${Math.round((oven.t / bakeTime()) * 100)}%` : 'Working...', at: ovenAt })
    else if (oven.state === 'idle' && hand && hand !== 'baked') cand({ kind: 'none', name: 'Oven', action: 'Add cheese first!', at: ovenAt })
    // customers
    if (hand === 'baked') {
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
    if (prep.active || !target) return
    if (shooting.interact(target)) return
    const tg = target
    if (tg.kind === 'pile') {
      if (digT >= 0) return
      if (owns('scoop')) grabPile(tg.i)
      else {
        digT = 0
        digBall = tg.i
      }
    } else if (tg.kind === 'crate') {
      const got = conveyor.take()
      if (!got) return
      sfx.grab(got.item.golden)
      if (got.hopper) {
        S.dough = Math.max(0, S.dough - 1)
        dirty = true
      }
      toHand(got.item, { dur: 0.38, arc: 0.35 })
    } else if (tg.kind === 'load') {
      const item = held
      held = null
      conveyor.reserveLoad()
      sfx.grab(false)
      fly(item, conveyor.loadAnchor, { dur: 0.35, arc: 0.4, onDone: () => conveyor.place(item) })
    } else if (tg.kind === 'prep') {
      if (tableItem) return startPrep()
      const item = held
      held = null
      tableItem = item
      fly(item, prep.anchor, { dur: 0.3, arc: 0.25, onDone: startPrep })
      setStunned(true)
    } else if (tg.kind === 'bake') startBake()
    else if (tg.kind === 'takeout') {
      const item = oven.item
      oven.item = null
      oven.state = 'idle'
      toHand(item, { dur: 0.4, arc: 0.4 })
    } else if (tg.kind === 'sell') sell(tg.c)
    else if (tg.kind === 'pickup') pickUp(tg.d)
    else if (tg.kind === 'buy') buy(tg.b.id)
    else if (tg.kind === 'bell') ringBell()
    else if (tg.kind === 'none') sfx.error()
  }

  function grabPile(i) {
    const b = pile.balls[i]
    const golden = pile.take(i)
    const item = new PizzaItem(golden, owns('toppings'))
    item.obj.position.set(b.x + O.x, b.y - DOUGH_R * 0.5, b.z + O.z)
    scene.add(item.obj)
    S.dough = Math.max(0, S.dough - 1)
    dirty = true
    sfx.grab(golden)
    fx.burst(b.x + O.x, b.y, b.z + O.z, { n: golden ? 26 : 10, speed: [0.6, 1.8], up: 1, colors: golden ? ['#ffe066', '#ffffff'] : ['#f3e6c8', '#ffffff'], size: [0.05, 0.12], life: [0.4, 0.8], gravity: -4, shape: golden ? fx.SPARK : fx.DOT, layer: golden ? 'glow' : 'soft' })
    if (golden) ui.banner('Golden dough!', `${K.goldenMult}x cash for this pizza`)
    toHand(item, { dur: owns('magnet') ? 0.5 : 0.32 })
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
    const tableT = { at: [K.prep, top + 0.1, isl.z], floor: [K.prep, isl.z + isl.depth / 2 + 1.1] }
    const ovenT = { at: [ox, 2.0, oz + 1.5], floor: [ox, oz + 2.9] }
    const hand = held?.stage
    if (hand === 'dough' && conveyor.has('press') && conveyor.canLoad()) {
      const l = conveyor.loadLocal
      return { i: 1, text: 'Put it on the conveyor!', icon: 'dough', target: { at: [l[0], l[1] + 0.2, l[2]], floor: [l[0], l[2] - 1.3] } }
    }
    if (hand === 'dough') return { i: 1, text: 'Take it to the table!', icon: 'dough', target: tableT }
    if (hand === 'rolled') return { i: 2, text: 'Back to the table: sauce!', icon: 'sauce', target: tableT }
    if (hand === 'sauced') return { i: 3, text: 'Back to the table: cheese!', icon: 'cheese', target: tableT }
    if (hand === 'cheesed') return { i: 4, text: 'Bake it in the oven!', icon: 'oven', target: oven.state === 'idle' ? ovenT : null }
    if (hand === 'baked') {
      const c = customers.nearest(K.counter.sell[0], 7.6, 30)
      return { i: 5, text: c ? 'Sell it to a customer!' : 'Wait for a customer...', icon: 'pizza', target: { at: c ? [c.x, 2.4, c.z] : [K.counter.sell[0], 1.6, K.counter.z], floor: [c ? c.x : K.counter.sell[0], 4.6] } }
    }
    if (oven.state === 'ready') return { i: 4, text: 'Take your pizza out!', icon: 'oven', target: ovenT }
    if (tableItem) return { i: Math.max(1, STAGES.indexOf(tableItem.stage) + 1), text: 'Finish your pizza!', icon: 'pin', target: tableT }
    if (conveyor.waiting > 0) {
      const st = conveyor.topStage
      const c = conveyor.crateLocal
      return { i: Math.max(0, STAGES.indexOf(st)), text: st === 'baked' ? 'Grab your pizza from the crate!' : 'Grab it from the conveyor crate!', icon: st === 'baked' ? 'pizza' : 'dough', target: { at: [c[0], c[1] + 0.3, c[2]], floor: [c[0], c[2] + 1.3] } }
    }
    return { i: 0, text: oven.state !== 'idle' ? 'Baking! Grab more dough!' : 'Grab dough from the pile!', icon: 'dough', target: { at: [pile.frontCentre.x, 1.0, pile.frontCentre.z], floor: pileFloor } }
  }

  // --- Per-frame -------------------------------------------------------------------------------------------------------
  let saveT = 0
  let lastDayMinute = -1
  const kitchen = {
    root,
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
    toggleGun() {
      setGunOut(!gunOut)
    },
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
    enter() {
      ui.show(true)
      ui.setCash(S.cash)
      ui.setGun(S.gun, gunOut)
      setStunned(false)
      night.onEnter(S.minutes, S.day)
    },
    leave() {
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
        S.day++
        S.minutes = K.clock.start
        S.today = 0
        S.goalClaimed = false
        const g = K.goal(S.day)
        if (!night.dawn()) {
          sfx.fanfare()
          ui.banner(`Day ${S.day}!`, `Today: sell ${g.count} pizzas (+$${g.reward.toLocaleString()})`)
        }
        dirty = true
      }
      const shown = Math.floor(S.minutes / 10) * 10
      if (shown !== lastDayMinute) {
        lastDayMinute = shown
        ui.setClock(shown, S.day)
      }
      for (const c of room.clocks) c.set(S.minutes)
      const g = K.goal(S.day)
      ui.setGoal(Math.min(S.today, g.count), g.count, g.reward, S.goalClaimed)
      ui.setDough(S.dough)
      ui.setCash(S.cash)
      const cm = K.cashMult
      const mNow = mult()
      ui.setMult(mNow, mNow >= cm.max ? 1 : (playTime % cm.every) / cm.every, mNow >= cm.max ? 0 : cm.every - (playTime % cm.every), mNow + cm.step)
      ui.setStreak(streak > 0 ? streakMult() : 0)
      ui.setHeld(held ? (held.stage === 'dough' ? (held.golden ? 'golden' : 'dough') : held.stage === 'baked' ? 'pizza' : 'raw') : null)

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

      // objective, guide, prompt
      const ob = objective()
      ui.setTask(ob.i, ob.text, ob.icon, prep.active ? prep.progress() : null)
      guide.update(dt, t, feetL, prep.active ? null : ob.target)
      target = prep.active || gunOut || night.busy ? null : findTarget()
      pile.highlight(target?.kind === 'pile' ? target.i : -1)
      // oven progress ring
      if (oven.state === 'bake') {
        tmpV.set(ox + O.x, 2.6, oz + O.z + 1.1).project(camera)
        if (tmpV.z < 1) ui.setOvenRing((tmpV.x * 0.5 + 0.5) * window.innerWidth, (-tmpV.y * 0.5 + 0.5) * window.innerHeight, oven.t / bakeTime())
        else ui.setOvenRing(0, 0, null)
      } else ui.setOvenRing(0, 0, null)

      fx.update(dt, camera, renderer)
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
