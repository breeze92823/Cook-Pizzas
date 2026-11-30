import { BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, Shape, SRGBColorSpace } from 'three'
import { mulberry32, paintFacade } from '../textures.js'
import { neon } from '../propkit.js'
import { materials } from './models.js'

// Front-of-house and street props: booths, plants, pictures, cars, lamps, trees, the roof slice,
// the oven peel and apartment blocks. All procedural.

function tex(canvas) {
  const t = new CanvasTexture(canvas)
  t.wrapS = t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}
const shade = (grp) => grp.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))

// Diner booth: two red cushioned benches with wooden frames around a white table (benches on ±X).
export function booth() {
  const m = materials()
  const grp = new Group()
  for (const s of [-1, 1]) {
    const base = new Mesh(new BoxGeometry(0.62, 0.42, 1.5), m.woodDark)
    base.position.set(s * 0.95, 0.21, 0)
    const seat = new Mesh(new BoxGeometry(0.58, 0.12, 1.42), m.counterRed)
    seat.position.set(s * 0.93, 0.48, 0)
    const backFrame = new Mesh(new BoxGeometry(0.16, 1.25, 1.5), m.woodDark)
    backFrame.position.set(s * 1.3, 0.625, 0)
    const back = new Mesh(new BoxGeometry(0.1, 0.62, 1.38), m.counterRed)
    back.position.set(s * 1.19, 0.86, 0)
    grp.add(base, seat, backFrame, back)
  }
  const top = new Mesh(new BoxGeometry(1.05, 0.06, 1.2), m.counterTop)
  top.position.y = 0.76
  const post = new Mesh(new CylinderGeometry(0.06, 0.06, 0.73, 10), m.black)
  post.position.y = 0.365
  const foot = new Mesh(new BoxGeometry(0.5, 0.03, 0.5), m.black)
  foot.position.y = 0.016
  grp.add(top, post, foot)
  const nap = new Mesh(new BoxGeometry(0.12, 0.1, 0.08), m.steel)
  nap.position.set(0.3, 0.84, -0.4)
  grp.add(nap)
  for (const z of [-0.25, -0.17]) {
    const sh = new Mesh(new CylinderGeometry(0.025, 0.025, 0.09, 8), m.bowl)
    sh.position.set(0.3, 0.835, z)
    grp.add(sh)
  }
  shade(grp)
  return grp
}

// Chunky potted plant (stacked low-poly leaf blobs).
const potMat = new MeshStandardMaterial({ color: '#c0563a', roughness: 0.8 })
const soilMat = new MeshStandardMaterial({ color: '#3b2a1c', roughness: 1 })
const leafMat = new MeshStandardMaterial({ color: '#3f9a3a', roughness: 0.8, flatShading: true })
export function plant(seed = 5) {
  const grp = new Group()
  const pot = new Mesh(new CylinderGeometry(0.26, 0.2, 0.42, 14), potMat)
  pot.position.y = 0.21
  const soil = new Mesh(new CylinderGeometry(0.235, 0.235, 0.02, 14), soilMat)
  soil.position.y = 0.405
  grp.add(pot, soil)
  const r = mulberry32(seed)
  for (let i = 0; i < 6; i++) {
    const b = new Mesh(new IcosahedronGeometry(0.22 + r() * 0.08, 0), leafMat)
    b.position.set((r() - 0.5) * 0.3, 0.6 + i * 0.12, (r() - 0.5) * 0.3)
    b.rotation.set(r() * 3, r() * 3, r() * 3)
    grp.add(b)
  }
  shade(grp)
  return grp
}

