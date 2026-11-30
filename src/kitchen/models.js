import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
} from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32, paintBrushed, paintPlanks, paintTiles } from '../textures.js'
import { boxGeo, paintBrick } from '../lobby/kit.js'
import { neon } from '../propkit.js'

// Kitchen look: canvas textures, shared materials and procedural models (dough, pizza layers,
// rolling pin, sauce bottle, cheese, brick oven, furniture). Every model is built once and shared;
// pieces that animate are returned as separate meshes so stations can move them.

const cv = (w, h = w) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function tex(canvas, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new CanvasTexture(canvas)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = 8
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}

// --- Painters -----------------------------------------------------------------------------------
function paintConcrete(size = 256, seed = 31, base = [150, 152, 156]) {
  const rand = mulberry32(seed)
  const c = cv(size)
  const x = c.getContext('2d')
  x.fillStyle = `rgb(${base})`
  x.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const v = (rand() - 0.5) * 34
    x.fillStyle = `rgba(${base[0] + v},${base[1] + v},${base[2] + v},${0.25 + rand() * 0.35})`
    const r = 2 + rand() * 18
    x.beginPath()
    x.arc(rand() * size, rand() * size, r, 0, Math.PI * 2)
    x.fill()
  }
  for (let i = 0; i < 2400; i++) {
    x.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)'
    x.fillRect(rand() * size, rand() * size, 1.5, 1.5)
  }
  return c
}

// Wide brown planks with soft grain streaks, seams and the odd knot (prep table, counters).
function paintTableWood(size = 512, planks = 4) {
  const rand = mulberry32(64)
  const c = cv(size)
  const x = c.getContext('2d')
  const h = size / planks
  for (let p = 0; p < planks; p++) {
    const t = 0.85 + rand() * 0.25
    x.fillStyle = `rgb(${150 * t},${92 * t},${56 * t})`
    x.fillRect(0, p * h, size, h)
    for (let i = 0; i < 70; i++) {
      const y = p * h + rand() * h
      x.strokeStyle = rand() < 0.5 ? `rgba(70,35,15,${0.08 + rand() * 0.1})` : `rgba(255,220,170,${0.05 + rand() * 0.06})`
      x.lineWidth = 1 + rand() * 2.5
      x.beginPath()
      x.moveTo(0, y)
      for (let u = 0; u <= size; u += 32) x.lineTo(u, y + Math.sin(u * 0.02 + i) * 2.5 * rand())
      x.stroke()
    }
    if (rand() < 0.7) {
      const kx = rand() * size
      const ky = p * h + h * (0.3 + rand() * 0.4)
      const g = x.createRadialGradient(kx, ky, 0, kx, ky, 12)
      g.addColorStop(0, 'rgba(60,28,10,0.7)')
      g.addColorStop(1, 'rgba(60,28,10,0)')
      x.fillStyle = g
      x.fillRect(kx - 14, ky - 8, 28, 16)
    }
    x.fillStyle = 'rgba(40,18,6,0.85)'
    x.fillRect(0, p * h, size, 3)
    // a butt joint somewhere along the plank
    const j = rand() * size
    x.fillRect(j, p * h, 3, h)
  }
  return c
}

// Squares of white glazed tile (wainscot), grout lines.
function paintWallTile(size = 256, per = 4) {
  const rand = mulberry32(77)
  const c = cv(size)
  const x = c.getContext('2d')
  x.fillStyle = '#bfc3c4'
  x.fillRect(0, 0, size, size)
  const s = size / per
  for (let j = 0; j < per; j++)
    for (let i = 0; i < per; i++) {
      const v = 238 + rand() * 14
      x.fillStyle = `rgb(${v},${v},${v - 2})`
      x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4)
      const g = x.createLinearGradient(i * s, j * s, i * s + s, j * s + s)
      g.addColorStop(0, 'rgba(255,255,255,0.35)')
      g.addColorStop(1, 'rgba(0,0,0,0.04)')
      x.fillStyle = g
      x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4)
    }
  return c
}

// Fine rubber belt with cleats (conveyor), tiles along U.
function paintBelt() {
  const c = cv(128, 64)
  const x = c.getContext('2d')
  x.fillStyle = '#2a2d31'
  x.fillRect(0, 0, 128, 64)
  for (let i = 0; i < 4; i++) {
    x.fillStyle = '#1a1c1f'
    x.fillRect(i * 32, 0, 6, 64)
    x.fillStyle = '#3c4046'
    x.fillRect(i * 32 + 6, 0, 2, 64)
  }
  return c
}

// Melted, baked cheese: golden base with browned blisters.
function paintBakedCheese(size = 256) {
  const rand = mulberry32(12)
  const c = cv(size)
  const x = c.getContext('2d')
  x.fillStyle = '#ffcf52'
  x.fillRect(0, 0, size, size)
  for (let i = 0; i < 160; i++) {
    const r = 3 + rand() * 12
    const px = rand() * size
    const py = rand() * size
    const g = x.createRadialGradient(px, py, 0, px, py, r)
    const brown = rand() < 0.35
    g.addColorStop(0, brown ? 'rgba(178,96,22,0.9)' : 'rgba(255,240,170,0.9)')
    g.addColorStop(1, brown ? 'rgba(178,96,22,0)' : 'rgba(255,240,170,0)')
    x.fillStyle = g
    x.fillRect(px - r, py - r, r * 2, r * 2)
  }
  return c
}

