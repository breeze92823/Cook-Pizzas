import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Shape,
  Path,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LOBBY } from '../config.js'
import { bake } from '../bake.js'
import { neon, put, solidBox, solidPole, std } from '../propkit.js'
import { mulberry32, paintGrass, paintPavement, toTexture } from '../textures.js'
import { boxGeo, decalMat, glowMat, paintAsphalt, paintBeam, paintChainLink, paintSoftGlow, paintStone, tex } from './kit.js'

const { road, yard, plaza, front } = LOBBY
const flat = (w, d, mat, x, y, z) => {
  const g = new PlaneGeometry(w, d)
  g.rotateX(-Math.PI / 2)
  const m = new Mesh(g, mat)
  m.position.set(x, y, z)
  m.receiveShadow = true
  return m
}
const setUV = (mesh, su, sv) => {
  const uv = mesh.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
}

// Layers (y): grass 0 < road 0.02 < concrete 0.04 < markings 0.045 (+ polygon offset).
export function buildEnvironment(scene, { shadows = true } = {}) {
  const root = new Group()
  scene.add(root)

  // --- Grass -----------------------------------------------------------------------
  const g = paintGrass(512)
  const grassMap = toTexture(g.color, { srgb: true, repeat: 1 })
  const grassBump = toTexture(g.height, { repeat: 1 })
  const grass = flat(900, 900, new MeshStandardMaterial({ map: grassMap, bumpMap: grassBump, bumpScale: 0.6, color: '#7fb878', roughness: 1 }), 0, 0, -15)
  setUV(grass, 900 / 6, 900 / 6)
  root.add(grass)

  // --- Road ------------------------------------------------------------------------
  const a = paintAsphalt()
  const roadLen = road.zMax - road.zMin
  const roadMat = new MeshStandardMaterial({ map: tex(a.color), bumpMap: tex(a.bump, { srgb: false }), bumpScale: 0.4, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const roadMesh = flat(road.halfWidth * 2, roadLen, roadMat, 0, 0.02, (road.zMin + road.zMax) / 2)
  setUV(roadMesh, 1, roadLen / 22)
  root.add(roadMesh)

  // --- Concrete: plaza + pizzeria front --------------------------------------------
  const pave = paintPavement({ base: '#b9bcc6', alt: '#a2a6b2', joint: '#6f7380' }, 512, 4)
  const paveMap = tex(pave.color)
  const paveNormal = tex(pave.normal, { srgb: false })
  const paveMat = decalMat({ map: paveMap, normalMap: paveNormal, roughness: 0.9, color: '#ffffff' }, 1)
  for (const r of [plaza, front]) {
    const m = flat(r.x1 - r.x0, r.z1 - r.z0, paveMat, (r.x0 + r.x1) / 2, 0.04, (r.z0 + r.z1) / 2)
    setUV(m, (r.x1 - r.x0) / 8, (r.z1 - r.z0) / 8)
    root.add(m)
  }

  // Zebra crossing over the road, between the plaza and the storefront.
  const zc = document.createElement('canvas')
  zc.width = 256
  zc.height = 128
  const zx = zc.getContext('2d')
  zx.fillStyle = '#e8eaf0'
  for (let i = 0; i < 7; i++) zx.fillRect(i * 36 + 4, 6, 22, 116)
  const zebra = new Mesh(new PlaneGeometry(road.halfWidth * 2 - 0.9, 3.4).rotateX(-Math.PI / 2), decalMat({ map: tex(zc), transparent: true, alphaTest: 0.2, roughness: 0.8 }, 2))
  zebra.position.set(0, 0.03, -4)
  zebra.receiveShadow = true
  root.add(zebra)

  // --- Tunnel portals (hill wall with an arch opening at each end) -----------------
  const stone = tex(paintStone(), { repeat: [1, 1] })
  stone.repeat.set(1 / 4, 1 / 4)
  const stoneMat = new MeshStandardMaterial({ map: stone, roughness: 1, color: '#9aa0ac' })
  const hillMat = new MeshStandardMaterial({ color: '#16241c', roughness: 1 })
  const darkMat = new MeshBasicMaterial({ color: '#02030a' })
  const addPortal = (z, dir) => {
    // dir = +1 wall faces +Z (north end), -1 faces -Z (south end); the wall extrudes away from the road.
    const W = 140
    const H = 17
    const rx = 8.2
    const ry = 4.6
    const sh = new Shape()
    sh.moveTo(-W / 2, 0)
    sh.lineTo(W / 2, 0)
    sh.lineTo(W / 2, H)
    sh.lineTo(-W / 2, H)
    sh.closePath()
    const hole = new Path()
    hole.moveTo(-rx, 0)
    hole.lineTo(-rx, 3.2)
    hole.absellipse(0, 3.2, rx, ry, Math.PI, 0, true)
    hole.lineTo(rx, 0)
    hole.closePath()
    sh.holes.push(hole)
    const geo = new ExtrudeGeometry(sh, { depth: 10, bevelEnabled: false, curveSegments: 20 })
    const wall = new Mesh(geo, [stoneMat, hillMat])
    wall.position.set(0, 0, z)
    wall.rotation.y = dir > 0 ? Math.PI : 0 // the cap that faces the road is at z=0; the body extrudes away from it
    wall.castShadow = shadows
    wall.receiveShadow = true
    root.add(wall)

    // Pitch-black tunnel mouth (a plane deep inside the hole).
    const mouth = new Mesh(new PlaneGeometry(rx * 2 + 0.5, 3.2 + ry + 0.4), darkMat)
    mouth.position.set(0, (3.2 + ry + 0.4) / 2, z + (dir > 0 ? -9.5 : 9.5))
    if (dir < 0) mouth.rotation.y = Math.PI
    root.add(mouth)
    // Warm tunnel lights along the ceiling give depth.
    const bulbs = new Group()
    const bm = neon('#ffb45a', 2.2)
    for (let i = 0; i < 4; i++) put(bulbs, new BoxGeometry(1.6, 0.12, 0.3), bm, 0, 3.2 + ry - 0.15, z + (dir > 0 ? -1 : 1) * (2 + i * 2.2), false)
    root.add(bulbs)
  }
  // The north wall's face is at z = road.zMin facing +Z, the south wall's at road.zMax facing -Z.
  addPortal(road.zMin, 1)
  addPortal(road.zMax, -1)
  // Hill tops behind the walls fade into the dark.
  for (const z of [road.zMin - 22, road.zMax + 22]) {
    const hill = new Mesh(new BoxGeometry(150, 12, 24), hillMat)
    hill.position.set(0, 14, z)
    root.add(hill)
  }

  // --- Chain-link fence around the yard (gaps where the road passes) --------------
  const linkTex = tex(paintChainLink(), { repeat: [1, 1] })
  const linkMat = new MeshStandardMaterial({ map: linkTex, transparent: true, alphaTest: 0.35, side: DoubleSide, roughness: 0.5, metalness: 0.6, color: '#cfd6df' })
  const fenceH = 3.2
  const panels = []
  const postsAt = []
  const rails = []
  const fence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const yaw = Math.atan2(-(z1 - z0), x1 - x0)
    const pg = new PlaneGeometry(len, fenceH - 0.4)
    const uv = pg.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 1.6, (uv.getY(i) * (fenceH - 0.4)) / 1.6)
    pg.rotateY(yaw)
    pg.translate((x0 + x1) / 2, 0.2 + (fenceH - 0.4) / 2, (z0 + z1) / 2)
    panels.push(pg)
    const rg = new BoxGeometry(len, 0.1, 0.1)
    rg.rotateY(yaw)
    rg.translate((x0 + x1) / 2, fenceH, (z0 + z1) / 2)
    rails.push(rg)
    const n = Math.max(1, Math.round(len / 4))
    for (let i = 0; i <= n; i++) postsAt.push([x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n])
    // invisible wall, a little thicker than the mesh
    solidBox(len / 2 + 0.1, 3, 0.3, (x0 + x1) / 2, 1.5, (z0 + z1) / 2, yaw)
  }
  const gap = road.halfWidth + 1.6
  fence(yard.xMin, yard.zMin, -gap, yard.zMin)
  fence(gap, yard.zMin, yard.xMax, yard.zMin)
  fence(yard.xMin, yard.zMax, -gap, yard.zMax)
  fence(gap, yard.zMax, yard.xMax, yard.zMax)
  fence(yard.xMin, yard.zMin, yard.xMin, yard.zMax)
  fence(yard.xMax, yard.zMin, yard.xMax, yard.zMax)
  // Keep the player out of the tunnels: an invisible wall across each road end.
  solidBox(gap + 1, 3, 0.4, 0, 1.5, yard.zMin - 0.3)
  solidBox(gap + 1, 3, 0.4, 0, 1.5, yard.zMax + 0.3)
  const fenceMesh = new Mesh(mergeGeometries(panels), linkMat)
  fenceMesh.castShadow = false
  root.add(fenceMesh)
  const metal = std('#6c7480', { roughness: 0.4, metalness: 0.7 })
  root.add(new Mesh(mergeGeometries(rails), metal))
  const posts = new InstancedMesh(new CylinderGeometry(0.09, 0.09, fenceH + 0.1, 8), metal, postsAt.length)
  const mt = new Matrix4()
  postsAt.forEach(([x, z], i) => posts.setMatrixAt(i, mt.makeTranslation(x, (fenceH + 0.1) / 2, z)))
  posts.castShadow = shadows
  root.add(posts)

  // --- Voxel trees ---------------------------------------------------------------
  const rand = mulberry32(77)
  const treeSpots = []
  for (let z = -80; z <= 50; z += 9 + rand() * 4) {
    treeSpots.push([yard.xMin - 5 - rand() * 10, z], [yard.xMax + 5 + rand() * 10, z], [yard.xMin - 22 - rand() * 14, z + 4], [yard.xMax + 22 + rand() * 14, z + 4])
  }
  for (let x = -50; x <= 50; x += 14 + rand() * 6) treeSpots.push([x, yard.zMin - 30 - rand() * 12], [x, yard.zMax + 30 + rand() * 12])
  const inside = [[-56, -78], [56, -78], [-57, 49], [57, 49], [52, 8], [-54, -25], [-53, 15], [56, -48]]
  treeSpots.push(...inside)
  const greens = ['#1f5a2a', '#276b2e', '#1b4f27', '#2f7a34'].map((c) => new Color(c))
  const trunkGeo = new BoxGeometry(1, 1, 1)
  const trunks = new InstancedMesh(trunkGeo, std('#5a3a22', { roughness: 1 }), treeSpots.length)
  const canopies = new InstancedMesh(trunkGeo, std('#ffffff', { roughness: 0.95 }), treeSpots.length * 3)
  const q = new Quaternion()
  const up = new Vector3(0, 1, 0)
  const sc = new Vector3()
  const pos = new Vector3()
  treeSpots.forEach(([x, z], i) => {
    const s = 0.85 + rand() * 0.6
    const th = 4.2 * s
    trunks.setMatrixAt(i, mt.compose(pos.set(x, th / 2, z), q.identity(), sc.set(0.95 * s, th, 0.95 * s)))
    let y = th - 0.4
    for (let k = 0; k < 3; k++) {
      const w = (6.2 - k * 1.7) * s
      const h = (2.6 - k * 0.2) * s
      q.setFromAxisAngle(up, rand() * 1.4)
      canopies.setMatrixAt(i * 3 + k, mt.compose(pos.set(x + (rand() - 0.5) * 0.8, y + h / 2, z + (rand() - 0.5) * 0.8), q, sc.set(w, h, w)))
      canopies.setColorAt(i * 3 + k, greens[Math.floor(rand() * greens.length)])
      y += h * 0.82
    }
  })
  trunks.castShadow = canopies.castShadow = shadows
  root.add(trunks, canopies)
  for (const [x, z] of inside) solidPole(0.6, 4, x, z)

  // Hedges along the inside of the fence (instanced low blobs).
  const bushGeo = new IcosahedronGeometry(1, 1)
  const bushes = []
  for (let x = yard.xMin + 2; x <= yard.xMax - 2; x += 5.5 + rand() * 3) {
    if (Math.abs(x) > gap) bushes.push([x, yard.zMin + 1.4], [x, yard.zMax - 1.4])
  }
  for (let z = yard.zMin + 6; z <= yard.zMax - 6; z += 6 + rand() * 4) bushes.push([yard.xMin + 1.4, z], [yard.xMax - 1.4, z])
  const hedge = new InstancedMesh(bushGeo, std('#ffffff', { roughness: 1, flatShading: true }), bushes.length)
  bushes.forEach(([x, z], i) => {
    const s = 0.7 + rand() * 0.7
    hedge.setMatrixAt(i, mt.compose(pos.set(x, 0.45 * s, z), q.identity(), sc.set(s * 1.4, s * 0.8, s)))
    hedge.setColorAt(i, greens[i % greens.length].clone().offsetHSL(0, 0, 0.04))
  })
  root.add(hedge)

  // --- Street lamps ----------------------------------------------------------------
  const lampGroup = new Group()
  const poleMat = std('#2b2f38', { roughness: 0.5, metalness: 0.6 })
  const bulb = neon('#ffe3b0', 2.6)
  const cone = glowMat(tex(paintBeam(), { srgb: true }), '#ffd9a0', 0.085, 1)
  cone.depthTest = true
  const pool = glowMat(tex(paintSoftGlow(), { srgb: true }), '#ffcf8a', 0.5, 3)
  const lamps = []
  let side = 1
  for (let z = road.zMin + 10; z < road.zMax - 6; z += LOBBY.lampSpacing) {
    const x = side * 8.2
    const L = new Group()
    L.position.set(x, 0, z)
    put(L, new CylinderGeometry(0.16, 0.22, 7.2, 8), poleMat, 0, 3.6, 0)
    put(L, new CylinderGeometry(0.35, 0.4, 0.5, 8), poleMat, 0, 0.25, 0)
    const dirx = -side
    put(L, new BoxGeometry(2.6, 0.14, 0.14), poleMat, dirx * 1.2, 7.1, 0)
    put(L, new BoxGeometry(1.1, 0.22, 0.55), poleMat, dirx * 2.5, 7.15, 0)
    const plate = new Mesh(new PlaneGeometry(0.9, 0.38).rotateX(Math.PI / 2), bulb)
    plate.position.set(dirx * 2.5, 7.03, 0)
    L.add(plate)
    const cn = new Mesh(new CylinderGeometry(0.4, 2.8, 7, 20, 1, true), cone)
    cn.position.set(dirx * 2.5, 3.52, 0)
    cn.renderOrder = 3
    L.add(cn)
    const pl = new Mesh(new PlaneGeometry(10, 10).rotateX(-Math.PI / 2), pool)
    pl.position.set(dirx * 2.5, 0.055, 0)
    pl.renderOrder = 4
    L.add(pl)
    lampGroup.add(L)
    solidPole(0.25, 7, x, z)
    lamps.push([x, z])
    side = -side
  }
  root.add(bake(lampGroup, false))

  // --- Plaza furniture: benches + bins ---------------------------------------------
  const furn = new Group()
  const wood = std('#7a4e2a', { roughness: 0.8 })
  const iron = std('#252a33', { roughness: 0.5, metalness: 0.6 })
  for (const [x, z, yaw] of [[-9.8, 6, 0], [-9.8, -42, 0], [-40, 8, Math.PI / 2]]) {
    const b = new Group()
    b.position.set(x, 0.04, z)
    b.rotation.y = yaw
    put(b, new BoxGeometry(0.7, 0.12, 2.4), wood, 0, 0.55, 0)
    put(b, new BoxGeometry(0.12, 0.7, 2.4), wood, -0.3, 0.9, 0)
    for (const dz of [-1, 1]) put(b, new BoxGeometry(0.7, 0.55, 0.12), iron, 0, 0.28, dz * 1.05)
    furn.add(b)
    solidBox(0.5, 0.5, 1.25, x, 0.5, z, yaw)
  }
  for (const [x, z] of [[-9, 12], [-9, -46], [9, 2]]) {
    put(furn, new CylinderGeometry(0.4, 0.34, 1, 12), std('#2f6f45', { roughness: 0.6 }), x, 0.54, z)
    put(furn, new CylinderGeometry(0.43, 0.43, 0.08, 12), iron, x, 1.06, z)
    solidPole(0.4, 1, x, z)
  }
  root.add(bake(furn, shadows))

  return { root, lamps, update() {} }
}