// Framed picture with a procedurally painted pizza artwork (kind 0 = whole pizza, 1 = slice).
function paintArt(kind) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 200
  const x = c.getContext('2d')
  const bg = x.createLinearGradient(0, 0, 0, 200)
  bg.addColorStop(0, kind ? '#f6e7c8' : '#cfe8f6')
  bg.addColorStop(1, kind ? '#e9c98e' : '#8fc4e6')
  x.fillStyle = bg
  x.fillRect(0, 0, 256, 200)
  const dot = (px, py, r, col) => {
    x.fillStyle = col
    x.beginPath()
    x.arc(px, py, r, 0, Math.PI * 2)
    x.fill()
  }
  if (kind === 0) {
    dot(128, 104, 74, '#d9913f')
    dot(128, 104, 62, '#ffcd4a')
    for (const [px, py] of [[100, 80], [150, 82], [128, 120], [96, 128], [160, 128], [128, 66]]) dot(px, py, 11, '#c0281a')
  } else {
    x.fillStyle = '#d9913f'
    x.beginPath()
    x.moveTo(60, 60)
    x.lineTo(200, 60)
    x.lineTo(130, 180)
    x.closePath()
    x.fill()
    x.fillStyle = '#ffcd4a'
    x.beginPath()
    x.moveTo(72, 74)
    x.lineTo(188, 74)
    x.lineTo(130, 168)
    x.closePath()
    x.fill()
    for (const [px, py] of [[105, 95], [150, 98], [130, 130]]) dot(px, py, 10, '#c0281a')
    x.strokeStyle = 'rgba(255,255,255,0.85)'
    x.lineWidth = 5
    for (const sx of [100, 130, 160]) {
      x.beginPath()
      x.moveTo(sx, 52)
      x.bezierCurveTo(sx - 10, 40, sx + 10, 30, sx, 16)
      x.stroke()
    }
  }
  return c
}
export function picture(kind = 0) {
  const m = materials()
  const grp = new Group()
  grp.add(new Mesh(new BoxGeometry(1.1, 0.9, 0.06), m.woodDark))
  const art = new Mesh(new BoxGeometry(0.94, 0.74, 0.02), new MeshStandardMaterial({ map: tex(paintArt(kind)), roughness: 0.6 }))
  art.position.z = 0.031
  grp.add(art)
  return grp
}

// Simple car (body, cabin, glass, wheels, lights). Faces +X; `wheels` are returned for spinning.
const tyreMat = new MeshStandardMaterial({ color: '#16181b', roughness: 0.8 })
const rimMat = new MeshStandardMaterial({ color: '#c9ced4', roughness: 0.3, metalness: 0.8 })
const carGlass = new MeshStandardMaterial({ color: '#1d2838', roughness: 0.1, metalness: 0.5 })
export function car(color) {
  const grp = new Group()
  const paint = new MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3 })
  const body = new Mesh(new BoxGeometry(3.9, 0.7, 1.8), paint)
  body.position.y = 0.68
  const cabin = new Mesh(new BoxGeometry(2.1, 0.6, 1.66), paint)
  cabin.position.set(-0.25, 1.33, 0)
  const win = new Mesh(new BoxGeometry(2.16, 0.42, 1.6), carGlass)
  win.position.set(-0.25, 1.35, 0)
  grp.add(body, cabin, win)
  const wheels = []
  for (const [x, z] of [[1.25, 0.86], [-1.25, 0.86], [1.25, -0.86], [-1.25, -0.86]]) {
    const w = new Group()
    const t = new Mesh(new CylinderGeometry(0.36, 0.36, 0.24, 16), tyreMat)
    t.rotation.x = Math.PI / 2
    const r = new Mesh(new BoxGeometry(0.5, 0.12, 0.26), rimMat)
    w.add(t, r)
    w.position.set(x, 0.36, z)
    grp.add(w)
    wheels.push(w)
  }
  const head = neon('#fff6d8', 2)
  const tail = neon('#ff2a2a', 2)
  for (const z of [-0.6, 0.6]) {
    const h = new Mesh(new BoxGeometry(0.04, 0.16, 0.36), head)
    h.position.set(1.97, 0.78, z)
    const t = new Mesh(new BoxGeometry(0.04, 0.14, 0.3), tail)
    t.position.set(-1.97, 0.78, z)
    grp.add(h, t)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = true))
  return { group: grp, wheels }
}

export function streetLamp() {
  const m = materials()
  const grp = new Group()
  const pole = new Mesh(new CylinderGeometry(0.08, 0.11, 5.2, 10), m.black)
  pole.position.y = 2.6
  const arm = new Mesh(new BoxGeometry(1.3, 0.08, 0.1), m.black)
  arm.position.set(0.6, 5.15, 0)
  const head = new Mesh(new BoxGeometry(0.6, 0.14, 0.3), m.black)
  head.position.set(1.15, 5.08, 0)
  const bulb = new Mesh(new BoxGeometry(0.5, 0.04, 0.22), neon('#fff3d0', 2))
  bulb.position.set(1.15, 5.0, 0)
  grp.add(pole, arm, head, bulb)
  grp.traverse((o) => o.isMesh && (o.castShadow = true))
  return grp
}