// Cheese wedge: yellow paste with holes.
function paintCheeseHoles(size = 128) {
  const rand = mulberry32(3)
  const c = cv(size)
  const x = c.getContext('2d')
  x.fillStyle = '#ffd34d'
  x.fillRect(0, 0, size, size)
  for (let i = 0; i < 14; i++) {
    const r = 3 + rand() * 9
    const px = rand() * size
    const py = rand() * size
    const g = x.createRadialGradient(px, py - r * 0.3, 0, px, py, r)
    g.addColorStop(0, '#c8901a')
    g.addColorStop(1, '#e8b02a')
    x.fillStyle = g
    x.beginPath()
    x.arc(px, py, r, 0, Math.PI * 2)
    x.fill()
  }
  return c
}

// Wall clock face: ticks + numbers.
function paintClockFace() {
  const c = cv(256)
  const x = c.getContext('2d')
  x.fillStyle = '#f4f2ee'
  x.beginPath()
  x.arc(128, 128, 128, 0, Math.PI * 2)
  x.fill()
  x.strokeStyle = '#222'
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2
    const big = i % 5 === 0
    x.lineWidth = big ? 7 : 2.5
    const r0 = big ? 96 : 106
    x.beginPath()
    x.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0)
    x.lineTo(128 + Math.sin(a) * 116, 128 - Math.cos(a) * 116)
    x.stroke()
  }
  return c
}

// The front-of-house menu board.
function paintMenu() {
  const c = cv(512, 256)
  const x = c.getContext('2d')
  x.fillStyle = '#1d2420'
  x.fillRect(0, 0, 512, 256)
  x.strokeStyle = '#c9a36a'
  x.lineWidth = 10
  x.strokeRect(5, 5, 502, 246)
  x.fillStyle = '#ffd25e'
  x.font = '700 44px Fredoka, "Arial Black", sans-serif'
  x.textAlign = 'center'
  x.fillText('MENU', 256, 56)
  x.font = '600 26px Fredoka, sans-serif'
  x.textAlign = 'left'
  const rows = [['Cheese Pizza', '$50'], ['Pepperoni Pizza', '$80'], ['Golden Pizza', '$150'], ['Soda', '$3']]
  rows.forEach(([n, p], i) => {
    x.fillStyle = '#f1efe6'
    x.fillText(n, 40, 108 + i * 38)
    x.fillStyle = '#7ee07a'
    x.textAlign = 'right'
    x.fillText(p, 472, 108 + i * 38)
    x.textAlign = 'left'
  })
  return c
}

// Vent slits for lockers.
function paintLocker() {
  const c = cv(128, 256)
  const x = c.getContext('2d')
  x.fillStyle = '#2f5a5a'
  x.fillRect(0, 0, 128, 256)
  x.fillStyle = '#1d3a3a'
  for (let i = 0; i < 6; i++) x.fillRect(24, 22 + i * 12, 80, 5)
  x.fillStyle = 'rgba(255,255,255,0.08)'
  x.fillRect(0, 0, 10, 256)
  return c
}

// Yellow/black hazard stripes.
function paintStripes() {
  const c = cv(128, 32)
  const x = c.getContext('2d')
  x.fillStyle = '#ffcf1f'
  x.fillRect(0, 0, 128, 32)
  x.fillStyle = '#1b1b1b'
  for (let i = -2; i < 8; i++) {
    x.beginPath()
    x.moveTo(i * 24, 32)
    x.lineTo(i * 24 + 12, 32)
    x.lineTo(i * 24 + 28, 0)
    x.lineTo(i * 24 + 16, 0)
    x.fill()
  }
  return c
}

// Floor guide chevrons: yellow with a dark rim on a transparent background (tiles along U).
export function paintGuide() {
  const c = cv(128, 128)
  const x = c.getContext('2d')
  x.lineJoin = 'round'
  x.lineCap = 'round'
  const path = () => {
    x.beginPath()
    x.moveTo(30, 18)
    x.lineTo(92, 64)
    x.lineTo(30, 110)
  }
  path()
  x.lineWidth = 34
  x.strokeStyle = 'rgba(80,50,0,0.8)'
  x.stroke()
  path()
  x.lineWidth = 22
  x.strokeStyle = '#ffc928'
  x.stroke()
  return c
}

