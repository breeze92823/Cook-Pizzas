import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  QuadraticBezierCurve3,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three'
import { mulberry32 } from '../textures.js'
import { crustGeometry, discGeometry, doughGeometry, materials, PIZZA_R } from './models.js'

// One pizza from dough ball to baked, with real per-pizza state:
//  - a deformable dough sheet (polar mesh: per-angle radius + thickness) that the rolling pin
//    spreads in the direction you roll, keeping its volume, until it is a round base;
//  - sauce painted into the pizza's own canvas (alpha) wherever the bottle squeezes;
//  - cheese as hundreds of individual shreds that fall, land and pile up;
//  - baking that browns the crust, darkens the sauce and melts the shreds into a blistered layer.
// Coverage of sauce / cheese is tracked on a coarse grid so the game can tell when it is done.

export const DOUGH_R = 0.3
export const BED_Y = 0.035 // top of the crust's bed (item-local)
export const SAUCE_R = PIZZA_R - 0.08
const ANG = 72 // sheet angles
const RINGS = 14
const R0 = 0.25 // sheet radius when the ball is first pressed
const T0 = 0.3 // sheet thickness then
const RT = PIZZA_R // target radius
const GRID = 20
const GRID_R = SAUCE_R - 0.02
const MAX_SHREDS = 900

let shared = null
function geos() {
  if (shared) return shared
  const curve = new QuadraticBezierCurve3(new Vector3(-0.026, 0, 0), new Vector3(0, 0.005, 0.011), new Vector3(0.026, 0, 0))
  shared = {
    ball: doughGeometry(4, 2),
    crust: crustGeometry(),
    sauce: discGeometry(SAUCE_R, 0, 0, 56),
    melt: discGeometry(SAUCE_R - 0.012, 0.006, 7, 48),
    shred: new TubeGeometry(curve, 5, 0.0058, 5, false),
    pep: new CylinderGeometry(0.046, 0.048, 0.012, 18),
    sheetColors: null,
  }
  return shared
}

// Grid cells that lie on the pizza's sauce bed.
const CELLS = (() => {
  const inside = new Uint8Array(GRID * GRID)
  let n = 0
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const x = ((i + 0.5) / GRID) * 2 * GRID_R - GRID_R
      const z = ((j + 0.5) / GRID) * 2 * GRID_R - GRID_R
      if (Math.hypot(x, z) < GRID_R - 0.01) {
        inside[j * GRID + i] = 1
        n++
      }
    }
  return { inside, n }
})()
const cellCentre = (k, out) => {
  const i = k % GRID
  const j = (k / GRID) | 0
  out.x = ((i + 0.5) / GRID) * 2 * GRID_R - GRID_R
  out.z = ((j + 0.5) / GRID) * 2 * GRID_R - GRID_R
  return out
}

const RAW_CRUST = new Color('#efcb8a')
const BAKED_CRUST = new Color('#cf8236')
const RAW_SHRED = new Color('#ffe98f')
const BAKED_SHRED = new Color('#ffbf2e')
const BURNT = new Color('#2a1408')
const o3 = new Object3D()
const tmpC = { x: 0, z: 0 }

// One shared topping material per recipe (pepperoni keeps models.js's own).
const recipeMats = new Map()
function recipeMaterial(r) {
  if (r.id === 'toppings') return materials().pepperoni
  if (!recipeMats.has(r.id)) recipeMats.set(r.id, new MeshStandardMaterial({ color: r.color, roughness: 0.55, emissive: r.glow ? r.color : '#000000', emissiveIntensity: r.glow ? 0.9 : 0 }))
  return recipeMats.get(r.id)
}

