import { BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { KITCHEN } from '../config.js'
import { sfx } from '../audio.js'
import { doughGeometry, materials, PIZZA_R } from './models.js'
import { DOUGH_R, PizzaItem, SAUCE_R } from './pizza.js'

// The conveyor line (KITCHEN.conveyor + KITCHEN.machines).
// A feeder hopper in the dough room drops dough balls on the belt every few seconds; the player
// can also place dough they carry on the white-outlined load spot. The belt runs through the dough
// room's east wall (behind a plastic strip curtain) under the machines the player has bought, in
// order: Dough Press (stamps the ball into a real rolled base), Sauce Spinner (spirals sauce on),
// Cheese Dropper (rains real shreds down), Conveyor Oven (bakes it in a tunnel). At the end the
// item slides into a wooden crate (stacks up to crateMax) where the player grabs it.
// Every belt item is a real PizzaItem (pizza.js), so what comes out is exactly what the player
// would have made by hand. Machines only work an item in the stage before theirs; anything else
// rides through.

const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
const easeIn = (t) => t * t * t
const easeOut = (t) => 1 - (1 - t) ** 3
const easeOutBack = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const rnd = (a, b) => a + Math.random() * (b - a)

export function buildConveyor(root, solid, fx, { toppings = () => false, golden = () => false } = {}) {
  const C = KITCHEN.conveyor
  const O = KITCHEN.origin
  const H = KITCHEN.wallHeight
  const m = materials()
  const top = C.top
  const W = C.width
  const len = C.x1 - C.x0
  const cx = (C.x0 + C.x1) / 2
  const group = new Group()
  root.add(group)

  // --- shared materials -------------------------------------------------------------------------------------------------
  const hoodMat = new MeshStandardMaterial({ color: '#4b505b', roughness: 0.55, metalness: 0.35 })
  const hoodTrim = new MeshStandardMaterial({ color: '#373b44', roughness: 0.5, metalness: 0.4 })
  const chrome = new MeshStandardMaterial({ color: '#eef1f4', roughness: 0.12, metalness: 0.95 })
  const red = new MeshStandardMaterial({ color: '#d8271f', roughness: 0.38, metalness: 0.05 })
  const white = new MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.35 })
  const sauceMat = new MeshStandardMaterial({ color: '#a8180b', roughness: 0.22, metalness: 0 })
  const cheeseMat = new MeshStandardMaterial({ color: '#ffe27a', roughness: 0.55 })
  const darkHole = new MeshStandardMaterial({ color: '#0d1216', roughness: 0.9, side: DoubleSide })
  const ovenRed = new MeshStandardMaterial({ color: '#c8382d', roughness: 0.62 })
  const ovenDark = new MeshStandardMaterial({ color: '#3a2620', roughness: 0.8 })
  const wood = new MeshStandardMaterial({ color: '#b27a45', roughness: 0.75 })
  const woodDark = new MeshStandardMaterial({ color: '#8a5a30', roughness: 0.8 })
  const hazardCyl = m.hazard.clone()
  hazardCyl.map = m.hazard.map.clone()
  hazardCyl.map.repeat.set(7, 1)
  hazardCyl.map.needsUpdate = true
  const lampMat = () => new MeshStandardMaterial({ color: '#202020', emissive: '#2bff5a', emissiveIntensity: 2.2, roughness: 0.3 })
  const setLamp = (mat, busy, t) => {
    mat.emissive.set(busy ? '#ff3b2b' : '#2bff5a')
    mat.emissiveIntensity = busy ? 1.8 + Math.sin(t * 18) * 1.2 : 1.8
  }
  const shadow = (o) =>
    o.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true
        c.receiveShadow = true
      }
    })
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = null) => {
    const me = new Mesh(geo, mat)
    me.position.set(x, y, z)
    if (parent) parent.add(me)
    return me
  }

  // --- pop-in building --------------------------------------------------------------------------------------------------
  const pops = []
  function prepPieces(pieces, parent) {
    for (const p of pieces) {
      shadow(p)
      p.userData.scale = p.scale.clone()
      p.visible = false
      parent.add(p)
    }
  }
  function popIn(pieces, animated) {
    if (!animated) {
      for (const p of pieces) p.visible = true
      return
    }
    pops.push({ pieces, t: 0 })
  }
  const wpos = new Vector3()
  function updatePops(dt) {
    for (let j = pops.length - 1; j >= 0; j--) {
      const pp = pops[j]
      pp.t += dt
      pp.pieces.forEach((p, i) => {
        const k = clamp01((pp.t - i * 0.07) / 0.35)
        if (k > 0 && !p.visible) {
          p.visible = true
          p.getWorldPosition(wpos)
          fx.burst(wpos.x, wpos.y + 0.2, wpos.z, { n: 8, speed: [1, 3], color: '#fff3b0', size: [0.12, 0.24], life: [0.3, 0.6] })
          sfx.build()
        }
        const s = k < 1 ? Math.sin(k * Math.PI * 0.5) * (1 + Math.sin(k * Math.PI) * 0.25) : 1
        p.scale.copy(p.userData.scale).multiplyScalar(Math.max(0.001, s))
      })
      if (pp.t > pp.pieces.length * 0.07 + 0.4) pops.splice(j, 1)
    }
  }
  const popping = () => pops.length > 0

  // --- the belt ---------------------------------------------------------------------------------------------------------
  const base = []
  const beltMat = m.belt.clone()
  beltMat.map = m.belt.map.clone()
  beltMat.map.repeat.set(len / 0.5, 1)
  beltMat.map.needsUpdate = true
  base.push(mesh(new BoxGeometry(len, 0.06, W - 0.02), [m.black, m.black, beltMat, m.black, m.black, m.black], cx, top - 0.03, C.z))
  for (const s of [-1, 1]) {
    base.push(mesh(new BoxGeometry(len + 0.1, 0.16, 0.06), m.steel, cx, top + 0.02, C.z + s * (W / 2 + 0.03)))
    base.push(mesh(new BoxGeometry(len + 0.1, 0.12, 0.04), m.steelDark, cx, top - 0.13, C.z + s * (W / 2 + 0.03)))
  }
  for (const x of [C.x0, C.x1]) {
    const roller = mesh(new CylinderGeometry(0.075, 0.075, W + 0.04, 18), m.steelDark, x, top - 0.05, C.z)
    roller.rotation.x = Math.PI / 2
    base.push(roller)
  }
  for (let x = C.x0 + 0.3; x <= C.x1; x += 1.5) {
    if (Math.abs(x - C.wall) < 0.5) continue
    for (const s of [-1, 1]) base.push(mesh(new BoxGeometry(0.07, top - 0.1, 0.07), m.steelDark, x, (top - 0.1) / 2, C.z + s * (W / 2 - 0.02)))
  }
  // feeder hopper (dough room end)
  const hopper = new Group()
  mesh(new BoxGeometry(1.1, 0.5, 1.1), m.yellowMachine, 0, top + 0.5, 0, hopper)
  mesh(new BoxGeometry(1.12, 0.12, 1.12), m.hazard, 0, top + 0.67, 0, hopper)
  const funnel = mesh(new CylinderGeometry(0.78, 0.36, 0.55, 4, 1, true), m.steel.clone(), 0, top + 1.02, 0, hopper)
  funnel.material.side = DoubleSide
  funnel.rotation.y = Math.PI / 4
  // dough balls peeking out of the funnel
  const peekGeo = doughGeometry(2, 7)
  for (const [x, z, s] of [[0.12, 0.05, 0.2], [-0.14, -0.08, 0.22], [0.02, -0.18, 0.19]]) mesh(peekGeo, m.dough, x, top + 1.12, z, hopper).scale.setScalar(s)
  hopper.position.set(C.x0 + 0.2, 0, C.z)
  base.push(hopper)
  base.push(mesh(new BoxGeometry(0.8, top + 0.25, 0.8), m.steelDark, C.x0 + 0.2, (top + 0.25) / 2, C.z))
  // crate on a steel stand past the end of the belt
  const crateFloor = top - 0.36
  const crate = new Group()
  crate.position.set(C.crate, 0, C.z)
  mesh(new BoxGeometry(0.98, 0.04, 0.98), m.steelDark, 0, crateFloor - 0.08, 0, crate)
  for (const [x, z] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) mesh(new BoxGeometry(0.06, crateFloor - 0.08, 0.06), m.steelDark, x, (crateFloor - 0.08) / 2, z, crate)
  mesh(new BoxGeometry(1.04, 0.04, 1.04), woodDark, 0, crateFloor - 0.02, 0, crate)
  const plank = (w, x, y, z, rotY) => {
    const p = mesh(new BoxGeometry(w, 0.11, 0.035), wood, x, y, z, crate)
    p.rotation.y = rotY
  }
  for (const y of [crateFloor + 0.07, crateFloor + 0.23]) {
    plank(1.04, 0, y, 0.505, 0)
    plank(1.04, 0, y, -0.505, 0)
    plank(1.04, 0.505, y, 0, Math.PI / 2)
    if (y < crateFloor + 0.1) plank(1.04, -0.505, y, 0, Math.PI / 2) // the belt side is low so pizzas slide in
  }
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) mesh(new BoxGeometry(0.07, 0.32, 0.07), woodDark, x, crateFloor + 0.14, z, crate)
  base.push(crate)
  prepPieces(base, group)

  // Plastic strip curtain in the wall opening (always there).
  const strips = []
  const stripGeo = new PlaneGeometry(0.17, 0.66)
  stripGeo.translate(0, -0.33, 0)
  const nStrips = Math.ceil((W + 0.3) / 0.17)
  for (let i = 0; i < nStrips; i++) {
    const s = mesh(stripGeo, m.plastic, C.wall + 0.17, top + 0.62, C.z - (nStrips - 1) * 0.085 + i * 0.17, root)
    s.rotation.y = Math.PI / 2
    strips.push(s)
  }
  mesh(new BoxGeometry(0.06, 0.05, W + 0.4), m.steelDark, C.wall + 0.17, top + 0.63, C.z, root)

  // Load spot: white outline on the belt, shown while the player carries dough.
  const loadMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false })
  const loadOutline = new Group()
  const ow = 0.96
  for (const [w, d, x, z] of [[ow, 0.035, 0, ow / 2], [ow, 0.035, 0, -ow / 2], [0.035, ow, ow / 2, 0], [0.035, ow, -ow / 2, 0]]) mesh(new BoxGeometry(w, 0.008, d), loadMat, x, 0, z, loadOutline)
  loadOutline.position.set(C.load, top + 0.006, C.z)
  loadOutline.visible = false
  group.add(loadOutline)
  const loadAnchor = new Object3D()
  loadAnchor.position.set(C.load, top + 0.04, C.z)
  group.add(loadAnchor)

  // --- machines ---------------------------------------------------------------------------------------------------------
  // A ceiling-hung hood: box + stepped skirt + duct to the ceiling. `bottom` is the hood's underside height.
  function hood(bottom, h = 0.55, d = 1.2, w = 0.9) {
    const g = new Group()
    mesh(new BoxGeometry(w, h, d), hoodMat, 0, h / 2 + 0.06, 0, g)
    mesh(new BoxGeometry(w + 0.08, 0.1, d + 0.08), hoodTrim, 0, 0.05, 0, g)
    mesh(new BoxGeometry(w + 0.02, 0.04, d + 0.02), hoodTrim, 0, h + 0.08, 0, g)
    const duct = H - (bottom + h + 0.1)
    mesh(new BoxGeometry(0.36, duct, 0.36), hoodTrim, -0.18, h + 0.1 + duct / 2, 0, g)
    g.position.y = bottom
    return g
  }
  // Front-face (+z) status lamp and pressure gauge.
  function panel(parent, y, d = 1.2, lx = -0.28, gx = 0.22) {
    const lamp = lampMat()
    mesh(new SphereGeometry(0.05, 14, 10), lamp, lx, y, d / 2 + 0.07, parent)
    mesh(new CylinderGeometry(0.06, 0.06, 0.03, 14), m.steelDark, lx, y, d / 2 + 0.055, parent).rotation.x = Math.PI / 2
    mesh(new CircleGeometry(0.095, 24), white, gx, y, d / 2 + 0.072, parent)
    mesh(new TorusGeometry(0.1, 0.014, 8, 24), chrome, gx, y, d / 2 + 0.07, parent)
    const pivot = new Group()
    pivot.position.set(gx, y, d / 2 + 0.078)
    mesh(new BoxGeometry(0.01, 0.075, 0.006), red, 0, 0.03, 0, pivot)
    parent.add(pivot)
    return { lamp, needle: pivot, p: 0 }
  }
  const gauge = (g, want, dt, t) => {
    g.p += (want - g.p) * Math.min(1, dt * (want > g.p ? 14 : 3))
    g.needle.rotation.z = 1.25 - g.p * 2.5 + Math.sin(t * 40) * 0.03 * g.p
  }

  const machines = {}
  const machList = []
  for (const def of KITCHEN.machines) {
    const g = new Group()
    g.position.set(def.x, 0, C.z)
    group.add(g)
    const mc = { def, g, built: false, pieces: [], it: null, t: 0 }
    machines[def.id] = mc
    machList.push(mc)
  }

  // Dough Press -----------------------------------------------------------------------------------
  {
    const P = machines.press
    const rest = top + 0.95
    const hoodG = hood(top + 1.22)
    const housing = mesh(new CylinderGeometry(0.13, 0.15, 0.2, 20), m.steelDark, 0, top + 1.12, 0)
    const head = new Group()
    mesh(new CylinderGeometry(0.05, 0.05, 0.75, 14), chrome, 0, 0.16 + 0.37, 0, head)
    mesh(new CylinderGeometry(0.44, 0.44, 0.14, 44), [hazardCyl, m.black, m.black], 0, 0.09, 0, head)
    mesh(new CylinderGeometry(0.43, 0.43, 0.02, 44), m.steel, 0, 0.01, 0, head)
    mesh(new TorusGeometry(0.44, 0.012, 6, 44), m.steelDark, 0, 0.16, 0, head).rotation.x = Math.PI / 2
    for (const s of [-1, 1]) {
      mesh(new BoxGeometry(0.1, 0.08, 0.14), m.steelDark, 0, 0.1, s * 0.47, head)
      mesh(new CylinderGeometry(0.035, 0.035, 0.1, 12), chrome, 0, 0.1, s * 0.5, head)
    }
    head.position.y = rest
    const rods = new Group()
    for (const s of [-1, 1]) mesh(new CylinderGeometry(0.018, 0.018, top + 1.22 - (top + 0.14), 10), chrome, 0, (top + 1.22 + top + 0.14) / 2, s * 0.5, rods)
    const pnl = panel(hoodG, 0.32)
    P.pieces.push(hoodG, housing, rods, head)
    prepPieces(P.pieces, P.g)
    const ballTop = top + 0.04 + 0.45
    const R0 = 0.25
    P.accepts = (item) => item.stage === 'dough' && !item.sheet
    P.start = (it) => {
      P.it = it
      P.t = 0
      P.hit = P.flat = P.done = false
      sfx.hiss(0.07, 0.3)
    }
    P.update = (dt, t) => {
      setLamp(pnl.lamp, !!P.it, t)
      if (!P.it) {
        head.position.y += (rest - head.position.y) * Math.min(1, dt * 6)
        gauge(pnl, 0, dt, t)
        return
      }
      P.t += dt
      const it = P.it
      const item = it.item
      const k0 = P.t
      let hb
      let pressure = 0
      if (k0 < 0.18) hb = rest + 0.06 * Math.sin((k0 / 0.18) * Math.PI * 0.5)
      else if (k0 < 0.34) hb = rest + 0.06 + (ballTop - rest - 0.06) * easeIn((k0 - 0.18) / 0.16)
      else if (k0 < 0.44) {
        if (!P.hit) {
          P.hit = true
          sfx.press()
          const wx = def.x + O.x
          const wz = C.z + O.z
          fx.burst(wx, top + 0.25, wz, { n: 30, speed: [1.5, 3.5], up: 0.6, colors: ['#ffffff', '#f6ecd6'], size: [0.04, 0.09], life: [0.4, 0.8], gravity: -7, ring: true, shape: fx.DOT, layer: 'soft' })
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2
            fx.soft.emit({ pos: [wx + Math.cos(a) * 0.35, top + 0.1, wz + Math.sin(a) * 0.35], vel: [Math.cos(a) * 1.2, 0.25, Math.sin(a) * 1.2], life: rnd(0.5, 0.9), size: 0.14, grow: 2.4, color: '#f7f1e3', alpha: 0.45, drag: 3 })
          }
        }
        const k = easeOut((k0 - 0.34) / 0.1)
        hb = ballTop + (top + 0.3 - ballTop) * k
        const f = Math.max(0.25, (hb - (top + 0.04)) / 0.45)
        const wide = DOUGH_R * (1 + (1 - f) * 0.75)
        item.ball.scale.set(wide, DOUGH_R * f, wide)
        item.ball.position.y = DOUGH_R * 0.5 * f
        pressure = 1
      } else if (k0 < 0.8) {
        if (!P.flat) {
          P.flat = true
          item.ball.scale.setScalar(DOUGH_R)
          item.ball.position.y = DOUGH_R * 0.5
          item.startRoll()
          item.obj.position.y = top + 0.003
          sfx.squish(0.7)
        }
        const k = easeOut((k0 - 0.44) / 0.36)
        const s = item.sheet
        const n = s.R.length
        for (let a = 0; a < n; a++) s.R[a] = R0 + (PIZZA_R * (1 + s.lump[a] * 0.025 * (1 - k)) - R0) * k
        s.progress = k
        s.squash = 1 - k * 0.6
        item.updateSheet(dt)
        hb = top + 0.003 + item.thickness() * item.profile(0, s.progress) + 0.003
        // flour puffs out from under the spreading rim
        if (Math.random() < dt * 30) {
          const a = Math.random() * Math.PI * 2
          const r = 0.25 + k * 0.22
          fx.soft.emit({ pos: [def.x + O.x + Math.cos(a) * r, top + 0.05, C.z + O.z + Math.sin(a) * r], vel: [Math.cos(a) * 0.8, 0.2, Math.sin(a) * 0.8], life: 0.7, size: 0.08, grow: 2, color: '#fbf6ea', alpha: 0.5, drag: 2 })
        }
        pressure = 1
      } else {
        if (!P.done) {
          P.done = true
          item.finishRoll(1)
          it.jig = 0
          sfx.hiss(0.1, 0.6)
          sfx.pop()
          fx.burst(def.x + O.x, top + 0.08, C.z + O.z, { n: 22, speed: [0.8, 2], up: 0.4, colors: ['#ffffff', '#f3e6c8'], size: [0.03, 0.06], life: [0.3, 0.6], gravity: -6, ring: true, shape: fx.DOT, layer: 'soft' })
        }
        const k = clamp01((k0 - 0.8) / 0.42)
        const low = top + 0.055
        hb = low + (rest - low) * easeOutBack(k)
        // steam vents from the head as it lifts
        if (k < 0.8 && Math.random() < dt * 25) {
          const s = Math.random() < 0.5 ? -1 : 1
          fx.soft.emit({ pos: [def.x + O.x + rnd(-0.3, 0.3), hb + 0.1, C.z + O.z + s * 0.46], vel: [0, 0.6, s * 0.4], life: 0.9, size: 0.1, grow: 2.6, color: '#ffffff', alpha: 0.35, drag: 1.5 })
        }
      }
      head.position.y = hb
      housing.scale.y = 1 + (pressure ? 0.04 : 0)
      gauge(pnl, pressure ? 0.95 : 0.15, dt, t)
      if (P.t >= 1.35) {
        it.busy = false
        P.it = null
      }
    }
  }

  // Sauce Spinner ---------------------------------------------------------------------------------
  {
    const S = machines.sauce
    const hoodG = hood(top + 1.22)
    // sauce tank on the hood
    const tank = new Group()
    mesh(new CylinderGeometry(0.17, 0.17, 0.42, 22), new MeshStandardMaterial({ color: '#ff5a45', roughness: 0.15, transparent: true, opacity: 0.55 }), 0, 0.21, 0, tank)
    const level = mesh(new CylinderGeometry(0.15, 0.15, 0.36, 22), sauceMat, 0, 0.19, 0, tank)
    mesh(new CylinderGeometry(0.19, 0.19, 0.05, 22), m.steel, 0, 0.44, 0, tank)
    tank.position.set(0.22, 0.62, 0.15)
    hoodG.add(tank)
    const motor = mesh(new CylinderGeometry(0.12, 0.14, 0.22, 20), chrome, 0, top + 1.11, 0)
    const spinner = new Group()
    mesh(new CylinderGeometry(0.03, 0.03, 0.5, 10), chrome, 0, 0.3, 0, spinner)
    mesh(new CylinderGeometry(0.42, 0.42, 0.09, 44), red, 0, 0.0, 0, spinner)
    mesh(new TorusGeometry(0.42, 0.02, 8, 44), red, 0, -0.04, 0, spinner).rotation.x = Math.PI / 2
    mesh(new CylinderGeometry(0.1, 0.1, 0.03, 18), m.steel, 0, 0.055, 0, spinner)
    const nozR = [0.05, 0.14, 0.23, 0.31]
    const streams = []
    const streamGeo = new CylinderGeometry(0.013, 0.009, 1, 8)
    streamGeo.translate(0, -0.5, 0)
    nozR.forEach((r, i) => {
      const a = (i * Math.PI) / 2
      const nz = new Group()
      nz.position.set(Math.cos(a) * r, -0.045, -Math.sin(a) * r)
      mesh(new CylinderGeometry(0.06, 0.04, 0.07, 14), white, 0, -0.035, 0, nz)
      mesh(new CylinderGeometry(0.03, 0.014, 0.05, 12), red, 0, -0.09, 0, nz)
      const st = mesh(streamGeo, sauceMat, 0, -0.11, 0, nz)
      st.visible = false
      streams.push(st)
      spinner.add(nz)
    })
    const rest = top + 1.0
    const work = top + 0.5
    spinner.position.y = rest
    const pnl = panel(hoodG, 0.32)
    S.pieces.push(hoodG, motor, spinner)
    prepPieces(S.pieces, S.g)
    let rot = 0
    let omega = 0
    let squirtT = 0
    let tankLevel = 1
    S.accepts = (item) => item.stage === 'rolled'
    S.start = (it) => {
      S.it = it
      S.t = 0
      S.fills = 0
      sfx.whirr(1.6)
    }
    S.update = (dt, t) => {
      setLamp(pnl.lamp, !!S.it, t)
      const busy = !!S.it
      const k0 = S.t
      const spraying = busy && k0 > 0.3 && k0 < 1.6
      omega += ((busy && k0 < 1.75 ? 15 : 0) - omega) * Math.min(1, dt * (busy ? 3 : 1.5))
      const prev = rot
      rot += omega * dt
      spinner.rotation.y = rot
      tankLevel = Math.min(1, tankLevel + dt * 0.05)
      level.scale.y = 0.3 + tankLevel * 0.7
      level.position.y = 0.01 + 0.18 * (0.3 + tankLevel * 0.7)
      gauge(pnl, spraying ? 0.7 : busy ? 0.3 : 0.05, dt, t)
      for (const st of streams) st.visible = spraying
      if (!busy) {
        spinner.position.y += (rest - spinner.position.y) * Math.min(1, dt * 5)
        return
      }
      S.t += dt
      const item = S.it.item
      if (k0 < 0.3) spinner.position.y = rest + (work - rest) * easeIO(k0 / 0.3)
      else if (k0 < 1.6) spinner.position.y = work + Math.sin(k0 * 30) * 0.004
      else spinner.position.y = work + (rest - work) * easeIO(clamp01((k0 - 1.6) / 0.45))
      if (spraying) {
        const len = spinner.position.y - 0.155 - (top + 0.04)
        for (const st of streams) st.scale.set(1 + Math.sin(t * 50 + st.id) * 0.15, len, 1 + Math.cos(t * 43 + st.id) * 0.15)
        nozR.forEach((r, i) => {
          const a0 = prev + (i * Math.PI) / 2
          const a1 = rot + (i * Math.PI) / 2
          const steps = Math.min(24, Math.ceil((Math.abs(a1 - a0) * r) / 0.014) + 1)
          for (let s = 0; s <= steps; s++) {
            const a = a0 + ((a1 - a0) * s) / steps
            item.paintSauce(Math.cos(a) * r, -Math.sin(a) * r, 0.062, 0.3)
          }
          if (Math.random() < dt * 14) {
            const a = a1
            fx.soft.emit({ pos: [def(S).x + O.x + Math.cos(a) * r, top + 0.06, C.z + O.z - Math.sin(a) * r], vel: [rnd(-0.6, 0.6), rnd(0.4, 0.9), rnd(-0.6, 0.6)], life: 0.35, size: 0.035, color: '#b3160a', alpha: 0.95, gravity: -6 })
          }
        })
        tankLevel = Math.max(0, tankLevel - dt * 0.25)
        squirtT -= dt
        if (squirtT <= 0) {
          squirtT = 0.11
          sfx.squirt()
        }
      }
      // even it out and finish
      const fills = [1.62, 1.72, 1.82]
      while (S.fills < fills.length && k0 >= fills[S.fills]) {
        S.fills++
        item.fillSauce(S.fills / fills.length)
        if (S.fills === fills.length) {
          item.setStage('sauced')
          sfx.pop()
        }
      }
      item.flushSauce()
      // drips as it lifts
      if (k0 > 1.6 && k0 < 2.0 && Math.random() < dt * 10) {
        const i = (Math.random() * 4) | 0
        const a = rot + (i * Math.PI) / 2
        fx.soft.emit({ pos: [def(S).x + O.x + Math.cos(a) * nozR[i], spinner.position.y - 0.16, C.z + O.z - Math.sin(a) * nozR[i]], vel: [0, -0.5, 0], life: 0.5, size: 0.03, color: '#a8180b', alpha: 1, gravity: -9 })
      }
      if (k0 >= 2.1) {
        S.it.busy = false
        S.it = null
      }
    }
  }

  // Cheese Dropper --------------------------------------------------------------------------------
  {
    const Ch = machines.cheese
    const bottom = top + 1.08
    const hoodG = hood(bottom)
    // cheese hopper on the hood with a window full of shreds
    const hop = new Group()
    mesh(new BoxGeometry(0.5, 0.42, 0.5), m.yellowMachine, 0, 0.21, 0, hop)
    mesh(new PlaneGeometry(0.34, 0.26), cheeseMat, 0, 0.22, 0.252, hop)
    mesh(new BoxGeometry(0.4, 0.04, 0.03), m.steelDark, 0, 0.37, 0.255, hop)
    mesh(new BoxGeometry(0.4, 0.04, 0.03), m.steelDark, 0, 0.07, 0.255, hop)
    hop.position.set(0.18, 0.62, 0.15)
    hoodG.add(hop)
    // the round mouth: a dark collar under the hood with a few shreds waiting inside
    const mouth = new Group()
    mesh(new CylinderGeometry(0.4, 0.4, 0.13, 36, 1, true), darkHole, 0, -0.065, 0, mouth)
    mesh(new TorusGeometry(0.4, 0.025, 8, 36), hoodTrim, 0, -0.13, 0, mouth).rotation.x = Math.PI / 2
    const cap = mesh(new CircleGeometry(0.4, 36), darkHole, 0, -0.002, 0, mouth)
    cap.rotation.x = Math.PI / 2
    for (let i = 0; i < 14; i++) {
      const sh = mesh(new BoxGeometry(0.06, 0.012, 0.012), cheeseMat, rnd(-0.25, 0.25), rnd(-0.05, -0.01), rnd(-0.25, 0.25), mouth)
      sh.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3))
    }
    hoodG.add(mouth)
    const pnl = panel(hoodG, 0.32)
    Ch.pieces.push(hoodG)
    prepPieces(Ch.pieces, Ch.g)
    const mouthY = bottom - 0.13
    const tmpC = { x: 0, z: 0 }
    let acc = 0
    let patter = 0
    let rattleT = 0
    Ch.accepts = (item) => item.stage === 'sauced'
    Ch.start = (it) => {
      Ch.it = it
      Ch.t = 0
      Ch.pepT = -1
      acc = 0
      sfx.hiss(0.05, 0.25)
    }
    Ch.update = (dt, t) => {
      setLamp(pnl.lamp, !!Ch.it, t)
      const busy = !!Ch.it
      const k0 = Ch.t
      const dropping = busy && k0 > 0.15 && k0 < 1.6
      gauge(pnl, dropping ? 0.6 : 0.05, dt, t)
      hoodG.position.x = dropping ? Math.sin(t * 70) * 0.006 : 0
      hoodG.position.z = dropping ? Math.cos(t * 63) * 0.004 : 0
      if (!busy) return
      Ch.t += dt
      const item = Ch.it.item
      if (dropping) {
        rattleT -= dt
        if (rattleT <= 0) {
          rattleT = 0.28
          sfx.rattle()
        }
        acc += dt * 330
        const ly = mouthY - item.obj.position.y
        while (acc >= 1) {
          acc--
          let tx
          let tz
          if (Math.random() < 0.6 && item.emptyCheeseCell(tmpC)) {
            tx = tmpC.x + rnd(-0.02, 0.02)
            tz = tmpC.z + rnd(-0.02, 0.02)
          } else {
            const a = Math.random() * Math.PI * 2
            const r = Math.sqrt(Math.random()) * (SAUCE_R - 0.02)
            tx = Math.cos(a) * r
            tz = Math.sin(a) * r
          }
          const sx = tx * 0.82 + rnd(-0.03, 0.03)
          const sz = tz * 0.82 + rnd(-0.03, 0.03)
          const fall = 0.42
          item.dropShred(sx, ly - rnd(0, 0.05), sz, (tx - sx) / fall, rnd(-0.4, -0.1), (tz - sz) / fall)
        }
      }
      const landed = item.updateShreds(dt)
      patter -= dt
      if (landed && patter <= 0) {
        patter = 0.035
        sfx.patter()
      }
      if (k0 > 1.6 && Ch.pepT < 0 && !item.shredsFalling()) {
        Ch.pepT = 0
        item.stage = 'cheesed'
        fx.burst(def(Ch).x + O.x, top + 0.12, C.z + O.z, { n: 14, speed: [0.5, 1.4], up: 1, colors: ['#ffe27a', '#ffffff'], size: [0.04, 0.08], life: [0.4, 0.7], gravity: -4, shape: fx.SPARK })
        sfx.pop()
      }
      if (Ch.pepT >= 0) {
        const nPep = item.toppings ? item.peps.children.length : 0
        const before = Ch.pepT
        Ch.pepT += dt
        for (let i = 0; i < nPep; i++) {
          if (before < i * 0.07 && Ch.pepT >= i * 0.07) {
            item.showPep(i)
            sfx.pop()
          }
        }
        item.updatePeps(dt)
        if (Ch.pepT > nPep * 0.07 + 0.35) {
          item.setStage('cheesed')
          Ch.it.busy = false
          Ch.it = null
        }
      }
    }
  }

  // Conveyor Oven ---------------------------------------------------------------------------------
  {
    const Ov = machines.oven
    const L = 1.9
    const D = 1.5
    const hgt = top + 0.78
    const body = new Group()
    for (const s of [-1, 1]) {
      mesh(new BoxGeometry(L, hgt, 0.2), ovenRed, 0, hgt / 2, s * (D / 2 - 0.1), body)
      // inner glowing walls
      const inner = mesh(new PlaneGeometry(L - 0.02, 0.62), new MeshStandardMaterial({ color: '#2a120a', emissive: '#ff6a1a', emissiveIntensity: 0.4, roughness: 0.9 }), 0, top + 0.36, s * (D / 2 - 0.205), body)
      inner.rotation.y = s > 0 ? Math.PI : 0
      inner.userData.glow = true
    }
    mesh(new BoxGeometry(L + 0.08, 0.2, D + 0.06), ovenRed, 0, hgt + 0.1, 0, body)
    mesh(new BoxGeometry(L + 0.12, 0.06, D + 0.1), ovenDark, 0, hgt + 0.02, 0, body)
    // gabled roof
    const roof = new Group()
    const prism = mesh(new CylinderGeometry(0.88, 0.88, L, 3, 1, false, -Math.PI / 2), ovenRed, 0, 0, 0, roof)
    prism.rotation.z = -Math.PI / 2
    roof.scale.y = 0.6
    roof.position.y = hgt + 0.2 + 0.88 * 0.5 * 0.6
    body.add(roof)
    // chimneys
    for (const x of [-0.5, 0.45]) {
      mesh(new BoxGeometry(0.24, 0.6, 0.24), ovenRed, x, hgt + 0.55, -0.25, body)
      mesh(new BoxGeometry(0.3, 0.07, 0.3), ovenDark, x, hgt + 0.88, -0.25, body)
    }
    // heating elements glowing on the tunnel ceiling
    const elemMat = new MeshStandardMaterial({ color: '#552010', emissive: '#ff5a10', emissiveIntensity: 1, roughness: 0.6 })
    for (const x of [-0.6, -0.2, 0.2, 0.6]) {
      const e = mesh(new CylinderGeometry(0.025, 0.025, D - 0.42, 10), elemMat, x, hgt - 0.05, 0, body)
      e.rotation.x = Math.PI / 2
    }
    // front window into the tunnel
    const winMat = new MeshStandardMaterial({ color: '#ffcf6a', emissive: '#ff9a2a', emissiveIntensity: 0.8, roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false })
    mesh(new BoxGeometry(1.0, 0.36, 0.02), winMat, 0, top + 0.32, D / 2 + 0.005, body)
    for (const [w, h, x, y] of [[1.1, 0.06, 0, top + 0.53], [1.1, 0.06, 0, top + 0.11], [0.06, 0.48, -0.53, top + 0.32], [0.06, 0.48, 0.53, top + 0.32]]) mesh(new BoxGeometry(w, h, 0.05), ovenDark, x, y, D / 2 + 0.01, body)
    // knobs + temperature dial on the front
    for (const x of [-0.86, -0.7]) mesh(new CylinderGeometry(0.04, 0.04, 0.04, 14), m.black, x, top + 0.18, D / 2 + 0.02, body).rotation.x = Math.PI / 2
    const pnl = panel(body, top + 0.4, D - 0.14, -0.78, 0.76)
    // heat-proof flaps at both tunnel mouths
    const flaps = []
    const flapGeo = new PlaneGeometry(0.19, 0.6)
    flapGeo.translate(0, -0.3, 0)
    const flapMat = new MeshStandardMaterial({ color: '#4a3a32', roughness: 0.7, transparent: true, opacity: 0.8, side: DoubleSide })
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const f = mesh(flapGeo, flapMat, s * (L / 2 + 0.01), hgt - 0.02, -0.48 + i * 0.19, body)
        f.rotation.y = Math.PI / 2
        f.userData.side = s
        flaps.push(f)
      }
    }
    const light = new PointLight('#ff8a2a', 0, 3.2, 1.6)
    light.position.set(0, top + 0.45, 0)
    light.visible = false
    body.add(light)
    Ov.pieces.push(body)
    prepPieces(Ov.pieces, Ov.g)
    const glows = []
    body.traverse((o) => o.userData.glow && glows.push(o.material))
    let heat = 0
    let crackT = 0
    Ov.accepts = (item) => item.stage === 'cheesed'
    Ov.start = (it) => {
      Ov.it = it
      Ov.t = 0
      sfx.ovenIn()
    }
    Ov.onBuilt = () => {
      light.visible = true
      solid(L / 2, hgt / 2 + 0.1, D / 2, def(Ov).x, hgt / 2 + 0.1, C.z)
    }
    Ov.update = (dt, t, belt) => {
      if (!Ov.built) return
      const busy = !!Ov.it
      heat += ((busy ? 1 : 0.45) - heat) * Math.min(1, dt * 2)
      const fl = Math.sin(t * 17) * 0.08 + Math.sin(t * 29) * 0.06 + Math.random() * 0.05
      light.intensity = heat * 6 + fl * 4
      winMat.emissiveIntensity = 0.6 + heat * 1.4 + fl
      elemMat.emissiveIntensity = 0.8 + heat * 1.6 + fl * 2
      for (const g of glows) g.emissiveIntensity = 0.25 + heat * 0.6 + fl
      setLamp(pnl.lamp, busy, t)
      gauge(pnl, 0.35 + heat * 0.55, dt, t)
      // smoke out of the chimneys, heat shimmer at the mouths
      const wx = def(Ov).x + O.x
      const wz = C.z + O.z
      if (Math.random() < dt * (1.2 + heat * 3)) {
        const x = Math.random() < 0.5 ? -0.5 : 0.45
        fx.soft.emit({ pos: [wx + x, hgt + 0.95, wz - 0.25], vel: [rnd(-0.1, 0.1), 0.6, rnd(-0.1, 0.1)], life: 2.2, size: 0.18, grow: 2.5, color: '#9a9590', alpha: 0.22, drag: 0.5, wander: 0.3 })
      }
      if (Math.random() < dt * heat * 6) {
        const s = Math.random() < 0.5 ? -1 : 1
        fx.glow.emit({ pos: [wx + s * (L / 2 + 0.05), top + rnd(0.15, 0.5), wz + rnd(-0.4, 0.4)], vel: [s * 0.2, 0.5, 0], life: 0.5, size: 0.05, color: '#ff9a2a', alpha: 0.8 })
      }
      // flaps swing when something rides through
      for (const f of flaps) {
        const mx = def(Ov).x + f.userData.side * (L / 2)
        const near = belt.some((b) => Math.abs(b.x - mx) < 0.5)
        f.rotation.z = Math.sin(t * 2 + f.position.z * 5) * 0.03 + (near ? Math.sin(t * 9 + f.position.z * 9) * 0.35 : 0)
      }
      if (!busy) return
      Ov.t += dt
      const item = Ov.it.item
      const bk = clamp01(Ov.t / def(Ov).bake)
      item.bake(bk)
      crackT -= dt
      if (crackT <= 0) {
        crackT = rnd(0.05, 0.2)
        sfx.crackle()
      }
      if (Math.random() < bk * dt * 18) {
        const a = Math.random() * 6.28
        const r = Math.random() * 0.33
        fx.glow.emit({ pos: [wx + Math.cos(a) * r, top + 0.08, wz + Math.sin(a) * r], vel: [0, 0.15, 0], life: 0.35, size: 0.05, grow: 1.5, color: '#fff1b0', alpha: 0.8 })
      }
      if (bk >= 1) {
        item.setStage('baked')
        sfx.ding()
        fx.burst(wx + L / 2 + 0.1, top + 0.4, wz, { n: 18, speed: [0.3, 1], up: 1.2, color: '#ffffff', layer: 'soft', size: [0.2, 0.4], life: [0.8, 1.4], gravity: 0.6, shape: fx.DOT })
        Ov.it.busy = false
        Ov.it = null
      }
    }
  }
  function def(mc) {
    return mc.def
  }

  // --- belt items -------------------------------------------------------------------------------------------------------
  const items = [] // riding, ordered front (largest x) first: { item, x, hopper, busy, jig }
  const slides = [] // sliding off the end into the crate
  const crateStack = [] // in the crate, bottom first
  let built = false
  let spawnT = 1.5
  let loading = false
  const baseY = (item) => (item.stage === 'dough' && !item.sheet ? top + 0.04 : top + 0.003)
  const heightOf = (item) => (item.flat ? 0.075 : 0.4)
  const stackTop = () => crateStack.reduce((h, s) => h + heightOf(s.item), 0)
  const beltFree = (x) => items.every((it) => Math.abs(it.x - x) > C.gap - 0.001)
  const total = () => items.length + slides.length + crateStack.length + (loading ? 1 : 0)

  function addItem(item, x, hopper) {
    group.attach(item.obj)
    item.obj.rotation.set(0, 0, 0)
    item.obj.scale.set(1, 1, 1)
    item.obj.position.set(x, baseY(item), C.z)
    items.push({ item, x, hopper, busy: false, jig: null, pop: hopper ? 0 : 1 })
    items.sort((a, b) => b.x - a.x)
  }

  const api = {
    get built() {
      return built
    },
    has: (id) => !!machines[id]?.built,
    // Instantly (on load) or with the build animation.
    build(animated) {
      if (built) return
      built = true
      solid(len / 2 + 0.1, (top + 0.1) / 2, W / 2 + 0.08, cx, (top + 0.1) / 2, C.z)
      solid(0.55, 0.45, 0.55, C.crate, 0.45, C.z)
      popIn(base, animated)
    },
    buildMachine(id, animated) {
      const mc = machines[id]
      if (!mc || mc.built) return
      mc.built = true
      popIn(mc.pieces, animated)
      mc.onBuilt?.()
    },
    // The crate: how many are waiting, and the world position of the top one (for the prompt).
    get waiting() {
      return crateStack.length
    },
    get topStage() {
      return crateStack.at(-1)?.item.stage ?? null
    },
    crateAt(out) {
      return out.set(C.crate + O.x, crateFloor + stackTop() + 0.15, C.z + O.z)
    },
    crateLocal: [C.crate, crateFloor + 0.4, C.z],
    // Takes the top item out of the crate: { item, hopper } or null. The item stays in the scene.
    take() {
      const s = crateStack.pop()
      if (!s) return null
      return { item: s.item, hopper: s.hopper }
    },
    // Load spot: free for a dough ball the player carries?
    canLoad() {
      return built && !loading && !popping() && beltFree(C.load) && total() < C.capacity + 2
    },
    loadLocal: [C.load, top + 0.2, C.z],
    loadAnchor,
    reserveLoad() {
      loading = true
    },
    // The item has landed on the load anchor (index.js flew it there).
    place(item) {
      loading = false
      addItem(item, C.load, false)
      sfx.thud()
      fx.burst(C.load + O.x, top + 0.1, C.z + O.z, { n: 10, speed: [0.6, 1.4], up: 0.5, colors: ['#f3e6c8', '#ffffff'], size: [0.04, 0.08], life: [0.3, 0.6], gravity: -5, ring: true, shape: fx.DOT, layer: 'soft' })
    },
    update(dt, t, { holdingDough = false } = {}) {
      updatePops(dt)
      // strips sway a little; more when something passes
      const nearWall = items.some((it) => Math.abs(it.x - C.wall) < 0.6)
      for (let i = 0; i < strips.length; i++) strips[i].rotation.z = Math.sin(t * 2 + i) * 0.03 + (nearWall ? Math.sin(t * 9 + i * 0.7) * 0.25 : 0)
      const showLoad = holdingDough && api.canLoad()
      loadOutline.visible = showLoad
      if (showLoad) loadMat.opacity = 0.55 + Math.sin(t * 6) * 0.35
      for (const mc of machList) if (mc.built) mc.update(dt, t, items)
      if (!built || popping()) return
      beltMat.map.offset.x -= (dt * C.speed) / 0.5

      // feeder
      spawnT -= dt
      if (spawnT <= 0 && total() < C.capacity && beltFree(C.x0 + 0.3)) {
        spawnT = C.every
        const item = new PizzaItem(golden(), toppings())
        item.machine = true // made by the line: fixed prep quality (index.js starsOf)
        group.add(item.obj)
        addItem(item, C.x0 + 0.3, true)
        items.find((i) => i.item === item).pop = 0
        fx.burst(C.x0 + 0.2 + O.x, top + 0.7, C.z + O.z, { n: 10, speed: [0.5, 1.5], color: '#ffffff', layer: 'soft', size: [0.2, 0.4], gravity: 0.3, life: [0.6, 1] })
        sfx.grab(item.golden)
      }

      // ride: the front item goes for the crate (or waits short of it when the crate is full),
      // the rest keep a gap; a built machine stops an item it can work at its station.
      const crateRoom = crateStack.length + slides.length < C.crateMax
      for (let k = 0; k < items.length; k++) {
        const it = items[k]
        if (it.busy) continue
        let lim = k === 0 ? (crateRoom ? C.x1 : C.x1 - 0.5) : items[k - 1].x - C.gap
        for (const mc of machList) if (mc.built && it.x <= mc.def.x + 1e-4 && mc.accepts(it.item)) lim = Math.min(lim, mc.def.x)
        if (lim > it.x) {
          const step = Math.min(lim - it.x, C.speed * dt)
          it.x += step
          if (!it.item.flat) it.item.ball.rotation.z -= step / DOUGH_R
        }
      }
      for (const mc of machList) {
        if (!mc.built || mc.it) continue
        const it = items.find((i) => !i.busy && Math.abs(i.x - mc.def.x) < 1e-3 && mc.accepts(i.item))
        if (it) {
          it.busy = true
          mc.start(it)
        }
      }
      // off the end into the crate
      if (items[0] && !items[0].busy && items[0].x >= C.x1 - 1e-3 && crateRoom) {
        const it = items.shift()
        slides.push({ it, t: 0, fromY: it.item.obj.position.y })
        sfx.slide()
      }
      for (const it of items) {
        const o = it.item.obj
        o.position.x = it.x
        if (!it.busy || !it.item.sheet) o.position.y = baseY(it.item)
        if (it.pop < 1) {
          it.pop = Math.min(1, it.pop + dt * 4)
          const s = 0.5 + 0.5 * Math.sin(it.pop * Math.PI * 0.5) * (1 + Math.sin(it.pop * Math.PI) * 0.3)
          o.scale.setScalar(s)
        }
        jiggle(it, dt)
      }
      for (let j = slides.length - 1; j >= 0; j--) {
        const s = slides[j]
        s.t += dt
        const k = clamp01(s.t / 0.42)
        const o = s.it.item.obj
        const below = stackTop()
        const toY = crateFloor + below + (s.it.item.flat ? 0.003 : 0.04)
        o.position.x = C.x1 + (C.crate - C.x1) * easeIO(k)
        o.position.y = s.fromY + (toY - s.fromY) * k + Math.sin(k * Math.PI) * 0.1
        o.rotation.z = -Math.sin(k * Math.PI) * 0.3
        if (k >= 1) {
          o.rotation.z = 0
          slides.splice(j, 1)
          s.it.jig = 0
          crateStack.push(s.it)
          fx.burst(C.crate + O.x, toY + 0.05, C.z + O.z, { n: 8, speed: [0.4, 1], up: 0.6, colors: ['#ffffff', '#f3e6c8'], size: [0.03, 0.06], life: [0.3, 0.5], gravity: -4, shape: fx.DOT, layer: 'soft' })
        }
      }
      for (const s of crateStack) {
        jiggle(s, dt)
        // steam off hot pizzas waiting in the crate
        if (s.item.stage === 'baked' && Math.random() < dt * 2.5) {
          s.item.obj.getWorldPosition(wpos)
          fx.soft.emit({ pos: [wpos.x + rnd(-0.25, 0.25), wpos.y + 0.08, wpos.z + rnd(-0.25, 0.25)], vel: [0, 0.35, 0], life: 1.3, size: 0.1, grow: 2.2, color: '#ffffff', alpha: 0.25 })
        }
      }
    },
  }
  // A freshly pressed / landed base wobbles like real dough.
  function jiggle(it, dt) {
    if (it.jig == null || !it.item.flat) return
    it.jig += dt
    const w = Math.sin(it.jig * 26) * Math.exp(-it.jig * 6)
    it.item.crust.scale.set(1 + w * 0.035, 1 - w * 0.25, 1 + w * 0.035)
    if (it.jig > 1.2) {
      it.jig = null
      it.item.crust.scale.set(1, 1, 1)
    }
  }
  return api
}