const trunkMat = new MeshStandardMaterial({ color: '#6b4a2c', roughness: 1 })
const pineMat = new MeshStandardMaterial({ color: '#2f7a3a', roughness: 0.9, flatShading: true })
export function pineTree(h = 5) {
  const grp = new Group()
  const trunk = new Mesh(new CylinderGeometry(0.16, 0.22, h * 0.3, 8), trunkMat)
  trunk.position.y = h * 0.15
  grp.add(trunk)
  for (let i = 0; i < 3; i++) {
    const c = new Mesh(new CylinderGeometry(0, h * (0.32 - i * 0.07), h * 0.42, 8), pineMat)
    c.position.y = h * (0.42 + i * 0.2)
    grp.add(c)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = true))
  return grp
}

// Giant pizza-slice sign for the roof: cheese wedge, crust log, pepperoni.
export function giantSlice() {
  const grp = new Group()
  const s = new Shape()
  s.moveTo(-2.4, 0)
  s.lineTo(2.4, 0)
  s.lineTo(0, -4.6)
  s.lineTo(-2.4, 0)
  const cheese = new Mesh(new ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }), new MeshStandardMaterial({ color: '#ffd23a', roughness: 0.5 }))
  const crust = new Mesh(new CylinderGeometry(0.42, 0.42, 5.1, 16), new MeshStandardMaterial({ color: '#d9913f', roughness: 0.7 }))
  crust.rotation.z = Math.PI / 2
  crust.position.set(0, 0.1, 0.18)
  grp.add(cheese, crust)
  const pep = new MeshStandardMaterial({ color: '#c62b1f', roughness: 0.45 })
  for (const [x, y] of [[-1, -0.9], [0.9, -1.0], [0, -2.1], [-0.3, -3.2], [0.4, -0.45]]) {
    const p = new Mesh(new CylinderGeometry(0.36, 0.36, 0.12, 20), pep)
    p.rotation.x = Math.PI / 2
    p.position.set(x, y, 0.47)
    grp.add(p)
  }
  grp.traverse((o) => o.isMesh && (o.castShadow = true))
  return grp
}

// Pizza peel (wooden paddle) for the oven. Blade centred at the origin, handle toward +Z.
export function peel() {
  const m = materials()
  const grp = new Group()
  const blade = new Mesh(new CylinderGeometry(0.42, 0.42, 0.025, 28), m.rollingPin)
  const neck = new Mesh(new BoxGeometry(0.3, 0.025, 0.25), m.rollingPin)
  neck.position.z = 0.5
  const handle = new Mesh(new CylinderGeometry(0.03, 0.035, 1.3, 10), m.woodDark)
  handle.rotation.x = Math.PI / 2
  handle.position.z = 1.25
  grp.add(blade, neck, handle)
  grp.traverse((o) => o.isMesh && (o.castShadow = true))
  return grp
}

// Apartment block across the street (windows, some lit, coloured floor bands).
const roofMat = new MeshStandardMaterial({ color: '#8a8f96', roughness: 0.9 })
const bandMat = new MeshStandardMaterial({ color: '#e6c24a', roughness: 0.6 })
export function apartment(w, h, d, color, seed) {
  const f = paintFacade('#2b4f7e', 256, Math.max(2, Math.round(w / 3)), Math.max(2, Math.round(h / 3)), seed)
  const map = tex(f.color)
  const mat = new MeshStandardMaterial({ map, emissiveMap: tex(f.lit), emissive: '#ffe8a0', emissiveIntensity: 0.3, color, roughness: 0.85 })
  const grp = new Group()
  const b = new Mesh(new BoxGeometry(w, h, d), mat)
  b.position.y = h / 2
  b.castShadow = b.receiveShadow = true
  grp.add(b)
  const roof = new Mesh(new BoxGeometry(w + 0.3, 0.3, d + 0.3), roofMat)
  roof.position.y = h + 0.15
  grp.add(roof)
  for (let y = 3; y < h - 1; y += 3) {
    const s = new Mesh(new BoxGeometry(w + 0.08, 0.12, d + 0.08), bandMat)
    s.position.y = y
    grp.add(s)
  }
  return grp
}
