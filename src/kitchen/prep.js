import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Plane, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import { KITCHEN } from '../config.js'
import { inputState, setCursorMode } from '../input.js'
import { sfx } from '../audio.js'
import { BED_Y, SAUCE_R } from './pizza.js'
import { PIZZA_R } from './models.js'

// Prep mode: the camera swoops down over the prep table and the player makes the pizza by hand.
//   1. ROLL   - hold and drag: the rolling pin follows the cursor and presses the dough, which
//               spreads in the direction you roll (volume kept) until it is a full round base.
//   2. SAUCE  - hold: the bottle squeezes a stream that paints sauce where you aim.
//   3. CHEESE - hold: the bowl tips and shreds rain down, land and pile up where you aim.
//   (+ pepperoni pops on by itself with the Pepperoni Pack)
// Each step finishes itself with a little flourish once it is mostly done. Right-drag orbits,
// the wheel zooms, Exit leaves the pizza on the table to continue later.

const STEP_OF = { dough: 'roll', rolled: 'sauce', sauced: 'cheese', cheesed: 'done' }
const PIN_R = 0.062
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const damp = (k, dt) => 1 - Math.exp(-k * dt)

export function createPrep({ root, room, camera, canvas, fx, onStep, onDone, speed }) {
  const K = KITCHEN
  const W = K.prepWork
  const O = K.origin
  const isl = K.island
  const top = isl.top
  // the pizza sits on this anchor (root-local)
  const anchor = new Group()
  anchor.position.set(K.prep, top + 0.003, isl.z + 0.08)
  root.add(anchor)

  const ray = new Raycaster()
  const ndc = new Vector2()
  const plane = new Plane(new Vector3(0, 1, 0), 0)
  const hitW = new Vector3()
  const aim = new Vector3() // anchor-local aim point (x, z), y unused
  let hasAim = false
  let pressing = false
  let pizza = null
  let step = null
  let active = false

  // camera state
  const look = { yaw: 0, pitch: 0.98, dist: 1.5 }
  const blend = { t: 1, from: new Vector3(), fromQ: new Quaternion(), dur: 0.7 }
  const out = { t: 1, pos: new Vector3(), q: new Quaternion() }
  const camPos = new Vector3()
  const camQ = new Quaternion()
  const target = new Vector3()

  // tool state
  const pinPos = new Vector3(room.pinRest.x, room.pinRest.y, room.pinRest.z) // root-local
  let pinYaw = room.pinRest.yaw
  let lastPin = null
  let squishDist = 0
  const bottle = room.bottles[0]
  const bowl = room.bowlPivot
  let lastPaint = null
  let squirtT = 0
  let patterT = 0
  let finishT = -1 // >= 0 while a step's finishing flourish plays
  let pepI = 0
  let pepT = 0
  let rainT = 0

  // sauce stream
  const stream = new Mesh(new CylinderGeometry(0.009, 0.012, 1, 8, 1, true), new MeshStandardMaterial({ color: '#b31c0c', roughness: 0.2 }))
  stream.visible = false
  root.add(stream)

  // --- pointer -----------------------------------------------------------------------------------
  function setNdc(e) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    hasAim = true
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!active) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    setNdc(e)
    pressing = true
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // fine without capture
    }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!active) return
    if (e.pointerType !== 'mouse' && !pressing) return
    setNdc(e)
  })
  const release = (e) => {
    if (e.button === 0 || e.pointerType !== 'mouse') pressing = false
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  window.addEventListener('blur', () => (pressing = false))

  // Anchor-local aim on the plane at height y (anchor-local).
  function updateAim(y) {
    if (!hasAim) return false
    ray.setFromCamera(ndc, camera)
    plane.constant = -(anchor.position.y + y)
    if (!ray.ray.intersectPlane(plane, hitW)) return false
    aim.set(hitW.x - O.x - anchor.position.x, 0, hitW.z - O.z - anchor.position.z)
    const r = Math.hypot(aim.x, aim.z)
    const max = 0.75
    if (r > max) aim.multiplyScalar(max / r)
    return true
  }

  // --- steps ---------------------------------------------------------------------------------------------
  function beginStep() {
    step = STEP_OF[pizza.stage] ?? 'done'
    if (step === 'roll') pizza.startRoll()
    if (step === 'done' && pizza.toppings && pepI < pizza.peps.children.length && pizza.stage === 'cheesed' && !pizza.pepsDone) step = 'peps'
    finishT = -1
    lastPin = null
    lastPaint = null
    onStep?.(step, progress())
  }
  function progress() {
    if (!pizza) return 0
    if (step === 'roll') return pizza.rollProgress()
    if (step === 'sauce') return Math.min(1, pizza.sauceCoverage() / W.sauceDone)
    if (step === 'cheese') return pizza.cheeseFull() ? 1 : Math.min(1, Math.min(pizza.cheeseCoverage() / W.cheeseDone, pizza.shreds.count / W.cheeseMin))
    return 1
  }
  function flourish(color) {
    const p = new Vector3()
    anchor.getWorldPosition(p)
    fx.burst(p.x, p.y + 0.08, p.z, { n: 26, speed: [1.2, 2.6], up: 1.2, color, size: [0.05, 0.1], life: [0.5, 0.9], gravity: -3, ring: true })
    fx.burst(p.x, p.y + 0.15, p.z, { n: 18, speed: [0.4, 1.4], up: 1.6, colors: ['#ffffff', '#fff3a0', color], size: [0.04, 0.08], life: [0.6, 1.2], gravity: -1.5 })
    sfx.perfect()
  }

  // Moves a tool group toward a root-local position (smoothly).
  const toward = (obj, x, y, z, k, dt) => {
    const a = damp(k, dt)
    obj.position.x += (x - obj.position.x) * a
    obj.position.y += (y - obj.position.y) * a
    obj.position.z += (z - obj.position.z) * a
  }
  const ax = () => anchor.position.x
  const az = () => anchor.position.z
  const ay = () => anchor.position.y

  function restTools(dt, except) {
    const p = room.pinPivot
    if (except !== 'roll') {
      toward(p, room.pinRest.x, room.pinRest.y, room.pinRest.z, 8, dt)
      p.rotation.y += (room.pinRest.yaw - p.rotation.y) * damp(8, dt)
      pinPos.copy(p.position)
      pinYaw = p.rotation.y
    }
    if (except !== 'sauce') {
      toward(bottle.obj, bottle.rest.x, bottle.rest.y, bottle.rest.z, 8, dt)
      bottle.bottle.rotation.x += (0 - bottle.bottle.rotation.x) * damp(8, dt)
      bottle.bottle.position.y += (0 - bottle.bottle.position.y) * damp(8, dt)
      bottle.bottle.scale.set(1, 1, 1)
    }
    if (except !== 'cheese') {
      toward(bowl, room.bowlRest.x, room.bowlRest.y, room.bowlRest.z, 8, dt)
      bowl.rotation.x += (0 - bowl.rotation.x) * damp(8, dt)
    }
  }

  // --- ROLL -------------------------------------------------------------------------------------------------
  function updateRoll(dt, sp) {
    updateAim(0.05)
    const p = room.pinPivot
    const tx = ax() + aim.x
    const tz = az() + aim.z
    // height: ride on the dough under the pin (sample along its length)
    const cyaw = Math.cos(pinYaw)
    const syaw = Math.sin(pinYaw)
    let h = 0
    for (const s of [-0.22, -0.11, 0, 0.11, 0.22]) {
      // pin axis = pivot local X -> world (cos yaw, 0, -sin yaw)
      h = Math.max(h, pizza.sheetHeight(p.position.x - ax() + cyaw * s, p.position.z - az() - syaw * s))
    }
    const ty = ay() + h + PIN_R + (pressing ? -0.004 : 0.12)
    toward(p, tx, ty, tz, pressing ? 22 : 14, dt)
    // the pin turns to roll across its direction of travel
    const prev = lastPin ?? p.position.clone()
    const dx = p.position.x - prev.x
    const dz = p.position.z - prev.z
    const move = Math.hypot(dx, dz)
    if (move > 0.0015) {
      let want = Math.atan2(dx, dz)
      // a pin is symmetric: pick the closer of the two equivalent yaws
      const d1 = Math.atan2(Math.sin(want - pinYaw), Math.cos(want - pinYaw))
      if (Math.abs(d1) > Math.PI / 2) want += Math.PI
      const d = Math.atan2(Math.sin(want - pinYaw), Math.cos(want - pinYaw))
      pinYaw += d * damp(6, dt)
    }
    p.rotation.y = pinYaw
    // roll the barrel by the distance travelled across the pin
    const fwd = dx * Math.sin(pinYaw) + dz * Math.cos(pinYaw)
    room.pin.rotation.x += fwd / PIN_R
    const touching = pressing && h > 0.004
    if (touching && move > 0.0005) {
      pizza.rollAt(p.position.x - ax(), p.position.z - az(), dx, dz, sp)
      squishDist += move
      if (squishDist > 0.09) {
        squishDist = 0
        sfx.squish(0.85 + Math.random() * 0.3)
        const w = new Vector3()
        p.getWorldPosition(w)
        fx.soft.emit({ pos: [w.x + (Math.random() - 0.5) * 0.4, w.y - 0.04, w.z + (Math.random() - 0.5) * 0.2], vel: [(Math.random() - 0.5) * 0.3, 0.25, (Math.random() - 0.5) * 0.3], life: 0.9, size: 0.12, grow: 1.2, color: '#ffffff', alpha: 0.35, drag: 1.5 })
      }
    }
    lastPin = p.position.clone()
    pizza.updateSheet(dt)
    if (pizza.rollProgress() >= 0.97 && finishT < 0) finishT = 0
    if (finishT >= 0) {
      finishT += dt
      const k = Math.min(1, finishT / 0.45)
      pizza.finishRoll(k)
      if (k >= 1) {
        flourish('#ffe9a8')
        beginStep()
      } else pizza.updateSheet(0)
    }
  }

  // --- SAUCE -------------------------------------------------------------------------------------------------
  function updateSauce(dt, sp) {
    updateAim(BED_Y)
    const b = bottle.obj
    const tx = ax() + aim.x
    const tz = az() + aim.z
    const hover = pressing ? 0.24 : 0.32
    toward(b, tx, ay() + hover, tz, 16, dt)
    // flipped nozzle-down; the bottle's base is at its origin, so lift it by its height when flipped
    bottle.bottle.rotation.x += (Math.PI - bottle.bottle.rotation.x) * damp(10, dt)
    bottle.bottle.position.y += (0.335 - bottle.bottle.position.y) * damp(10, dt)
    const sq = pressing ? 0.9 + Math.sin(performance.now() / 60) * 0.02 : 1
    bottle.bottle.scale.set(sq, 2 - sq, sq)
    // flipped (rotation PI, lifted by its height) the nozzle tip sits at the pivot
    const tipY = b.position.y
    const lx = b.position.x - ax()
    const lz = b.position.z - az()
    const flipped = bottle.bottle.rotation.x > 2.8
    const bedY = ay() + BED_Y + 0.004
    if (pressing && flipped) {
      // stream from the nozzle to the bed
      stream.visible = true
      const len = Math.max(0.01, tipY - bedY)
      stream.position.set(b.position.x, bedY + len / 2, b.position.z)
      stream.scale.set(1 + Math.sin(performance.now() / 45) * 0.15, len, 1 + Math.cos(performance.now() / 52) * 0.15)
      // paint along the path (no gaps however fast you move)
      const from = lastPaint ?? { x: lx, z: lz }
      const dist = Math.hypot(lx - from.x, lz - from.z)
      const steps = Math.max(1, Math.ceil(dist / 0.012))
      for (let i = 1; i <= steps; i++) {
        const x = from.x + ((lx - from.x) * i) / steps
        const z = from.z + ((lz - from.z) * i) / steps
        if (Math.hypot(x, z) < SAUCE_R + 0.03) pizza.paintSauce(x, z, 0.055 + Math.random() * 0.015, 0.5 * sp)
      }
      lastPaint = { x: lx, z: lz }
      squirtT -= dt
      if (squirtT <= 0) {
        squirtT = 0.11
        sfx.squirt()
        const w = new Vector3(b.position.x + O.x, bedY, b.position.z + O.z)
        fx.burst(w.x, w.y + 0.01, w.z, { n: 3, speed: [0.2, 0.6], up: 0.6, color: '#c3240f', size: [0.015, 0.03], life: [0.2, 0.4], gravity: -6, shape: fx.DOT, layer: 'soft' })
      }
    } else {
      stream.visible = false
      lastPaint = null
    }
    pizza.flushSauce()
    if (progress() >= 1 && finishT < 0) finishT = 0
    if (finishT >= 0) {
      stream.visible = false
      finishT += dt
      const k = Math.min(1, finishT / 0.5)
      pizza.fillSauce(k)
      pizza.flushSauce()
      if (k >= 1) {
        flourish('#ff6a4a')
        pizza.setStage('sauced')
        beginStep()
      }
    }
  }

  // --- CHEESE ------------------------------------------------------------------------------------------------
  const empty = { x: 0, z: 0 }
  function updateCheese(dt, sp) {
    updateAim(BED_Y)
    const tx = ax() + aim.x
    const tz = az() + aim.z
    // the bowl's lip is ~0.2 m toward the camera from its centre: keep the lip over the aim point
    const tilt = pressing ? 1.05 : 0.15
    bowl.rotation.x += (tilt - bowl.rotation.x) * damp(10, dt)
    toward(bowl, tx, ay() + 0.26 + (pressing ? 0 : 0.08), tz - 0.22 * Math.cos(bowl.rotation.x), 14, dt)
    if (pressing && bowl.rotation.x > 0.7 && finishT < 0) {
      const n = Math.round(K.prepWork.pourRate * sp * dt + Math.random())
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * 0.1
        pizza.dropShred(aim.x + Math.cos(a) * r, 0.22 + Math.random() * 0.05, aim.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.5, -0.2 - Math.random() * 0.3, (Math.random() - 0.5) * 0.5)
      }
    }
    let landed = 0
    pizza.updateShreds(dt, () => landed++)
    if (landed) {
      patterT -= dt
      if (patterT <= 0) {
        patterT = 0.03
        sfx.patter()
      }
    }
    if (progress() >= 1 && finishT < 0) finishT = 0
    if (finishT >= 0) {
      // finishing: rain cheese into the bare spots
      finishT += dt
      rainT -= dt
      if (finishT < 0.9 && rainT <= 0) {
        rainT = 0.02
        for (let i = 0; i < 3; i++) if (pizza.emptyCheeseCell(empty)) pizza.dropShred(empty.x + (Math.random() - 0.5) * 0.03, 0.3 + Math.random() * 0.2, empty.z + (Math.random() - 0.5) * 0.03, 0, -0.5, 0)
      }
      if (finishT >= 0.9 && !pizza.shredsFalling()) {
        flourish('#ffe27a')
        pizza.setStage('cheesed')
        if (pizza.toppings) for (const pp of pizza.peps.children) pp.scale.setScalar(0.001)
        pepI = 0
        beginStep()
      }
    }
  }

  // --- PEPPERONI (automatic) --------------------------------------------------------------------------------------
  function updatePeps(dt) {
    pepT -= dt
    if (pepT <= 0 && pepI < pizza.peps.children.length) {
      pizza.showPep(pepI++)
      pepT = 0.12
      sfx.pop()
    }
    pizza.updatePeps(dt)
    if (pepI >= pizza.peps.children.length && pepT < -0.35) {
      pizza.pepsDone = true
      flourish('#ff5040')
      step = 'done'
    }
  }

  // --- camera -------------------------------------------------------------------------------------------------
  function prepPose() {
    anchor.getWorldPosition(target)
    target.y += 0.02
    const cp = Math.cos(look.pitch)
    camPos.set(target.x + Math.sin(look.yaw) * cp * look.dist, target.y + Math.sin(look.pitch) * look.dist, target.z + Math.cos(look.yaw) * cp * look.dist)
  }

  const api = {
    anchor,
    get active() {
      return active
    },
    get step() {
      return step
    },
    get pizza() {
      return pizza
    },
    progress,
    start(p) {
      pizza = p
      active = true
      pressing = false
      hasAim = false
      look.yaw = 0
      look.pitch = 0.98
      look.dist = 1.5
      blend.t = 0
      blend.from.copy(camera.position)
      blend.fromQ.copy(camera.quaternion)
      setCursorMode(true)
      document.body.classList.add('prep-mode')
      if (pizza.stage === 'dough' && !pizza.sheet) {
        // plop: the ball squashes onto the table and becomes the sheet
        pizza.startRoll()
        sfx.squish(0.7)
      }
      beginStep()
    },
    // Leave prep mode (the pizza stays where it is). Returns the pizza if it is finished.
    exit() {
      active = false
      pressing = false
      stream.visible = false
      setCursorMode(false)
      document.body.classList.remove('prep-mode')
      out.t = 0
      out.pos.copy(camera.position)
      out.q.copy(camera.quaternion)
      const p = pizza
      pizza = null
      step = null
      return p
    },
    // Your prep spot on the island (x, root-local): one per seat in a team kitchen.
    setSpot(x) {
      anchor.position.x = x
    },
    // Detach the pizza from the table (it was picked up).
    clear() {
      pizza = null
    },
    update(dt) {
      if (!active) {
        restTools(dt)
        return
      }
      const sp = speed()
      if (pizza) pizza.prepTime += dt // quality: hand-prep speed (index.js starsOf)
      // orbit + zoom
      look.yaw = Math.max(-0.9, Math.min(0.9, look.yaw - inputState.look.dx * 0.004))
      look.pitch = Math.max(0.55, Math.min(1.45, look.pitch + inputState.look.dy * 0.004))
      inputState.look.dx = inputState.look.dy = 0
      if (inputState.zoom) {
        look.dist = Math.max(0.85, Math.min(2.6, look.dist + inputState.zoom * 0.12))
        inputState.zoom = 0
      }
      prepPose()
      blend.t = Math.min(1, blend.t + dt / blend.dur)
      const e = ease(blend.t)
      camera.position.copy(camPos)
      camera.lookAt(target)
      camQ.copy(camera.quaternion)
      camera.position.lerpVectors(blend.from, camPos, e)
      camera.quaternion.slerpQuaternions(blend.fromQ, camQ, e)

      if (!pizza) return
      if (blend.t < 0.6) {
        restTools(dt)
        if (pizza.sheet) pizza.updateSheet(dt)
        return
      }
      restTools(dt, step)
      if (step === 'roll') updateRoll(dt, sp)
      else if (step === 'sauce') updateSauce(dt, sp)
      else if (step === 'cheese') updateCheese(dt, sp)
      else if (step === 'peps') updatePeps(dt)
      else if (step === 'done') {
        pizza.updateShreds(dt)
        onDone?.(pizza)
        return
      }
      if (step !== 'peps') pizza.updatePeps(dt)
      onStep?.(step, progress())
    },
    // After the normal camera ran: ease from the prep view back to it.
    afterCamera(dt) {
      if (active || out.t >= 1) return
      out.t = Math.min(1, out.t + dt / 0.55)
      const e = ease(out.t)
      camPos.copy(camera.position)
      camQ.copy(camera.quaternion)
      camera.position.lerpVectors(out.pos, camPos, e)
      camera.quaternion.slerpQuaternions(out.q, camQ, e)
    },
  }
  return api
}