// --- Materials (shared) ----------------------------------------------------------------------------
let M = null
export function materials() {
  if (M) return M
  const tiles = paintTiles(512, 4)
  const planks = paintPlanks(512, 6, 21)
  const brushed = tex(paintBrushed(256), { srgb: false })
  const brick = paintBrick(512, 9)
  const ovenBrick = paintBrick(256, 14)
  const std = (o) => new MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o })
  M = {
    floor: std({ map: tex(tiles.color, { repeat: [1, 1] }), normalMap: tex(tiles.normal, { srgb: false }), roughnessMap: tex(tiles.roughness, { srgb: false }), color: '#f3f1ec', roughness: 0.55 }),
    wall: std({ color: '#f1ece2', roughness: 0.92 }),
    wallTile: std({ map: tex(paintWallTile()), roughness: 0.3 }),
    trim: std({ color: '#7b4b2b', roughness: 0.55 }),
    concrete: std({ map: tex(paintConcrete()), roughness: 0.95 }),
    concreteFloor: std({ map: tex(paintConcrete(256, 44, [128, 130, 134])), roughness: 0.9 }),
    brick: std({ map: tex(brick.color), bumpMap: tex(brick.bump, { srgb: false }), bumpScale: 2, roughness: 0.92, color: '#e9b9a3' }),
    wood: std({ map: tex(paintTableWood()), roughness: 0.5 }),
    woodDark: std({ color: '#6e3f22', roughness: 0.55 }),
    rollingPin: std({ color: '#d9a46a', roughness: 0.5 }),
    steel: std({ color: '#cfd4da', metalness: 0.75, roughness: 0.32, roughnessMap: brushed }),
    steelDark: std({ color: '#7d848c', metalness: 0.7, roughness: 0.4 }),
    cabinet: std({ color: '#d9dbde', roughness: 0.5 }),
    handle: std({ color: '#232427', roughness: 0.35, metalness: 0.4 }),
    ceiling: std({ color: '#ffffff', roughness: 1 }),
    lightPanel: neon('#fffaf0', 1.6),
    glass: new MeshStandardMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    locker: std({ map: tex(paintLocker()), roughness: 0.45, metalness: 0.3 }),
    lockerSide: std({ color: '#2f5a5a', roughness: 0.45, metalness: 0.3 }),
    counterRed: std({ color: '#d8432e', roughness: 0.5 }),
    counterTop: std({ color: '#f0e6d6', roughness: 0.3 }),
    hazard: std({ map: tex(paintStripes(), { repeat: [2, 1] }), roughness: 0.5 }),
    yellowMachine: std({ color: '#ffd21f', roughness: 0.4, metalness: 0.1 }),
    ovenBrick: std({ map: tex(ovenBrick.color, { repeat: [6, 3] }), bumpMap: tex(ovenBrick.bump, { srgb: false, repeat: [6, 3] }), bumpScale: 2, color: '#ff9b84', roughness: 0.85, side: DoubleSide }),
    ovenBase: std({ map: tex(paintConcrete(256, 8, [200, 186, 160])), roughness: 0.9 }),
    soot: new MeshBasicMaterial({ color: '#120804' }),
    ember: neon('#ff6a1a', 2.2),
    belt: std({ map: tex(paintBelt(), { repeat: [1, 1] }), roughness: 0.8 }),
    dough: std({ color: '#e2bd80', roughness: 0.78, vertexColors: true }),
    pileDough: std({ color: '#c8a76c', roughness: 0.88, vertexColors: true }),
    golden: std({ color: '#ffc21a', emissive: '#a86b00', emissiveIntensity: 0.45, roughness: 0.32, metalness: 0.25, vertexColors: true }),
    crust: std({ color: '#efcb8a', roughness: 0.8, vertexColors: true }),
    crustBaked: std({ color: '#d99243', roughness: 0.62, vertexColors: true }),
    crustGolden: std({ color: '#ffcb3a', emissive: '#8a5600', emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.2, vertexColors: true }),
    sauce: std({ color: '#b92416', roughness: 0.28, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    cheese: std({ color: '#ffe27a', roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    cheeseBaked: std({ map: tex(paintBakedCheese()), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    pepperoni: std({ color: '#a8261a', roughness: 0.4 }),
    cheeseBlock: std({ map: tex(paintCheeseHoles()), roughness: 0.5 }),
    bottle: std({ color: '#d61f1f', roughness: 0.2, metalness: 0.05 }),
    bottleCap: std({ color: '#f5f5f5', roughness: 0.3 }),
    bowl: std({ color: '#f7f7f4', roughness: 0.25 }),
    clockFace: std({ map: tex(paintClockFace()), roughness: 0.4 }),
    clockRim: std({ color: '#b3242a', roughness: 0.35 }),
    black: std({ color: '#1a1a1c', roughness: 0.5 }),
    menu: std({ map: tex(paintMenu()), roughness: 0.7 }),
    box: std({ color: '#c98f4f', roughness: 0.85 }),
    can: std({ color: '#c62b2b', roughness: 0.3, metalness: 0.5 }),
    green: std({ color: '#2fbf46', roughness: 0.6 }),
    cork: std({ color: '#b58a56', roughness: 0.95 }),
    skin: std({ color: '#f2c79a', roughness: 0.7 }),
    sleeve: std({ color: '#f3f0ea', roughness: 0.75 }),
    pizzaBox: std({ color: '#e7c38a', roughness: 0.85 }),
    plastic: new MeshStandardMaterial({ color: '#cfe8f2', transparent: true, opacity: 0.45, roughness: 0.2, side: DoubleSide, depthWrite: false }),
    shadowBlob: new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  }
  return M
}

// --- Geometry helpers --------------------------------------------------------------------------------
// Smooth 3D value noise from a few random sine waves (cheap, deterministic, no seams on a sphere).
function waves(seed, n = 5) {
  const r = mulberry32(seed)
  return Array.from({ length: n }, () => ({ x: r() * 2 - 1, y: r() * 2 - 1, z: r() * 2 - 1, f: 2 + r() * 4, p: r() * 6.28, a: 0.25 + r() * 0.75 }))
}
const sample = (w, x, y, z) => w.reduce((s, k) => s + Math.sin((x * k.x + y * k.y + z * k.z) * k.f + k.p) * k.a, 0) / w.length

// Lumpy dough ball, radius 1, slightly flattened bottom, floury vertex tint.
export function doughGeometry(detail = 3, seed = 1) {
  const g = new IcosahedronGeometry(1, detail)
  const w = waves(seed)
  const fine = waves(seed + 9, 6).map((k) => ({ ...k, f: k.f * 3, a: k.a * 0.35 }))
  const p = g.attributes.position
  const col = []
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i)
    let y = p.getY(i)
    let z = p.getZ(i)
    const n = sample(w, x, y, z)
    const s = 1 + n * 0.14 + sample(fine, x, y, z) * 0.05
    x *= s
    y *= s
    z *= s
    if (y < -0.55) y = -0.55 + (y + 0.55) * 0.35 // rests flat-ish
    p.setXYZ(i, x, y * 0.92, z)
    const t = 0.9 + n * 0.08 + (y > 0.4 ? 0.06 : 0)
    col.push(t, t, t * 0.97)
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  // the icosahedron is non-indexed: weld it so the normals are smooth, not faceted
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const welded = mergeVertices(g, 1e-4)
  g.dispose()
  welded.computeVertexNormals()
  return welded
}

export const PIZZA_R = 0.46
// Crust: a lathe with a puffy rim; top of the bed at y = 0.035.
export function crustGeometry(seed = 4) {
  const R = PIZZA_R
  const pts = [
    [0.001, 0], [R - 0.06, 0], [R - 0.01, 0.008], [R + 0.004, 0.03], [R - 0.004, 0.058], [R - 0.03, 0.07], [R - 0.06, 0.058], [R - 0.075, 0.04], [R - 0.09, 0.035], [0.001, 0.035],
  ].map(([x, y]) => new Vector2(x, y))
  const g = new LatheGeometry(pts, 56)
  const w = waves(seed, 4)
  const p = g.attributes.position
  const col = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const y = p.getY(i)
    const r = Math.hypot(x, z)
    const a = Math.atan2(z, x)
    const wob = sample(w, Math.cos(a), Math.sin(a), 0) * 0.018
    if (r > R - 0.1) {
      const k = (r + wob) / Math.max(r, 1e-4)
      p.setX(i, x * k)
      p.setZ(i, z * k)
      p.setY(i, y * (1 + wob * 4))
    }
    const t = r > R - 0.08 && y > 0.045 ? 0.86 + wob * 4 : 1
    col.push(t, t * 0.97, t * 0.94)
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

// A flat disc lying on XZ with optional bumps (cheese).
export function discGeometry(radius, bumps = 0, seed = 5, segs = 48) {
  const g = new CircleGeometry(radius, segs, 0, Math.PI * 2)
  g.rotateX(-Math.PI / 2)
  if (bumps) {
    // subdivide radially for bumps: rebuild as a polar grid
    const rings = 8
    const pos = []
    const uv = []
    const idx = []
    const w = waves(seed, 6).map((k) => ({ ...k, f: k.f * 2.5 }))
    for (let r = 0; r <= rings; r++) {
      for (let s = 0; s <= segs; s++) {
        const rr = (r / rings) * radius * (1 + (r === rings ? 0 : 0))
        const a = (s / segs) * Math.PI * 2
        const x = Math.cos(a) * rr
        const z = Math.sin(a) * rr
        const edge = 1 - Math.pow(r / rings, 4)
        const h = (sample(w, x * 6, 0, z * 6) * 0.5 + 0.5) * bumps * edge
        pos.push(x, h, z)
        uv.push(0.5 + x / (2 * radius), 0.5 + z / (2 * radius))
      }
    }
    for (let r = 0; r < rings; r++)
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s
        const b = a + segs + 1
        idx.push(a, b, a + 1, b, b + 1, a + 1)
      }
    const out = new CircleGeometry(1, 3)
    out.setIndex(idx)
    out.setAttribute('position', new Float32BufferAttribute(pos, 3))
    out.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    out.deleteAttribute('normal')
    out.computeVertexNormals()
    g.dispose()
    return out
  }
  return g
}

// --- Small props ---------------------------------------------------------------------------------------
export function rollingPin() {
  const m = materials()
  const pts = [[0, -0.46], [0.022, -0.46], [0.026, -0.44], [0.024, -0.33], [0.035, -0.31], [0.058, -0.3], [0.062, -0.27], [0.062, 0.27], [0.058, 0.3], [0.035, 0.31], [0.024, 0.33], [0.026, 0.44], [0.022, 0.46], [0, 0.46]].map(([x, y]) => new Vector2(x, y))
  const g = new LatheGeometry(pts, 20)
  g.rotateZ(Math.PI / 2) // long axis along X
  const mesh = new Mesh(g, m.rollingPin)
  mesh.castShadow = true
  return mesh
}

export function sauceBottle() {
  const m = materials()
  const grp = new Group()
  const body = [[0, 0], [0.065, 0], [0.074, 0.02], [0.076, 0.17], [0.07, 0.2], [0.04, 0.225], [0.03, 0.235], [0, 0.235]].map(([x, y]) => new Vector2(x, y))
  const b = new Mesh(new LatheGeometry(body, 22), m.bottle)
  const cap = new Mesh(new CylinderGeometry(0.032, 0.034, 0.03, 16), m.bottleCap)
  cap.position.y = 0.25
  const nozzle = new Mesh(new CylinderGeometry(0.005, 0.02, 0.07, 12), m.bottleCap)
  nozzle.position.y = 0.3
  const label = new Mesh(new CylinderGeometry(0.0775, 0.0775, 0.07, 22, 1, true), m.bowl)
  label.position.y = 0.095
  for (const o of [b, cap, nozzle, label]) {
    o.castShadow = true
    grp.add(o)
  }
  return grp
}

export function cheeseWedge() {
  const m = materials()
  const g = new CylinderGeometry(0.18, 0.18, 0.14, 18, 1, false, 0, Math.PI / 2.4)
  const mesh = new Mesh(g, m.cheeseBlock)
  mesh.castShadow = true
  return mesh
}

// Bowl of shredded cheese (static).
export function cheeseBowl() {
  const m = materials()
  const grp = new Group()
  const prof = [[0, 0], [0.13, 0], [0.2, 0.06], [0.24, 0.13], [0.232, 0.135], [0.19, 0.068], [0.125, 0.012], [0, 0.012]].map(([x, y]) => new Vector2(x, y))
  grp.add(new Mesh(new LatheGeometry(prof, 28), m.bowl))
  const heap = new Mesh(new SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.cheese)
  heap.scale.set(1, 0.45, 1)
  heap.position.y = 0.04
  grp.add(heap)
  const shred = new BoxGeometry(0.008, 0.008, 0.05)
  const inst = new InstancedMesh(shred, materials().cheese, 70)
  const r = mulberry32(8)
  const o = new Object3D()
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r()) * 0.18
    o.position.set(Math.cos(a) * d, 0.04 + Math.sqrt(Math.max(0, 1 - (d / 0.2) ** 2)) * 0.09 + 0.003, Math.sin(a) * d)
    o.rotation.set(r() * 0.6, r() * 6.28, r() * 0.6)
    o.updateMatrix()
    inst.setMatrixAt(i, o.matrix)
  }
  grp.add(inst)
  grp.traverse((x) => x.isMesh && (x.castShadow = true))
  return grp
}

// --- Brick pizza oven: dome with a real arched opening, stone base, chimney, glowing interior ----------
export function brickOven() {
  const m = materials()
  const grp = new Group()
  const baseH = 1.0
  const R = 1.35
  const base = new Mesh(boxGeo(3.1, baseH, 3.1, 1), m.ovenBase)
  base.position.y = baseH / 2
  base.castShadow = base.receiveShadow = true
  grp.add(base)
  const slab = new Mesh(boxGeo(3.3, 0.12, 3.3, 1), m.counterTop)
  slab.position.y = baseH + 0.06
  slab.receiveShadow = true
  grp.add(slab)
  // dome with the front arch cut out (triangles whose centre is inside the arch are dropped)
  const sphere = new SphereGeometry(R, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed()
  const p = sphere.attributes.position
  const uv = sphere.attributes.uv
  const keepP = []
  const keepU = []
  // Hole: a rectangle up to yr capped by a half circle; slightly larger than the frame's opening
  // so the jagged cut edge is always hidden behind the frame.
  const archW = 0.62
  const yr = 0.34
  const inArch = (x, y, z) => z > 0.3 && Math.abs(x) < archW && (y < yr || x * x + (y - yr) ** 2 < archW * archW)
  for (let t = 0; t < p.count; t += 3) {
    let cx = 0
    let cy = 0
    let cz = 0
    for (let k = 0; k < 3; k++) {
      cx += p.getX(t + k) / 3
      cy += p.getY(t + k) / 3
      cz += p.getZ(t + k) / 3
    }
    if (inArch(cx, cy, cz)) continue
    for (let k = 0; k < 3; k++) {
      keepP.push(p.getX(t + k), p.getY(t + k), p.getZ(t + k))
      keepU.push(uv.getX(t + k), uv.getY(t + k))
    }
  }
  const domeGeo = new SphereGeometry(1, 3, 2)
  domeGeo.setIndex(null)
  domeGeo.setAttribute('position', new Float32BufferAttribute(keepP, 3))
  domeGeo.setAttribute('uv', new Float32BufferAttribute(keepU, 2))
  domeGeo.deleteAttribute('normal')
  domeGeo.computeVertexNormals()
  const dome = new Mesh(domeGeo, m.ovenBrick)
  dome.position.y = baseH + 0.12
  dome.castShadow = true
  grp.add(dome)
  // soot-black inner shell so the interior reads dark, lit by the fire light
  const inner = new Mesh(new SphereGeometry(R - 0.12, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: '#2a1408', roughness: 1, side: 1 }))
  inner.position.y = baseH + 0.12
  grp.add(inner)
  // arch frame (extruded ring) hiding the cut edge
  const outer = new Shape()
  const aw = 0.86
  const ah = 1.05
  outer.moveTo(-aw, 0)
  outer.lineTo(-aw, ah - aw * 0.6)
  outer.quadraticCurveTo(-aw, ah + 0.18, 0, ah + 0.18)
  outer.quadraticCurveTo(aw, ah + 0.18, aw, ah - aw * 0.6)
  outer.lineTo(aw, 0)
  outer.lineTo(-aw, 0)
  const hole = new Shape()
  const iw = 0.52
  const ih = 0.72
  hole.moveTo(-iw, 0.001)
  hole.lineTo(iw, 0.001)
  hole.lineTo(iw, ih - iw * 0.6)
  hole.quadraticCurveTo(iw, ih + 0.1, 0, ih + 0.1)
  hole.quadraticCurveTo(-iw, ih + 0.1, -iw, ih - iw * 0.6)
  hole.lineTo(-iw, 0.001)
  outer.holes.push(hole)
  const archGeo = new ExtrudeGeometry(outer, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 14 })
  const arch = new Mesh(archGeo, m.ovenBrick)
  arch.position.set(0, baseH + 0.12, R - 0.62)
  arch.castShadow = true
  grp.add(arch)
  // oven floor inside (soot) and ember bed at the back
  const floor = new Mesh(new CircleGeometry(R - 0.14, 32), m.soot)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = baseH + 0.125
  grp.add(floor)
  const embers = new Mesh(new SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.ember)
  embers.scale.set(1.3, 0.35, 0.7)
  embers.position.set(0, baseH + 0.12, -0.75)
  grp.add(embers)
  // logs
  const logGeo = new CylinderGeometry(0.08, 0.09, 0.9, 10)
  for (const [x, a] of [[-0.25, 0.4], [0.2, -0.3], [0, 0.05]]) {
    const log = new Mesh(logGeo, m.woodDark)
    log.rotation.set(0, a, Math.PI / 2)
    log.position.set(x, baseH + 0.22, -0.72)
    grp.add(log)
  }
  // chimney
  // flue: from the dome up into the ceiling
  const chim = new Mesh(new CylinderGeometry(0.2, 0.26, 2.4, 16), m.steelDark)
  chim.position.set(0, baseH + R + 1.1, -0.25)
  chim.castShadow = true
  grp.add(chim)
  const collar = new Mesh(new CylinderGeometry(0.3, 0.3, 0.12, 16), m.steel)
  collar.position.set(0, baseH + R + 0.05, -0.25)
  grp.add(collar)
  // wood stack beside the oven
  for (let i = 0; i < 7; i++) {
    const log = new Mesh(logGeo, m.woodDark)
    log.rotation.x = Math.PI / 2
    log.scale.set(1, 0.7, 1)
    const row = i < 4 ? 0 : 1
    log.position.set(1.95 + ((i % 4) - 1.5 + row * 0.5) * 0.19 * (row ? 1 : 1), 0.09 + row * 0.16, 0.6)
    if (row && i - 4 > 2) continue
    log.castShadow = true
    grp.add(log)
  }
  return { group: grp, embers, mouthY: baseH + 0.13, mouthZ: R - 0.1 }
}

// --- Wall clock with live hands -------------------------------------------------------------------------
export function wallClock() {
  const m = materials()
  const grp = new Group()
  const face = new Mesh(new CylinderGeometry(0.42, 0.42, 0.06, 40), [m.clockRim, m.clockFace, m.clockRim])
  face.rotation.x = Math.PI / 2
  grp.add(face)
  const rim = new Mesh(new TorusGeometry(0.44, 0.06, 10, 40), m.clockRim)
  rim.position.z = 0.01
  grp.add(rim)
  const handGeo = (len, w) => {
    const g = new BoxGeometry(w, len, 0.012)
    g.translate(0, len / 2 - 0.04, 0)
    return g
  }
  const hour = new Mesh(handGeo(0.22, 0.035), m.black)
  hour.position.z = 0.045
  const minute = new Mesh(handGeo(0.32, 0.024), m.black)
  minute.position.z = 0.06
  const pin = new Mesh(new CylinderGeometry(0.025, 0.025, 0.03, 12), m.black)
  pin.rotation.x = Math.PI / 2
  pin.position.z = 0.07
  grp.add(hour, minute, pin)
  return {
    group: grp,
    set(minutes) {
      minute.rotation.z = -((minutes % 60) / 60) * Math.PI * 2
      hour.rotation.z = -((minutes / 60) % 12 / 12) * Math.PI * 2
    },
  }
}

// --- Furniture ------------------------------------------------------------------------------------------
// Steel-framed wooden prep table (top surface at `top`).
export function prepTable(len, depth, top) {
  const m = materials()
  const grp = new Group()
  const t = new Mesh(boxGeo(len, 0.12, depth, 3.2), m.wood)
  t.position.y = top - 0.06
  grp.add(t)
  const apron = new Mesh(new BoxGeometry(len - 0.12, 0.12, depth - 0.12), m.steel)
  apron.position.y = top - 0.18
  grp.add(apron)
  const shelf = new Mesh(new BoxGeometry(len - 0.2, 0.04, depth - 0.2), m.steel)
  shelf.position.y = 0.22
  grp.add(shelf)
  const legGeo = new BoxGeometry(0.08, top - 0.12, 0.08)
  const nx = Math.max(2, Math.round(len / 3) + 1)
  for (let i = 0; i < nx; i++)
    for (const s of [-1, 1]) {
      const leg = new Mesh(legGeo, m.steel)
      leg.position.set(-len / 2 + 0.1 + (i / (nx - 1)) * (len - 0.2), (top - 0.12) / 2, s * (depth / 2 - 0.1))
      grp.add(leg)
    }
  // a few stacked bowls / trays on the lower shelf for detail
  const tray = new BoxGeometry(0.6, 0.05, 0.45)
  for (let i = 0; i < Math.floor(len / 2.5); i++) {
    const tr = new Mesh(tray, m.steelDark)
    tr.position.set(-len / 2 + 1 + i * 2.4, 0.265, 0)
    grp.add(tr)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

// Row of base cabinets with doors, handles and a wooden counter top.
export function cabinetRow(len, depth = 0.85, top = 1.02) {
  const m = materials()
  const grp = new Group()
  const body = new Mesh(new BoxGeometry(len, top - 0.12, depth), m.cabinet)
  body.position.y = (top - 0.12) / 2 + 0.06
  grp.add(body)
  const kick = new Mesh(new BoxGeometry(len - 0.04, 0.1, depth - 0.1), m.black)
  kick.position.set(0, 0.05, -0.03)
  grp.add(kick)
  const ct = new Mesh(boxGeo(len + 0.06, 0.08, depth + 0.08, 1.2), m.wood)
  ct.position.y = top - 0.04
  grp.add(ct)
  const n = Math.max(1, Math.round(len / 0.8))
  const w = len / n
  const door = new BoxGeometry(w - 0.06, top - 0.3, 0.02)
  const hnd = new BoxGeometry(0.035, 0.22, 0.035)
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + w * (i + 0.5)
    const d = new Mesh(door, m.cabinet)
    d.position.set(x, (top - 0.12) / 2 + 0.06, depth / 2 + 0.011)
    grp.add(d)
    const h = new Mesh(hnd, m.handle)
    h.position.set(x + (i % 2 ? -1 : 1) * (w / 2 - 0.12), top - 0.36, depth / 2 + 0.04)
    grp.add(h)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

export function fridge() {
  const m = materials()
  const grp = new Group()
  const b = new Mesh(new BoxGeometry(1.5, 2.3, 0.85), m.steel)
  b.position.y = 1.15
  grp.add(b)
  for (const s of [-1, 1]) {
    const d = new Mesh(new BoxGeometry(0.72, 2.2, 0.03), m.steel)
    d.position.set(s * 0.37, 1.15, 0.44)
    grp.add(d)
    const h = new Mesh(new BoxGeometry(0.04, 0.6, 0.05), m.steelDark)
    h.position.set(s * 0.06, 1.3, 0.48)
    grp.add(h)
  }
  const strip = new Mesh(new BoxGeometry(1.52, 0.08, 0.87), m.black) // wider than the body: its ends don't share the body's sides
  strip.position.y = 0.04
  grp.add(strip)
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

export function lockers(n = 2) {
  const m = materials()
  const grp = new Group()
  for (let i = 0; i < n; i++) {
    const b = new Mesh(new BoxGeometry(0.62, 2.1, 0.55), [m.lockerSide, m.lockerSide, m.lockerSide, m.lockerSide, m.locker, m.lockerSide])
    b.position.set((i - (n - 1) / 2) * 0.64, 1.05, 0)
    grp.add(b)
    const h = new Mesh(new BoxGeometry(0.03, 0.14, 0.04), m.steel)
    h.position.set(b.position.x + 0.22, 1.05, 0.29)
    grp.add(h)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

// Wall shelf unit with boxes, cans and jars.
export function shelfUnit(w = 1.8) {
  const m = materials()
  const grp = new Group()
  const r = mulberry32(19)
  for (const s of [-1, 1]) {
    const post = new Mesh(new BoxGeometry(0.06, 2.2, 0.06), m.steelDark)
    post.position.set((s * w) / 2, 1.1, 0.22)
    grp.add(post)
    const post2 = post.clone()
    post2.position.z = -0.22
    grp.add(post2)
  }
  const boxG = new BoxGeometry(1, 1, 1)
  const canG = new CylinderGeometry(0.08, 0.08, 0.22, 14)
  for (let k = 0; k < 4; k++) {
    const y = 0.3 + k * 0.62
    const shelf = new Mesh(new BoxGeometry(w, 0.04, 0.5), m.yellowMachine)
    shelf.material = materials().wood
    shelf.position.y = y
    grp.add(shelf)
    if (k === 3) continue
    let x = -w / 2 + 0.15
    while (x < w / 2 - 0.25) {
      if (r() < 0.45) {
        const c = new Mesh(canG, r() < 0.5 ? m.can : m.green)
        c.position.set(x + 0.08, y + 0.13, (r() - 0.5) * 0.2)
        grp.add(c)
        x += 0.2
      } else {
        const bw = 0.25 + r() * 0.2
        const bh = 0.2 + r() * 0.25
        const b = new Mesh(boxG, r() < 0.3 ? m.counterRed : m.box)
        b.scale.set(bw, bh, 0.34)
        b.position.set(x + bw / 2, y + 0.02 + bh / 2, 0)
        grp.add(b)
        x += bw + 0.05
      }
    }
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

// Yellow dough mixer machine (decor / Golden Mixer).
export function mixerMachine() {
  const m = materials()
  const grp = new Group()
  const body = new Mesh(new BoxGeometry(1.5, 0.9, 1.1), m.yellowMachine)
  body.position.y = 0.55
  grp.add(body)
  const stripe = new Mesh(new BoxGeometry(1.52, 0.18, 1.12), m.hazard)
  stripe.position.y = 0.78
  grp.add(stripe)
  const hopper = new Mesh(new CylinderGeometry(0.75, 0.35, 0.7, 4, 1, true), m.steel)
  hopper.material = hopper.material.clone()
  hopper.material.side = DoubleSide
  hopper.rotation.y = Math.PI / 4
  hopper.position.y = 1.35
  grp.add(hopper)
  for (const [x, z] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) {
    const wheel = new Mesh(new CylinderGeometry(0.1, 0.1, 0.08, 14), m.black)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(x, 0.1, z)
    grp.add(wheel)
  }
  const spout = new Mesh(new BoxGeometry(0.4, 0.25, 0.2), m.steelDark)
  spout.position.set(0, 0.42, 0.62)
  grp.add(spout)
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

export function sink() {
  const m = materials()
  const grp = new Group()
  const body = new Mesh(new BoxGeometry(1.4, 0.86, 0.8), m.steel)
  body.position.y = 0.49
  grp.add(body)
  // rim around the basin: four slabs + a lowered bottom (no coplanar top faces)
  const t = 0.05
  const parts = [[1.4, 0.16, 0, -0.32], [1.4, 0.16, 0, 0.32], [0.2, 0.48, -0.6, 0], [0.2, 0.48, 0.6, 0]]
  for (const [w, d, x, z] of parts) {
    const s = new Mesh(new BoxGeometry(w, t, d), m.steel)
    s.position.set(x, 0.945, z)
    grp.add(s)
  }
  const basin = new Mesh(new BoxGeometry(1.0, 0.02, 0.48), m.steelDark)
  basin.position.set(0, 0.93, 0)
  grp.add(basin)
  const tap = new Mesh(new TorusGeometry(0.15, 0.02, 8, 16, Math.PI), m.steel)
  tap.position.set(0, 1.12, -0.3)
  grp.add(tap)
  const tapPost = new Mesh(new CylinderGeometry(0.02, 0.02, 0.18, 8), m.steel)
  tapPost.position.set(-0.15, 1.03, -0.3)
  grp.add(tapPost)
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

// Bistro table + 2 chairs (front of house).
export function bistroSet() {
  const m = materials()
  const grp = new Group()
  const top = new Mesh(new CylinderGeometry(0.55, 0.55, 0.05, 24), m.counterTop)
  top.position.y = 0.78
  grp.add(top)
  const post = new Mesh(new CylinderGeometry(0.04, 0.04, 0.75, 10), m.black)
  post.position.y = 0.38
  grp.add(post)
  const foot = new Mesh(new CylinderGeometry(0.3, 0.32, 0.03, 20), m.black)
  foot.position.y = 0.015
  grp.add(foot)
  for (const s of [-1, 1]) {
    const seat = new Mesh(new BoxGeometry(0.42, 0.06, 0.42), m.counterRed)
    seat.position.set(s * 0.85, 0.48, 0)
    grp.add(seat)
    const back = new Mesh(new BoxGeometry(0.06, 0.5, 0.42), m.counterRed)
    back.position.set(s * 1.04, 0.76, 0)
    grp.add(back)
    for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
      const leg = new Mesh(new BoxGeometry(0.035, 0.46, 0.035), m.black)
      leg.position.set(s * 0.85 + dx, 0.23, dz)
      grp.add(leg)
    }
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
  return grp
}

// Ceiling light: steel frame + glowing diffuser (diffuser below the frame, not coplanar).
export function ceilingLight(len = 2.4) {
  const m = materials()
  const grp = new Group()
  const frame = new Mesh(new BoxGeometry(len, 0.08, 0.5), m.steel)
  grp.add(frame)
  const panel = new Mesh(new BoxGeometry(len - 0.12, 0.02, 0.38), m.lightPanel)
  panel.position.y = -0.05
  grp.add(panel)
  return grp
}

// Yellow guide arrow (V chevron) that hovers over the current goal.
export function guideArrow() {
  const s = new Shape()
  s.moveTo(-0.5, 0.35)
  s.lineTo(-0.28, 0.35)
  s.lineTo(0, 0.02)
  s.lineTo(0.28, 0.35)
  s.lineTo(0.5, 0.35)
  s.lineTo(0, -0.3)
  s.lineTo(-0.5, 0.35)
  const g = new ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 })
  g.translate(0, 0, -0.06)
  const mat = new MeshStandardMaterial({ color: '#ffcb1f', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.35, fog: false })
  const mesh = new Mesh(g, mat)
  const outline = new Mesh(g, new MeshBasicMaterial({ color: '#4a2c00', side: 1, fog: false }))
  outline.scale.setScalar(1.08)
  const grp = new Group()
  grp.add(mesh, outline)
  return grp
}

// Pizza box (customers carry one away).
export function pizzaBox() {
  const m = materials()
  const mesh = new Mesh(new BoxGeometry(1.06, 0.12, 1.06), m.pizzaBox)
  mesh.castShadow = true
  return mesh
}

export const tmpMatrix = new Matrix4()
export const tmpColor = new Color()