export class PizzaItem {
  constructor(golden = false, toppings = false) {
    const m = materials()
    const g = geos()
    this.golden = golden
    this.toppings = toppings
    // quality (index.js starsOf): seconds of hand prep, the oven pull score, burnt, made by the line
    this.prepTime = 0
    this.bakeScore = null
    this.burnt = false
    this.machine = false
    this.stage = 'dough'
    this.obj = new Group()
    this.obj.userData.pizza = this

    this.ball = new Mesh(g.ball, golden ? m.golden : m.dough)
    this.ball.scale.setScalar(DOUGH_R)
    this.ball.position.y = DOUGH_R * 0.5
    this.ball.castShadow = true

    this.crustMat = (golden ? m.crustGolden : m.crust).clone()
    this.crust = new Mesh(g.crust, this.crustMat)
    this.crust.castShadow = true
    this.crust.receiveShadow = true

    // sauce: painted into this pizza's own canvas
    const c = document.createElement('canvas')
    c.width = c.height = 128
    this.sauceCtx = c.getContext('2d')
    this.sauceTex = new CanvasTexture(c)
    this.sauceTex.colorSpace = SRGBColorSpace
    this.sauceMat = new MeshStandardMaterial({ map: this.sauceTex, transparent: true, depthWrite: false, roughness: 0.45, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    this.sauce = new Mesh(g.sauce, this.sauceMat)
    this.sauce.position.y = BED_Y + 0.0015
    this.sauce.renderOrder = 1
    this.sauceCells = new Uint8Array(GRID * GRID)
    this.sauceCount = 0
    this.saucePainted = false

    // cheese: individual shreds
    this.shredMat = new MeshStandardMaterial({ color: RAW_SHRED.clone(), roughness: 0.55 })
    this.shreds = new InstancedMesh(g.shred, this.shredMat, MAX_SHREDS)
    this.shreds.count = 0
    this.shreds.castShadow = false
    this.shreds.frustumCulled = false
    this.shredData = [] // { x, y, z, vx, vy, vz, ry, rx, landed, ty }
    this.cheeseCells = new Uint8Array(GRID * GRID)
    this.cheeseStack = new Uint8Array(GRID * GRID)
    this.cheeseCount = 0
    this.meltMat = m.cheeseBaked.clone()
    this.meltMat.transparent = true
    this.meltMat.opacity = 0
    this.melt = new Mesh(g.melt, this.meltMat)
    this.melt.position.y = BED_Y + 0.003

    this.peps = new Group()
    const rand = mulberry32(golden ? 9 : 3)
    const spots = [[0, 0], [0.19, 0.06], [-0.17, 0.12], [0.06, -0.2], [-0.13, -0.15], [0.1, 0.22], [-0.26, -0.02], [0.24, -0.14], [-0.04, 0.3], [0.27, 0.12]]
    // `toppings`: false, true (pepperoni) or a KITCHEN.recipes entry (its colour, maybe glowing)
    const topMat = toppings && typeof toppings === 'object' ? recipeMaterial(toppings) : m.pepperoni
    for (const [x, z] of spots) {
      const p = new Mesh(g.pep, topMat)
      p.position.set(x + (rand() - 0.5) * 0.03, BED_Y + 0.022, z + (rand() - 0.5) * 0.03)
      p.rotation.y = rand() * 6
      p.castShadow = true
      this.peps.add(p)
    }
    this.pepsShown = 0

    this.sheet = null
    this.obj.add(this.ball, this.crust, this.sauce, this.melt, this.shreds, this.peps)
    this.setStage('dough')
  }

  get flat() {
    return this.stage !== 'dough'
  }

  // Final look of a stage (also used when something skips its animation).
  setStage(stage) {
    this.stage = stage
    const i = ['dough', 'rolled', 'sauced', 'cheesed', 'baked'].indexOf(stage)
    this.ball.visible = i === 0 && !this.sheet
    this.crust.visible = i >= 1
    this.crust.scale.set(1, 1, 1)
    this.sauce.visible = i >= 2 || this.saucePainted
    this.shreds.visible = i >= 3 || this.cheeseCount > 0
    this.melt.visible = i >= 4
    this.peps.visible = i >= 3 && this.toppings
    if (i >= 3 && this.toppings) for (const p of this.peps.children) p.scale.setScalar(1)
    if (i >= 4) this.bake(1)
  }

  // A finished-looking pizza at `stage` without the hand work (a teammate's pizza on their prep
  // spot, or one taken out of the shared oven that this client never saw being made).
  dressAs(stage) {
    const i = ['dough', 'rolled', 'sauced', 'cheesed', 'baked'].indexOf(stage)
    if (i >= 2) {
      for (const k of [0.4, 0.7, 1]) this.fillSauce(k)
      this.saucePainted = true
      this.flushSauce()
    }
    if (i >= 3 && !this.shreds.count) {
      for (let n = 0; n < 420; n++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * SAUCE_R * 0.95
        this.dropShred(Math.cos(a) * r, BED_Y + 0.02, Math.sin(a) * r, 0, 0, 0)
      }
      this.updateShreds(1)
    }
    this.setStage(stage)
    return this
  }

  // --- Rolling: the deformable sheet -----------------------------------------------------------------
  startRoll() {
    if (this.sheet) return this.sheet
    const g = geos()
    const n = 1 + RINGS * ANG
    const pos = new Float32Array(n * 3)
    const uv = new Float32Array(n * 2)
    const col = new Float32Array(n * 3)
    const rand = mulberry32(this.golden ? 77 : 41)
    for (let i = 0; i < n * 3; i++) col[i] = 0.92 + rand() * 0.08
    const idx = []
    for (let a = 0; a < ANG; a++) {
      const a1 = (a + 1) % ANG
      idx.push(0, 1 + a1, 1 + a)
      for (let r = 0; r < RINGS - 1; r++) {
        const p = 1 + r * ANG + a
        const q = 1 + r * ANG + a1
        const p2 = p + ANG
        const q2 = q + ANG
        idx.push(p, q, p2, q, q2, p2)
      }
    }
    const geo = new BufferGeometry()
    geo.setIndex(idx)
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new Float32BufferAttribute(col, 3))
    const m = materials()
    const mesh = new Mesh(geo, this.golden ? m.golden : m.dough)
    mesh.castShadow = true
    mesh.receiveShadow = true
    // per-angle lumpiness that the rolling irons out
    const lump = new Float32Array(ANG)
    for (let a = 0; a < ANG; a++) lump[a] = Math.sin(a * 0.35 + 1.3) * 0.5 + Math.sin(a * 0.9 + 4) * 0.3 + (rand() - 0.5) * 0.4
    this.sheet = { mesh, R: new Float32Array(ANG).fill(R0), T: T0, squash: 0, plop: 0, lump, progress: 0, done: false }
    void g
    this.ball.visible = false
    this.obj.add(mesh)
    this.updateSheet(0)
    return this.sheet
  }

  // 0..1 (rolled radius vs the target)
  rollProgress() {
    const s = this.sheet
    if (!s) return this.stage === 'dough' ? 0 : 1
    let sum = 0
    for (let a = 0; a < ANG; a++) sum += Math.min(s.R[a] / RT, 1)
    const mean = sum / ANG
    return Math.max(0, Math.min(1, (mean - R0 / RT) / (1 - R0 / RT)))
  }

  // Pin pressed at item-local (px, pz), moved by (dx, dz) this frame; strength 0..1.
  rollAt(px, pz, dx, dz, strength) {
    const s = this.sheet
    if (!s || s.done) return 0
    const R = s.R
    const move = Math.hypot(dx, dz)
    if (move < 1e-5) return 0
    const meanR = R.reduce((a, b) => a + b, 0) / ANG
    if (Math.hypot(px, pz) > meanR + 0.22) return 0
    const gain = 0.17 * strength
    let grew = 0
    for (let a = 0; a < ANG; a++) {
      const th = (a / ANG) * Math.PI * 2
      const ux = Math.cos(th)
      const uz = Math.sin(th)
      const along = dx * ux + dz * uz
      // the edge in front of the pin is pushed the most, the one behind a little
      const bx = R[a] * ux
      const bz = R[a] * uz
      const near = Math.max(0, 1 - Math.hypot(bx - px, bz - pz) / 0.55)
      const push = (Math.max(0, along) * 1 + Math.max(0, -along) * 0.3) * (0.35 + near * 0.9)
      const lim = RT * (1.02 + s.lump[a] * 0.03 * (1 - s.progress))
      const before = R[a]
      R[a] = Math.min(lim, R[a] + push * gain)
      grew += R[a] - before
    }
    // relax neighbours so the outline stays a smooth blob
    const tmp = Float32Array.from(R)
    for (let a = 0; a < ANG; a++) R[a] = tmp[a] * 0.6 + (tmp[(a + 1) % ANG] + tmp[(a + ANG - 1) % ANG]) * 0.2
    s.squash = Math.min(1, s.squash + move * 8)
    s.progress = this.rollProgress()
    return grew
  }

  // Thickness profile of the sheet at item-local (x, z).
  sheetHeight(x, z) {
    const s = this.sheet
    if (!s) return 0
    const r = Math.hypot(x, z)
    let th = Math.atan2(z, x)
    if (th < 0) th += Math.PI * 2
    const f = (th / (Math.PI * 2)) * ANG
    const a = Math.floor(f) % ANG
    const R = s.R[a] + (s.R[(a + 1) % ANG] - s.R[a]) * (f - Math.floor(f))
    const u = r / R
    if (u >= 1) return 0
    return this.profile(u, s.progress) * this.thickness()
  }
  thickness() {
    const s = this.sheet
    let meanSq = 0
    for (let a = 0; a < ANG; a++) meanSq += s.R[a] * s.R[a]
    meanSq /= ANG
    const T = Math.max(0.045, s.T * Math.pow((R0 * R0) / meanSq, 1.5))
    return T * (1 - s.squash * 0.12) * (1 + Math.sin(s.plop * 18) * Math.exp(-s.plop * 7) * 0.25)
  }
  profile(u, prog) {
    // a soft dome (hemisphere-like) that flattens into a slab with a rounded edge
    const k = 2 + prog * 8
    const e = 0.5 - prog * 0.22
    return Math.pow(Math.max(0, 1 - Math.pow(u, k)), e)
  }

  // Rewrites the sheet's vertices (call after rolling).
  updateSheet(dt) {
    const s = this.sheet
    if (!s) return
    s.plop += dt
    s.squash = Math.max(0, s.squash - dt * 4)
    const T = this.thickness()
    const pos = s.mesh.geometry.attributes.position
    const uv = s.mesh.geometry.attributes.uv
    pos.setXYZ(0, 0, T * this.profile(0, s.progress) + 0.001, 0)
    uv.setXY(0, 0.5, 0.5)
    const wob = 1 - s.progress
    for (let r = 1; r <= RINGS; r++) {
      const u = r / RINGS
      for (let a = 0; a < ANG; a++) {
        const th = (a / ANG) * Math.PI * 2
        const R = s.R[a]
        const x = Math.cos(th) * R * u
        const z = Math.sin(th) * R * u
        const bump = (Math.sin(th * 5 + u * 7) * 0.5 + Math.sin(th * 11 - u * 13) * 0.3) * 0.08 * wob * (1 - u)
        const y = r === RINGS ? 0.0015 : T * (this.profile(u, s.progress) + bump) + 0.0015
        const i = 1 + (r - 1) * ANG + a
        pos.setXYZ(i, x, y, z)
        uv.setXY(i, 0.5 + x, 0.5 - z)
      }
    }
    pos.needsUpdate = true
    uv.needsUpdate = true
    s.mesh.geometry.computeVertexNormals()
    s.mesh.geometry.computeBoundingSphere()
  }

  // Eases the sheet into a perfect circle (k 0..1); at 1 swaps it for the crust.
  finishRoll(k) {
    const s = this.sheet
    if (!s) return
    for (let a = 0; a < ANG; a++) s.R[a] += (RT - s.R[a]) * Math.min(1, k * 0.35 + 0.08)
    s.progress = Math.max(s.progress, k)
    if (k >= 1) {
      this.obj.remove(s.mesh)
      s.mesh.geometry.dispose()
      this.sheet = null
      this.setStage('rolled')
    }
  }

  // --- Sauce -----------------------------------------------------------------------------------------
  paintSauce(x, z, radius = 0.055, alpha = 0.55) {
    const S = 128
    const ctx = this.sauceCtx
    const cx = (0.5 + x / (2 * SAUCE_R)) * S
    const cy = (0.5 + z / (2 * SAUCE_R)) * S
    const pr = (radius / (2 * SAUCE_R)) * S
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, pr)
    g.addColorStop(0, `rgba(140,16,6,${alpha})`)
    g.addColorStop(0.6, `rgba(170,26,10,${alpha * 0.9})`)
    g.addColorStop(1, 'rgba(180,30,12,0)')
    ctx.fillStyle = g
    ctx.fillRect(cx - pr, cy - pr, pr * 2, pr * 2)
    this.saucePainted = true
    this.sauce.visible = true
    this.sauceDirty = true
    // coverage
    for (let k = 0; k < GRID * GRID; k++) {
      if (!CELLS.inside[k] || this.sauceCells[k] >= 3) continue
      cellCentre(k, tmpC)
      if (Math.hypot(tmpC.x - x, tmpC.z - z) < radius * 0.85) {
        this.sauceCells[k]++
        if (this.sauceCells[k] === 3) this.sauceCount++
      }
    }
  }
  sauceCoverage() {
    return this.sauceCount / CELLS.n
  }
  // Floods the rest of the bed with sauce (k 0..1 eases the alpha up).
  fillSauce(k) {
    const ctx = this.sauceCtx
    const S = 128
    ctx.save()
    ctx.globalAlpha = 0.12 + k * 0.2
    ctx.fillStyle = '#b5200e'
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    this.sauceDirty = true
    if (k >= 1) {
      this.sauceCount = CELLS.n
      this.sauceCells.fill(3)
    }
  }
  flushSauce() {
    if (this.sauceDirty) {
      this.sauceTex.needsUpdate = true
      this.sauceDirty = false
    }
  }

