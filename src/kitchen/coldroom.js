import { BoxGeometry, CanvasTexture, ConeGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, SRGBColorSpace } from 'three'
import { KITCHEN } from '../config.js'
import { removeCollider } from '../physics.js'
import { mulberry32 } from '../textures.js'
import { ceilingLight, doughGeometry, materials, shelfUnit } from './models.js'
import { makeHuman, pose, setMood } from './human.js'

// The walk-in cold room behind the kitchen's back wall (KITCHEN.coldRoom): frosted blue panels,
// icicles, steel shelves of boxes, a -18°C display, and The Boss, trapped inside because the
// doorway is packed solid with dough (instanced balls + a collider, from both sides). Only the
// intro cutscene (src/cutscene.js) looks inside.
//
// Z-fighting: the frost skins stand 3 cm proud of the brick cores and stop 4 cm short of every
// corner; the floor's top is y 0 like the kitchen's but they never overlap (the kitchen floor
// ends at z -14, this one starts there).

function paintFrost(w = 512, h = 384, panels = 7, seed = 5) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#dcecff')
  g.addColorStop(0.5, '#a9c8ef')
  g.addColorStop(1, '#8fb3e3')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  const pw = w / panels
  for (let i = 1; i < panels; i++) {
    x.fillStyle = 'rgba(40,70,120,0.55)'
    x.fillRect(i * pw - 2, 0, 3, h)
    x.fillStyle = 'rgba(255,255,255,0.45)'
    x.fillRect(i * pw + 1, 0, 2, h)
  }
  // frost: dense white speckle at the top and bottom, sparse in the middle
  const r = mulberry32(seed)
  for (let i = 0; i < 2600; i++) {
    const py = r() < 0.5 ? Math.pow(r(), 2.2) * h * 0.45 : h - Math.pow(r(), 2.2) * h * 0.35
    x.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`
    x.beginPath()
    x.arc(r() * w, py, 0.6 + r() * 2.4, 0, Math.PI * 2)
    x.fill()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function paintDiamondPlate(size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  x.fillStyle = '#b8cbe2'
  x.fillRect(0, 0, size, size)
  x.strokeStyle = 'rgba(255,255,255,0.7)'
  x.lineWidth = 3
  const s = size / 8
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const cx = i * s + s / 2
      const cy = j * s + s / 2
      x.save()
      x.translate(cx, cy)
      x.rotate((i + j) % 2 ? Math.PI / 4 : -Math.PI / 4)
      x.beginPath()
      x.moveTo(-s * 0.3, 0)
      x.lineTo(s * 0.3, 0)
      x.stroke()
      x.restore()
    }
  const r = mulberry32(8)
  for (let i = 0; i < 500; i++) {
    x.fillStyle = `rgba(255,255,255,${r() * 0.35})`
    x.fillRect(r() * size, r() * size, 2, 2)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function paintDisplay(text) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const x = c.getContext('2d')
  x.fillStyle = '#0c0f16'
  x.fillRect(0, 0, 256, 128)
  x.font = '700 64px Fredoka, "Arial Black", sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillStyle = '#ff3b3b'
  x.shadowColor = '#ff2020'
  x.shadowBlur = 12
  x.fillText(text, 128, 68)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

export const BOSS_LOOK = {
  skin: '#f2c79a',
  hairColor: '#2a1a12',
  hair: 'short',
  iris: '#3b2a1a',
  top: '#f7f7f5',
  inner: '#f7f7f5',
  pants: '#2b2b30',
  shoes: '#1a1a1a',
  style: 'chef',
  hat: 'chef',
  hatColor: '#ffffff',
  glasses: null,
  beard: true,
  logo: false,
  scale: 1.06,
}

// Builds the room into `root` (static pieces into `stat`, baked by room.js). `solid` makes a fixed
// collider in kitchen-local coordinates; T = wall thickness.
export function buildColdRoom(root, stat, solid, T) {
  const C = KITCHEN.coldRoom
  const m = materials()
  const { x0, x1, z0, h } = C
  const zw = -14 // the kitchen's back wall (centreline)
  const [d0, d1] = C.door
  const dc = (d0 + d1) / 2
  const add = (parent, geo, mat, x, y, z) => {
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const frost = new MeshStandardMaterial({ map: paintFrost(), roughness: 0.35, metalness: 0.05 })
  const frostDark = new MeshStandardMaterial({ color: '#8fb0dc', roughness: 0.4 })
  const plate = new MeshStandardMaterial({ map: paintDiamondPlate(), roughness: 0.4, metalness: 0.35 })
  const navy = new MeshStandardMaterial({ color: '#1d2a45', roughness: 0.55, metalness: 0.3 })
  const snow = new MeshStandardMaterial({ color: '#f4faff', roughness: 0.8 })
  const ice = new MeshStandardMaterial({ color: '#e4f5ff', emissive: '#7fb6e6', emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 })

  const ix0 = x0 + T / 2 // interior faces
  const ix1 = x1 - T / 2
  const iz0 = z0 + T / 2
  const iz1 = zw - T / 2
  const wallH = h + 0.3

  // --- shell: brick cores (outside), colliders ---
  const sideLen = zw - T / 2 - (z0 - T / 2)
  const sideZ = (z0 - T / 2 + zw - T / 2) / 2
  for (const x of [x0, x1]) {
    add(stat, new BoxGeometry(T, wallH, sideLen), m.brick, x, wallH / 2, sideZ)
    solid(T / 2, wallH / 2, sideLen / 2, x, wallH / 2, sideZ)
  }
  const backLen = x1 - x0 + T
  add(stat, new BoxGeometry(backLen, wallH, T), m.brick, (x0 + x1) / 2, wallH / 2, z0)
  solid(backLen / 2, wallH / 2, T / 2, (x0 + x1) / 2, wallH / 2, z0)
  // roof slab (inside the walls' tops) + frosted ceiling underside
  add(stat, new BoxGeometry(ix1 - ix0, 0.3, iz1 - iz0), m.concreteFloor, (ix0 + ix1) / 2, h + 0.15, (iz0 + iz1) / 2)
  // floor (runs into the doorway up to the kitchen floor at z -14) + its collider
  add(stat, new BoxGeometry(ix1 - ix0, 0.3, zw - iz0), plate, (ix0 + ix1) / 2, -0.15, (iz0 + zw) / 2)
  solid((x1 - x0) / 2 + T, 0.5, (zw - z0) / 2 + T, (x0 + x1) / 2, -0.5, (z0 + zw) / 2)

  // --- frost skins on the inside faces ---
  const S = 0.03
  const E = 0.04
  add(stat, new BoxGeometry(S, h, iz1 - iz0 - 2 * E), frost, ix0 + S / 2, h / 2, (iz0 + iz1) / 2).rotation.y = 0
  add(stat, new BoxGeometry(S, h, iz1 - iz0 - 2 * E), frost, ix1 - S / 2, h / 2, (iz0 + iz1) / 2)
  add(stat, new BoxGeometry(ix1 - ix0 - 2 * E, h, S), frost, (ix0 + ix1) / 2, h / 2, iz0 + S / 2)
  // the kitchen wall's back face, around the doorway
  const kz = zw - T / 2 - 0.02 - S / 2 // in front of its brick skin
  add(stat, new BoxGeometry(d0 - ix0 - E, h, S), frost, (ix0 + E + d0) / 2, h / 2, kz)
  add(stat, new BoxGeometry(ix1 - E - d1, h, S), frost, (d1 + ix1 - E) / 2, h / 2, kz)
  add(stat, new BoxGeometry(d1 - d0, h - C.doorH, S), frost, dc, (h + C.doorH) / 2, kz)
  // ceiling underside (frosty, 2 cm below the slab)
  add(stat, new BoxGeometry(ix1 - ix0 - 2 * E, 0.02, iz1 - iz0 - 2 * E), frostDark, (ix0 + ix1) / 2, h - 0.01, (iz0 + iz1) / 2)
  // heavy navy door frame on the cold side
  const fz = zw - T / 2 - 0.16
  add(stat, new BoxGeometry(0.24, C.doorH + 0.24, 0.12), navy, d0 - 0.26, (C.doorH + 0.24) / 2, fz)
  add(stat, new BoxGeometry(0.24, C.doorH + 0.24, 0.12), navy, d1 + 0.26, (C.doorH + 0.24) / 2, fz)
  add(stat, new BoxGeometry(d1 - d0 + 0.76, 0.24, 0.12), navy, dc, C.doorH + 0.26, fz)

  // snow banks along the floor edges and ice crust along the wall tops
  for (const [w, d, x, z] of [
    [0.22, iz1 - iz0 - 0.1, ix0 + 0.15, (iz0 + iz1) / 2],
    [0.22, iz1 - iz0 - 0.1, ix1 - 0.15, (iz0 + iz1) / 2],
    [ix1 - ix0 - 0.6, 0.22, (ix0 + ix1) / 2, iz0 + 0.15],
  ]) {
    add(stat, new BoxGeometry(w, 0.07, d), snow, x, 0.035, z)
    add(stat, new BoxGeometry(w + 0.02, 0.16, d + 0.02), snow, x, h - 0.1, z)
  }

  // icicles hanging from the ceiling edges (one instanced mesh)
  const r = mulberry32(77)
  const spots = []
  for (let x = ix0 + 0.2; x < ix1 - 0.1; x += 0.18 + r() * 0.12) spots.push([x, iz0 + 0.12], [x, iz1 - 0.3])
  for (let z = iz0 + 0.3; z < iz1 - 0.2; z += 0.18 + r() * 0.12) spots.push([ix0 + 0.12, z], [ix1 - 0.12, z])
  const icicles = new InstancedMesh(new ConeGeometry(1, 1, 6), ice, spots.length)
  const o = new Object3D()
  spots.forEach(([x, z], i) => {
    const len = 0.12 + r() * r() * 0.45
    o.position.set(x, h - 0.18 - len / 2, z)
    o.rotation.set(Math.PI, r() * 6, (r() - 0.5) * 0.15)
    o.scale.set(0.035 + r() * 0.03, len, 0.035 + r() * 0.03)
    o.updateMatrix()
    icicles.setMatrixAt(i, o.matrix)
  })
  icicles.computeBoundingSphere()
  root.add(icicles)

  // ceiling light + cold light
  const lamp = ceilingLight(2.0)
  lamp.position.set((ix0 + ix1) / 2, h - 0.06, -17.2)
  stat.add(lamp)
  const light = new PointLight('#cfe6ff', 10, 10, 1.6)
  light.position.set((ix0 + ix1) / 2, h - 0.5, -16.8)
  root.add(light)

  // shelves of boxes on both side walls, crates on the floor
  for (const [x, z, yaw] of [[ix0 + 0.04 + 0.27, -17.6, Math.PI / 2], [ix1 - 0.04 - 0.27, -17.9, -Math.PI / 2], [ix0 + 0.04 + 0.27, -15.4, Math.PI / 2]]) {
    const sh = shelfUnit(1.7)
    sh.rotation.y = yaw
    sh.position.set(x, 0, z)
    stat.add(sh)
    solid(0.27, 1.1, 0.9, x, 1.1, z)
  }
  for (const [x, y, z, w, hh, d, yaw] of [
    [11.2, 0.25, -15.3, 0.7, 0.5, 0.55, 0.1],
    [11.25, 0.72, -15.32, 0.55, 0.44, 0.45, -0.15],
    [8.0, 0.22, -19.0, 0.6, 0.44, 0.5, 0.3],
  ]) {
    add(stat, new BoxGeometry(w, hh, d), m.box, x, y, z).rotation.y = yaw
  }
  solid(0.4, 0.5, 0.35, 11.2, 0.5, -15.3)

  // -18°C display + red alarm box beside the door (cold side, facing into the room)
  const dispZ = fz - 0.02
  add(stat, new BoxGeometry(0.62, 0.36, 0.06), m.black, d0 - 1.0, 2.05, dispZ)
  const dispTex = paintDisplay(C.temp)
  const disp = add(root, new PlaneGeometry(0.56, 0.28), new MeshStandardMaterial({ map: dispTex, emissive: '#ffffff', emissiveMap: dispTex, emissiveIntensity: 0.8, roughness: 0.4 }), d0 - 1.0, 2.05, dispZ - 0.031)
  disp.rotation.y = Math.PI
  add(stat, new BoxGeometry(0.34, 0.46, 0.12), m.counterRed, d0 - 1.0, 1.15, fz - 0.02)
  add(stat, new BoxGeometry(0.16, 0.1, 0.02), m.steel, d0 - 1.0, 1.2, fz - 0.09)

  // --- the dough plug: balls packed through the doorway, heaped on both sides ---
  const balls = []
  for (let y = 0.28; y < C.doorH + 0.15; y += 0.42)
    for (let x = d0 - 0.05; x <= d1 + 0.05; x += 0.42)
      for (const z of [-14.42, -14.05, -13.68]) balls.push([x + (r() - 0.5) * 0.18, y + (r() - 0.5) * 0.12, z + (r() - 0.5) * 0.14, 0.27 + r() * 0.1])
  // heaps spilling out at the foot of the doorway
  for (const side of [-1, 1])
    for (let i = 0; i < 22; i++) {
      const x = dc + (r() - 0.5) * (d1 - d0 + 1.0)
      const out = r() * 0.9
      const yTop = Math.max(0.26, (1 - out / 0.9) * 1.3 * r() + 0.22)
      balls.push([x, yTop, -14 + side * (0.62 + out), 0.26 + r() * 0.1])
    }
  const geo = doughGeometry(2, 23)
  const golden = balls.map(() => r() < 0.08)
  const plain = new InstancedMesh(geo, m.pileDough, balls.length)
  const gold = new InstancedMesh(geo, m.golden, Math.max(1, golden.filter(Boolean).length))
  let gi = 0
  let pi = 0
  // each ball: where it sits, its instance slot, and how far it is from the kitchen side (melt order)
  const plugBalls = balls.map(([x, y, z, sc], i) => ({ x, y, z, s: sc, rot: [r() * 6.28, r() * 6.28, r() * 6.28], mesh: golden[i] ? gold : plain, slot: golden[i] ? gi++ : pi++, depth: -z + Math.abs(x - dc) * 0.15 + y * 0.05 }))
  plain.count = pi
  gold.count = gi
  // k = 1 full size, 0 gone
  function writeBall(b, k = 1) {
    o.position.set(b.x, b.y - (1 - k) * b.s * 0.6, b.z)
    o.rotation.set(b.rot[0], b.rot[1], b.rot[2])
    o.scale.set(b.s * Math.max(k, 0), b.s * Math.max(k, 0) * (0.55 + 0.45 * k), b.s * Math.max(k, 0)) // slumps as it melts
    o.updateMatrix()
    b.mesh.setMatrixAt(b.slot, o.matrix)
    b.mesh.instanceMatrix.needsUpdate = true
  }
  for (const b of plugBalls) writeBall(b)
  for (const im of [plain, gold]) {
    im.castShadow = im.receiveShadow = true
    im.computeBoundingSphere()
    root.add(im)
  }
  let plugCollider = solid((d1 - d0) / 2 + 0.35, 1.5, 0.95, dc, 1.5, -14)

  // --- The Boss, shivering in front of the door ---
  const boss = makeHuman(BOSS_LOOK)
  boss.position.set(C.boss.x, 0, C.boss.z)
  boss.rotation.y = Math.PI // faces into the room (north), the plugged door behind him
  setMood(boss, 'scared')
  pose(boss, BOSS_HUG)
  boss.traverse((n) => n.isMesh && (n.castShadow = true))
  root.add(boss)
  let bossCollider = solid(0.3, 0.9, 0.3, C.boss.x, 0.9, C.boss.z)
  const bossGroup = new Group()
  root.add(bossGroup) // the cutscene parks the boss's speech bubble here

  const api = {
    boss,
    bossGroup,
    headY: 2.15,
    door: { x: dc, z: zw },
    light,
    freed: false,
    plug: { balls: plugBalls, write: writeBall },
    // The dough is gone and The Boss stands in the doorway, facing the kitchen. `walk` = leave him
    // where he is (rescue.js walks him there itself).
    setFreed(walk = false) {
      if (api.freed) return
      api.freed = true
      for (const b of plugBalls) writeBall(b, 0)
      plain.visible = gold.visible = false
      if (plugCollider) removeCollider(plugCollider)
      plugCollider = null
      if (bossCollider) removeCollider(bossCollider)
      const d = KITCHEN.boss.doorway
      bossCollider = solid(0.3, 0.9, 0.3, d.x, 0.9, d.z)
      setMood(boss, 'happy')
      pose(boss, {})
      if (!walk) {
        boss.position.set(d.x, 0, d.z)
        boss.rotation.y = 0
      }
    },
  }
  return api
}

// arms wrapped around himself (cold!)
export const BOSS_HUG = { ArmL1: [-0.5, -1.0, 0.25], ArmR1: [-0.5, 1.0, -0.25], ForeL: [-1.9, 0, 0], ForeR: [-1.9, 0, 0], Neck1: [0.12, 0, 0] }