  // --- Cheese ------------------------------------------------------------------------------------------
  // Spawns one falling shred at item-local (x, y, z) with velocity.
  dropShred(x, y, z, vx, vy, vz) {
    if (this.shreds.count >= MAX_SHREDS) return false
    const i = this.shreds.count++
    this.shredData[i] = { x, y, z, vx, vy, vz, ry: Math.random() * 6.28, rx: Math.random() * 6.28, spin: (Math.random() - 0.5) * 20, landed: false }
    this.shreds.visible = true
    return true
  }
  // Surface height for a shred landing at (x, z): bed + stacked cheese, rim, or the table.
  landHeight(x, z) {
    const r = Math.hypot(x, z)
    if (r > PIZZA_R + 0.01) return 0.004
    if (r > SAUCE_R + 0.02) return 0.06
    const i = Math.floor(((x + GRID_R) / (2 * GRID_R)) * GRID)
    const j = Math.floor(((z + GRID_R) / (2 * GRID_R)) * GRID)
    const k = i >= 0 && j >= 0 && i < GRID && j < GRID ? j * GRID + i : -1
    return BED_Y + 0.007 + (k >= 0 ? Math.min(this.cheeseStack[k], 5) * 0.0055 : 0)
  }
  // Returns the number of shreds that landed this frame (for sound).
  updateShreds(dt, onLand) {
    let landed = 0
    let any = false
    const d = this.shredData
    for (let i = 0; i < this.shreds.count; i++) {
      const s = d[i]
      if (!s.landed) {
        any = true
        s.vy -= 9.8 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.z += s.vz * dt
        s.rx += s.spin * dt
        const h = this.landHeight(s.x, s.z)
        if (s.y <= h) {
          s.y = h
          s.landed = true
          s.rx = Math.PI / 2 + (Math.random() - 0.5) * 0.4 // lies flat-ish
          landed++
          const r = Math.hypot(s.x, s.z)
          if (r < GRID_R) {
            const ci = Math.floor(((s.x + GRID_R) / (2 * GRID_R)) * GRID)
            const cj = Math.floor(((s.z + GRID_R) / (2 * GRID_R)) * GRID)
            const k = cj * GRID + ci
            if (k >= 0 && k < GRID * GRID) {
              this.cheeseStack[k]++
              if (CELLS.inside[k] && this.cheeseCells[k]++ === 0) this.cheeseCount++
            }
          }
          onLand?.(s)
        }
      }
      o3.position.set(s.x, s.y, s.z)
      o3.rotation.set(s.landed ? 0 : s.rx, s.ry, s.landed ? 0.0 : s.rx * 0.5)
      o3.scale.set(1, s.landed ? (s.flat ?? 1) : 1, 1)
      o3.updateMatrix()
      this.shreds.setMatrixAt(i, o3.matrix)
    }
    if (any || landed) this.shreds.instanceMatrix.needsUpdate = true
    return landed
  }
  cheeseCoverage() {
    return this.cheeseCount / CELLS.n
  }
  // Nearly out of shreds: the rest gets sprinkled automatically.
  cheeseFull() {
    return this.shreds.count >= MAX_SHREDS * 0.8
  }
  // A random bed cell with no cheese yet (item-local centre), or null.
  emptyCheeseCell(out) {
    const free = []
    for (let k = 0; k < GRID * GRID; k++) if (CELLS.inside[k] && this.cheeseCells[k] < 1) free.push(k)
    if (!free.length) return null
    return cellCentre(free[(Math.random() * free.length) | 0], out)
  }
  shredsFalling() {
    for (let i = 0; i < this.shreds.count; i++) if (!this.shredData[i].landed) return true
    return false
  }

  // Pepperoni pops in one by one (returns true when all are on).
  showPep(i) {
    const p = this.peps.children[i]
    if (!p) return
    this.peps.visible = true
    p.userData.t = 0
    p.scale.setScalar(0.001)
  }
  updatePeps(dt) {
    for (const p of this.peps.children) {
      if (p.userData.t == null) continue
      p.userData.t += dt
      const k = Math.min(1, p.userData.t / 0.3)
      const s = k < 1 ? Math.sin(k * Math.PI * 0.5) * (1 + Math.sin(k * Math.PI) * 0.4) : 1
      p.scale.set(s, 1 + (1 - k) * 2, s)
      p.position.y = BED_Y + 0.022 + (1 - k) * 0.15 + Math.min(this.cheeseStack.reduce((a, b) => Math.max(a, b), 0), 3) * 0.004
      if (k >= 1) p.userData.t = null
    }
  }

  // --- Baking --------------------------------------------------------------------------------------------
  // Left in the oven after the ding: k 0..1 darkens the crust and cheese toward burnt.
  overbake(k) {
    k = Math.max(0, Math.min(1, k))
    this.crustMat.color.copy(BAKED_CRUST).lerp(BURNT, k)
    if (this.golden) this.crustMat.emissiveIntensity = 0.7 * (1 - k)
    this.meltMat.color.setScalar(1 - k * 0.7)
    this.shredMat.color.copy(BAKED_SHRED).lerp(BURNT, k * 0.8)
  }
  bake(k) {
    k = Math.max(0, Math.min(1, k))
    if (!this.golden) this.crustMat.color.copy(RAW_CRUST).lerp(BAKED_CRUST, Math.min(1, k * 1.15))
    else this.crustMat.emissiveIntensity = 0.35 + k * 0.35
    this.shredMat.color.copy(RAW_SHRED).lerp(BAKED_SHRED, k)
    this.sauceMat.color.setScalar(1 - k * 0.18)
    const melt = Math.max(0, Math.min(1, (k - 0.3) / 0.55))
    this.melt.visible = melt > 0
    this.meltMat.opacity = melt
    // shreds slump as they melt
    const flat = 1 - melt * 0.75
    if (this.shreds.count) {
      for (let i = 0; i < this.shreds.count; i++) this.shredData[i].flat = flat
      this.updateShreds(0)
    }
    for (const p of this.peps.children) p.scale.y = 1 + k * 0.5
  }

  dispose() {
    this.sauceTex.dispose()
    this.sauceMat.dispose()
    this.shredMat.dispose()
    this.shreds.dispose()
    this.crustMat.dispose()
    this.meltMat.dispose()
    if (this.sheet) this.sheet.mesh.geometry.dispose()
  }
}

export const tmpMat4 = new Matrix4()
