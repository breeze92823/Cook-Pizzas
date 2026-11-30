import { BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, RingGeometry, SRGBColorSpace } from 'three'
import { GAME_TITLE, KITCHEN } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { yawQuat, label, neon } from '../propkit.js'
import { bake } from '../bake.js'
import { boxGeo, paintAsphalt, pillSign, SCHEMES, tex } from '../lobby/kit.js'
import { paintPlanks, paintTiles } from '../textures.js'
import { goldenMixer } from './mixer.js'
import { buildColdRoom } from './coldroom.js'
import { brickOven, cabinetRow, ceilingLight, cheeseBowl, fridge, lockers, materials, prepTable, rollingPin, sauceBottle, shelfUnit, sink, wallClock } from './models.js'
import { apartment, booth, giantSlice, peel, picture, pineTree, plant, streetLamp } from './props.js'

// The pizzeria: dough room, kitchen, front of house and the street outside. Built in local
// coordinates inside `root` (placed at KITCHEN.origin); colliders are registered in world space.
// Static pieces are baked to one mesh per material.
//
// Z-fighting rules here: walls are a core box plus thin skins (paint / tile / trims) that stand
// proud of the face by 1-7 cm and stop short of every corner (corner pillars cover the outside
// notches); floors of different areas never overlap; road markings sit 5 mm above the asphalt with
// a polygon offset; nothing that rests on something shares its top plane with a neighbour.

const T = 0.3 // wall thickness
const SKIN = 0.03
const INSET = T / 2 + 0.08 // skins stop this far from a wall's ends

function paintSign(text) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 128
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, '#2f7a45')
  g.addColorStop(1, '#1f5a32')
  x.fillStyle = g
  x.fillRect(0, 0, 1024, 128)
  const draw = () => {
    x.fillStyle = g
    x.fillRect(0, 0, 1024, 128)
    x.font = 'italic 700 92px Fredoka, "Arial Black", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineWidth = 10
    x.strokeStyle = '#123a20'
    x.strokeText(text, 512, 68)
    x.fillStyle = '#fbf6e8'
    x.fillText(text, 512, 68)
    t.needsUpdate = true
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  draw()
  document.fonts?.load?.('700 92px Fredoka').then(draw).catch(() => {})
  return t
}

// "Now hiring" poster in the front window; the cutscene's close-up reads its RULE #1.
function paintPoster() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 680
  const x = c.getContext('2d')
  const t = new CanvasTexture(c)
  const draw = () => {
    x.fillStyle = '#fbf8f0'
    x.fillRect(0, 0, 512, 680)
    x.strokeStyle = '#e0261c'
    x.lineWidth = 14
    x.strokeRect(14, 14, 484, 652)
    x.textAlign = 'center'
    x.textBaseline = 'alphabetic'
    x.fillStyle = '#d42a2a'
    x.font = '700 72px Fredoka, "Arial Black", sans-serif'
    x.fillText('NOW', 256, 104)
    x.fillText('HIRING!', 256, 180)
    x.fillStyle = '#d9913f'
    x.beginPath()
    x.arc(256, 268, 64, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#ffcd4a'
    x.beginPath()
    x.arc(256, 268, 52, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#c8321e'
    for (const [px, py] of [[236, 250], [276, 256], [256, 292], [230, 284], [282, 286]]) {
      x.beginPath()
      x.arc(px, py, 9, 0, Math.PI * 2)
      x.fill()
    }
    x.fillStyle = '#2a2230'
    x.font = '700 46px Fredoka, "Arial Black", sans-serif'
    x.fillText('PIZZA COOK', 256, 392)
    x.fillStyle = '#5e4a5e'
    x.font = '600 34px Fredoka, sans-serif'
    x.fillText('Start today! Ask inside.', 256, 446)
    x.fillStyle = '#e6d6b8'
    x.fillRect(70, 474, 372, 5)
    x.fillStyle = '#2a1f2e'
    x.font = '700 40px Fredoka, "Arial Black", sans-serif'
    x.fillText('RULE #1: Never serve', 256, 540)
    x.fillText('anyone who looks...', 256, 590)
    x.fillStyle = '#c0141a'
    x.fillText('wrong.', 256, 640)
    t.needsUpdate = true
  }
  draw()
  document.fonts?.load?.('700 46px Fredoka').then(draw).catch(() => {})
  return t
}

export function buildRoom(scene, { shadows = true } = {}) {
  const K = KITCHEN
  const H = K.wallHeight
  const O = K.origin
  const R = K.rooms
  const OUT = K.outside
  const m = materials()
  const root = new Group()
  root.position.set(O.x, 0, O.z)
  scene.add(root)
  const stat = new Group() // baked later
  const solid = (hx, hy, hz, x, y, z, yaw = 0) => addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x: x + O.x, y, z: z + O.z }, yaw ? yawQuat(yaw) : null)
  const add = (parent, geo, mat, x, y, z) => {
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  // Extra materials for the front of house and the street.
  const terracotta = paintTiles(256, 4)
  const tileOrange = new MeshStandardMaterial({ map: tex(terracotta.color), color: '#e8805c', roughness: 0.45 })
  const pl = paintPlanks(512, 8, 33)
  const floorWood = new MeshStandardMaterial({ map: tex(pl.color), normalMap: tex(pl.normal, { srgb: false }), color: '#ffd27a', roughness: 0.55 })
  const sidewalk = new MeshStandardMaterial({ map: tex(paintTiles(256, 2).color), color: '#d6d2ca', roughness: 0.9 })
  const curb = new MeshStandardMaterial({ color: '#bdb9b0', roughness: 0.9 })
  const asphalt = paintAsphalt()
  const road = new MeshStandardMaterial({ map: tex(asphalt.color), roughness: 0.92, color: '#9aa0aa' })
  const lineYellow = new MeshStandardMaterial({ color: '#f2c230', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const lineWhite = new MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const grass = new MeshStandardMaterial({ color: '#6aa84f', roughness: 1 })

  // --- Floors ------------------------------------------------------------------------------------------
  const floor = (x0, x1, z0, z1, mat, tile = 2.4, top = 0) => {
    const g = boxGeo(x1 - x0, 0.3, z1 - z0, tile, [x0 / tile, z0 / tile])
    add(stat, g, mat, (x0 + x1) / 2, top - 0.15, (z0 + z1) / 2)
  }
  floor(R.dough.x0, R.dough.x1, R.dough.z0, R.dough.z1, m.concreteFloor, 4)
  floor(-6, 16, -14, 6, m.floor)
  floor(-16, -6, -2, 6, m.floor)
  floor(-16, 16, 6, 14, floorWood, 2.4)
  solid(46, 0.5, 17.25, 0, -0.5, 2.75) // building + near sidewalk (z -14.5..20)

  // --- Walls ---------------------------------------------------------------------------------------------
  // A wall runs along X (axis 'x', at z = c) or Z (axis 'z', at x = c) from a0 to a1.
  // openings: [a0, a1, y0, y1]. sides: { neg, pos } styles for the -normal / +normal faces:
  //   'kitchen' (cream paint, white tile wainscot, wood trims), 'diner' (cream, terracotta tile),
  //   'concrete', 'brick', or null.
  const coreMat = { kitchen: m.wall, concrete: m.concrete, brick: m.brick }
  function wall(axis, c, a0, a1, openings, core, sides) {
    const spans = []
    const ops = [...openings].sort((p, q) => p[0] - q[0])
    let cur = a0
    for (const [o0, o1, y0, y1] of ops) {
      if (o0 > cur) spans.push([cur, o0, 0, H])
      if (y0 > 0) spans.push([o0, o1, 0, y0])
      if (y1 < H) spans.push([o0, o1, y1, H])
      cur = o1
    }
    if (cur < a1) spans.push([cur, a1, 0, H])
    const box = (s0, s1, y0, y1, n0, n1, mat, tile = 1.2) => {
      const len = s1 - s0
      const h = y1 - y0
      const d = n1 - n0
      const mid = (s0 + s1) / 2
      const nm = c + (n0 + n1) / 2
      const g = axis === 'x' ? boxGeo(len, h, d, tile, [s0 / tile, y0 / tile]) : boxGeo(d, h, len, tile, [s0 / tile, y0 / tile])
      if (axis === 'x') add(stat, g, mat, mid, (y0 + y1) / 2, nm)
      else add(stat, g, mat, nm, (y0 + y1) / 2, mid)
    }
    for (const [s0, s1, y0, y1] of spans) {
      box(s0, s1, y0, y1, -T / 2, T / 2, coreMat[core], core === 'brick' ? 2.2 : 3)
      const hx = (s1 - s0) / 2
      const hy = (y1 - y0) / 2
      if (axis === 'x') solid(hx, hy, T / 2, (s0 + s1) / 2, (y0 + y1) / 2, c)
      else solid(T / 2, hy, hx, c, (y0 + y1) / 2, (s0 + s1) / 2)
    }
    for (const [sideKey, sign] of [['neg', -1], ['pos', 1]]) {
      const style = sides[sideKey]
      if (!style) continue
      const face = (sign * T) / 2
      const n = (a, b) => (sign > 0 ? [face + a, face + b] : [face - b, face - a])
      for (let [s0, s1, y0, y1] of spans) {
        if (s0 <= a0 + 1e-6) s0 = a0 + INSET
        if (s1 >= a1 - 1e-6) s1 = a1 - INSET
        if (s1 - s0 < 0.02) continue
        const clip = (lo, hi) => [Math.max(y0, lo), Math.min(y1, hi)]
        if (style === 'kitchen' || style === 'diner') {
          const [t0, t1] = clip(0, 1.25)
          if (t1 > t0) box(s0, s1, t0, t1, ...n(0, SKIN), style === 'kitchen' ? m.wallTile : tileOrange, 0.6)
          if (core !== 'kitchen') {
            const [p0, p1] = clip(1.25, H)
            if (p1 > p0) box(s0, s1, p0, p1, ...n(0, 0.015), m.wall)
          }
          const [r0, r1] = clip(1.25, 1.33)
          if (r1 > r0) box(s0, s1, r0, r1, ...n(0, 0.05), m.trim)
          const [k0, k1] = clip(H - 0.2, H)
          if (k1 > k0) box(s0, s1, k0, k1, ...n(0, 0.06), m.trim)
        } else if (style === 'brick' && core !== 'brick') {
          box(s0, s1, y0, y1, ...n(0, 0.02), m.brick, 2.2)
        } else if (style === 'concrete' && core !== 'concrete') {
          box(s0, s1, y0, y1, ...n(0, 0.02), m.concrete, 3)
        }
      }
    }
    // frames around openings (wood, proud of both faces). Each piece reaches E into the opening
    // so the reveal faces of the core and skins (which end exactly at the opening) are buried
    // inside the frame instead of sharing its plane.
    for (let [o0, o1, y0, y1] of openings) {
      const fd = T + 0.18
      const fw = 0.14
      const E = 0.012
      o0 += E
      o1 -= E
      if (y0 > 0) y0 += E
      if (y1 < H) y1 -= E
      const piece = (s0, s1, py0, py1) => {
        const len = s1 - s0
        const g = axis === 'x' ? new BoxGeometry(len, py1 - py0, fd) : new BoxGeometry(fd, py1 - py0, len)
        if (axis === 'x') add(stat, g, m.trim, (s0 + s1) / 2, (py0 + py1) / 2, c)
        else add(stat, g, m.trim, c, (py0 + py1) / 2, (s0 + s1) / 2)
      }
      piece(o0 - fw, o0, y0, y1 + (y1 < H ? fw : 0))
      piece(o1, o1 + fw, y0, y1 + (y1 < H ? fw : 0))
      if (y1 < H) piece(o0, o1, y1, y1 + fw)
      if (y0 > 0) piece(o0 - fw, o1 + fw, y0 - fw, y0)
    }
  }

  const cv = K.conveyor
  const door = 3
  const dd = R.dough.door[0]
  const fd = R.front.door[0]
  const st = R.front.street[0]
  const fz = R.front.z1
  // outer walls (outside faces are brick)
  wall('x', -14, -16, -6, [], 'concrete', { neg: 'brick', pos: 'concrete' })
  const cr = K.coldRoom
  wall('x', -14, -6, 16, [[cr.door[0], cr.door[1], 0, cr.doorH]], 'kitchen', { neg: 'brick', pos: 'kitchen' })
  wall('z', -16, -14, -2, [], 'concrete', { neg: 'brick', pos: 'concrete' })
  wall('z', -16, -2, 6, [], 'kitchen', { neg: 'brick', pos: 'kitchen' })
  wall('z', -16, 6, fz, [], 'kitchen', { neg: 'brick', pos: 'diner' })
  wall('z', 16, -14, 6, [], 'kitchen', { pos: 'brick', neg: 'kitchen' })
  wall('z', 16, 6, fz, [], 'kitchen', { pos: 'brick', neg: 'diner' })
  const windows = [[-14.4, -9.4], [-7.6, -2.6], [0.4, 5.4], [6.6, 9.6]]
  wall('x', fz, -16, 16, [...windows.map(([a, b]) => [a, b, 0.95, 3.2]), [st - 1.5, st + 1.5, 0, 3.1]], 'brick', {})
  // interior walls
  wall('x', -2, -16, -6, [[dd - door / 2, dd + door / 2, 0, 3.2]], 'concrete', { neg: 'concrete', pos: 'kitchen' })
  wall('z', cv.wall, -14, -2, [[cv.z - cv.width / 2 - 0.22, cv.z + cv.width / 2 + 0.22, 0, 1.6]], 'concrete', { neg: 'concrete', pos: 'kitchen' })
  const ct = K.counter
  wall('x', 6, -16, 16, [[ct.x0, ct.x1, 1.04, 3.0], [fd - door / 2, fd + door / 2, 0, 3.1]], 'kitchen', { neg: 'kitchen', pos: 'diner' })
  // corner pillars outside (cover the skin notches)
  // (pushed outward so they never poke into a room; their inner faces sit 3 cm behind the walls)
  // (8 cm taller than the parapet so their tops never share its plane)
  const pillarH = H + 0.78
  for (const [x, z] of [[-16, -14], [16, -14], [-16, fz], [16, fz]]) {
    add(stat, boxGeo(0.68, pillarH, 0.68, 2.2), m.brick, x + Math.sign(x) * 0.22, pillarH / 2, z + Math.sign(z) * 0.22)
  }

  // roof (does not cast shadows: the sun stands in for the ceiling lights) + parapet.
  // The ceiling slab and the roof deck stop at the wall centrelines, inside the parapet, so their
  // edges never share the brick's outer faces; the side parapets run only between the front and
  // back ones, so no two parapet tops overlap.
  const ceil = add(root, new BoxGeometry(32, 0.3, fz + 14), m.ceiling, 0, H + 0.15, (fz - 14) / 2)
  ceil.receiveShadow = false
  add(root, new BoxGeometry(31.9, 0.06, fz + 13.9), m.concreteFloor, 0, H + 0.33, (fz - 14) / 2) // no shadow
  for (const [w, d, x, z] of [[32.6, 0.3, 0, -14], [32.6, 0.3, 0, fz], [0.3, fz + 13.7, -16, (fz - 14) / 2], [0.3, fz + 13.7, 16, (fz - 14) / 2]]) {
    add(stat, boxGeo(w, 0.7, d, 2.2), m.brick, x, H + 0.35, z)
  }

  // --- Sell counter (pass-through window) ------------------------------------------------------------------
  add(stat, boxGeo(ct.x1 - ct.x0 + 0.5, 0.08, 1.3, 1.2), m.counterTop, (ct.x0 + ct.x1) / 2, ct.top - 0.04, ct.z + 0.15)
  solid((ct.x1 - ct.x0 + 0.5) / 2, 0.55, 0.65, (ct.x0 + ct.x1) / 2, 0.55, ct.z + 0.15)
  add(stat, boxGeo(ct.x1 - ct.x0 + 0.3, ct.top - 0.1, 0.05, 0.6), tileOrange, (ct.x0 + ct.x1) / 2, (ct.top - 0.1) / 2, ct.z + T / 2 + 0.06)
  const reg = new Group()
  add(reg, new BoxGeometry(0.55, 0.22, 0.45), m.black, 0, 0.11, 0)
  add(reg, new BoxGeometry(0.4, 0.28, 0.06), m.steelDark, 0, 0.32, -0.12).rotation.x = -0.4
  add(reg, new BoxGeometry(0.42, 0.06, 0.3), m.steel, 0, 0.25, 0.08)
  reg.position.set(ct.x1 - 0.7, ct.top, ct.z - 0.15)
  stat.add(reg)
  // VIP bell (animated)
  const bell = new Group()
  add(bell, new CylinderGeometry(0.09, 0.09, 0.02, 18), m.black, 0, 0.01, 0)
  const bellDome = add(bell, new CylinderGeometry(0.025, 0.085, 0.08, 18), new MeshStandardMaterial({ color: '#ffd23a', metalness: 0.8, roughness: 0.25 }), 0, 0.06, 0)
  add(bell, new CylinderGeometry(0.012, 0.012, 0.03, 8), m.steel, 0, 0.11, 0)
  bell.position.set(K.bell.x, ct.top, ct.z - 0.1)
  root.add(bell)
  const bellSign = pillSign(`VIP BELL $${K.bell.price}`, SCHEMES.purple, { width: 0.8, aspect: 0.3 })
  bellSign.sprite.position.set(K.bell.x, ct.top + 0.42, ct.z - 0.1)
  root.add(bellSign.sprite)

  // --- Kitchen furniture --------------------------------------------------------------------------------------
  const isl = K.island
  const islLen = isl.x1 - isl.x0
  const island = prepTable(islLen, isl.depth, isl.top)
  island.position.set((isl.x0 + isl.x1) / 2, 0, isl.z)
  stat.add(island)
  solid(islLen / 2, isl.top / 2, isl.depth / 2, (isl.x0 + isl.x1) / 2, isl.top / 2, isl.z)

  const backZ = -14 + T / 2 + 0.06 + 0.43
  const sinkM = sink()
  sinkM.position.set(-4.9, 0, backZ)
  stat.add(sinkM)
  solid(0.7, 0.5, 0.4, -4.9, 0.5, backZ)
  const cab = cabinetRow(12, 0.85, 1.02)
  cab.position.set(2.05, 0, backZ)
  stat.add(cab)
  solid(6.03, 0.51, 0.47, 2.05, 0.51, backZ)
  const cabTop = 1.02
  for (const [x, kind] of [[-3.2, 'box'], [-2.6, 'can'], [-1.9, 'can'], [4.8, 'box'], [5.6, 'can'], [6.6, 'box']]) {
    if (kind === 'box') add(stat, new BoxGeometry(0.5, 0.42, 0.36), m.box, x, cabTop + 0.21, backZ - 0.1)
    else add(stat, new CylinderGeometry(0.11, 0.11, 0.3, 14), m.can, x, cabTop + 0.15, backZ - 0.05)
  }
  for (const x of [-2, 4.5]) {
    const z = -14 + T / 2 + 0.07 + 0.2
    add(stat, new BoxGeometry(2.6, 0.05, 0.4), m.wood, x, 2.3, z)
    for (const s of [-1, 1]) add(stat, new BoxGeometry(0.05, 0.22, 0.3), m.steelDark, x + s * 1.1, 2.165, z - 0.05)
    for (let i = 0; i < 6; i++) add(stat, new CylinderGeometry(0.09, 0.09, 0.26, 12), i % 2 ? m.can : m.green, x - 1.05 + i * 0.42, 2.456, z)
  }
  const fr = fridge()
  fr.rotation.y = -Math.PI / 2
  fr.position.set(16 - T / 2 - 0.07 - 0.43, 0, -5.2)
  stat.add(fr)
  solid(0.43, 1.15, 0.75, fr.position.x, 1.15, -5.2)
  const sh = shelfUnit(2)
  sh.rotation.y = -Math.PI / 2
  sh.position.set(16 - T / 2 - 0.07 - 0.26, 0, -1.6)
  stat.add(sh)
  solid(0.27, 1.1, 1.03, sh.position.x, 1.1, -1.6)
  const mixer = goldenMixer()
  mixer.group.rotation.y = -Math.PI / 2
  mixer.group.position.set(14.2, 0, 2.6)
  mixer.x = 14.2
  mixer.z = 2.6
  root.add(mixer.group)
  solid(0.56, 0.98, 0.8, 14.2, 0.98, 2.6)
  const mixSign = pillSign('GOLDEN MIXER', SCHEMES.yellow, { width: 1.8, aspect: 0.3 })
  mixSign.sprite.position.set(14.2, 2.75, 2.6)
  root.add(mixSign.sprite)
  const lk = lockers(2)
  lk.position.set(-14.4, 0, -2 + T / 2 + 0.07 + 0.28)
  stat.add(lk)
  solid(0.65, 1.05, 0.3, -14.4, 1.05, lk.position.z)

  const ov = brickOven()
  ov.group.position.set(K.oven.x, 0, K.oven.z)
  root.add(ov.group)
  ov.group.traverse((o) => o.isMesh && (o.receiveShadow = true))
  solid(1.6, 1.2, 1.6, K.oven.x, 1.2, K.oven.z)
  const fire = new PointLight('#ff7a2a', 3, 7, 2)
  fire.position.set(K.oven.x, 1.55, K.oven.z + 0.1)
  root.add(fire)
  const ovenPeel = peel()
  ovenPeel.position.set(K.oven.x - 1.9, 0.75, K.oven.z + 0.6)
  ovenPeel.rotation.set(-1.2, 0.3, 0)
  root.add(ovenPeel)

  // wall clocks
  const clocks = []
  for (const [x, y, z, yaw] of [[2, 3.1, -14 + T / 2 + 0.07 + 0.05, 0], [-16 + T / 2 + 0.07 + 0.05, 3.2, -9, Math.PI / 2], [2, 3.7, 6 + T / 2 + 0.08 + 0.05, 0]]) {
    const c = wallClock()
    c.group.position.set(x, y, z)
    c.group.rotation.y = yaw
    root.add(c.group)
    clocks.push(c)
  }

  // ceiling lights
  for (const [x, z] of [[-11, -9], [-11, -4.5], [-1, -10], [6, -10], [12, -6], [-1, -2.5], [6, -2.5], [-11, 2], [-1, 3], [8, 3], [-10, 9.5], [-2, 9.5], [6, 9.5], [12, 11.5]]) {
    const l = ceilingLight(2.4)
    l.position.set(x, H - 0.04, z)
    stat.add(l)
  }

  // --- Dough room ---------------------------------------------------------------------------------------------------
  const chute = new Group()
  const funnelMat = m.steelDark.clone()
  funnelMat.side = 2
  add(chute, new CylinderGeometry(0.75, 0.32, 0.9, 20, 1, true), funnelMat, 0, 0, 0)
  add(chute, new CylinderGeometry(0.34, 0.34, 0.6, 16, 1, true), funnelMat, 0, 0.7, 0)
  chute.position.set(-11, H - 0.95, -11)
  root.add(chute)
  const sackG = new BoxGeometry(0.7, 0.32, 0.5)
  const sackM = new MeshStandardMaterial({ color: '#efe9dc', roughness: 0.95 })
  // the two floor sacks side by side don't touch and sit at different heights (no shared top plane)
  for (const [x, y, z, r] of [[-7.2, 0.16, -2.9, 0.1], [-7.3, 0.48, -2.85, -0.12], [-8.05, 0.155, -3.0, 0.4], [-14.9, 0.16, -2.9, 0.2], [-14.85, 0.48, -2.95, -0.05]]) {
    add(stat, sackG, sackM, x, y, z).rotation.y = r
  }
  solid(0.85, 0.3, 0.4, -7.6, 0.3, -2.95)
  solid(0.5, 0.3, 0.4, -14.9, 0.3, -2.9)
  const bulbLight = new PointLight('#ffd9a0', 22, 12, 2)
  bulbLight.position.set(-11, 3.4, -5)
  root.add(bulbLight)
  // Warm room lights that switch on at night (night.js drives them; off by day, dim during monster events).
  const nightLights = [[-6, 3.6, 10], [6, 3.6, 10], [-3, 3.6, -1], [9, 3.6, -5]].map(([x, y, z]) => {
    const l = new PointLight('#ffd6a0', 0, 18, 1.4)
    l.position.set(x, y, z)
    root.add(l)
    return l
  })
  add(root, new CylinderGeometry(0.01, 0.01, 0.9, 4), m.black, -11, H - 0.45, -5)
  add(root, new CylinderGeometry(0.11, 0.11, 0.18, 12), m.lightPanel, -11, H - 0.95, -5)

  // --- Front of house -------------------------------------------------------------------------------------------------
  const boothZ = fz - T / 2 - 0.02 - 0.76
  for (const x of [-11.9, -5.1, 2.9]) {
    const b = booth()
    b.position.set(x, 0, boothZ)
    stat.add(b)
    solid(1.4, 0.65, 0.76, x, 0.65, boothZ)
  }
  for (const z of [9.0]) {
    const b = booth()
    b.rotation.y = Math.PI / 2
    b.position.set(-16 + T / 2 + 0.05 + 0.76, 0, z)
    stat.add(b)
    solid(0.76, 0.65, 1.4, b.position.x, 0.65, z)
  }
  for (const [x, kind] of [[-12.5, 0], [-8, 1], [10.3, 0]]) {
    const p = picture(kind)
    p.position.set(x, 2.35, 6 + T / 2 + 0.08 + 0.04)
    stat.add(p)
  }
  const pic = picture(1)
  pic.rotation.y = -Math.PI / 2
  pic.position.set(16 - T / 2 - 0.08 - 0.04, 2.35, 11.6)
  stat.add(pic)
  for (const [x, z, seed] of [[-15.2, 13.2, 3], [15.2, 13.2, 7], [-5.0, 6.75, 11], [9.1, 6.75, 13]]) {
    const p = plant(seed)
    p.position.set(x, 0, z)
    stat.add(p)
    solid(0.28, 0.6, 0.28, x, 0.6, z)
  }
  // menu board on the east wall
  const menuFrame = add(stat, new BoxGeometry(0.06, 1.4, 2.8), m.trim, 16 - T / 2 - 0.08 - 0.03, 2.4, 8.6)
  void menuFrame
  const menuFace = add(stat, new PlaneGeometry(2.7, 1.3), m.menu, 16 - T / 2 - 0.08 - 0.065, 2.4, 8.6)
  menuFace.rotation.y = -Math.PI / 2
  // window glass + mullions
  for (const [a, b] of windows) {
    add(root, new BoxGeometry(b - a, 2.25, 0.02), m.glass, (a + b) / 2, 2.075, fz)
    if (b - a > 4) add(stat, new BoxGeometry(0.1, 2.25, 0.14), m.trim, (a + b) / 2, 2.075, fz)
  }
  // the front door (two glass leaves that swing open for anyone close by)
  const doors = []
  for (const s of [-1, 1]) {
    const pivot = new Group()
    pivot.position.set(st + s * 1.5, 0, fz)
    const leaf = new Group()
    add(leaf, new BoxGeometry(1.42, 3.0, 0.04), m.glass, -s * 0.73, 1.55, 0)
    add(leaf, new BoxGeometry(1.46, 0.14, 0.08), m.steelDark, -s * 0.73, 0.1, 0)
    add(leaf, new BoxGeometry(1.46, 0.08, 0.08), m.steelDark, -s * 0.73, 3.02, 0)
    add(leaf, new BoxGeometry(0.06, 3.0, 0.08), m.steelDark, -s * 1.43, 1.55, 0)
    add(leaf, new BoxGeometry(0.06, 0.5, 0.12), m.steel, -s * 1.3, 1.4, 0)
    pivot.add(leaf)
    root.add(pivot)
    doors.push({ pivot, sign: s })
  }
  const open = label('OPEN', 0.5, { color: '#ff5a7a', outline: '#5a0018' })
  open.position.set(8.1, 2.7, fz - 0.12)
  root.add(open)
  // door mats
  add(stat, new BoxGeometry(2.6, 0.02, 1.3), m.black, st, 0.01, fz + 1.0)
  add(stat, new BoxGeometry(2.6, 0.02, 1.0), m.black, st, 0.01, fz - 0.9)

  // --- Storefront (outside face of the south wall) ------------------------------------------------------------------
  const signTex = paintSign(GAME_TITLE)
  const signBox = add(stat, new BoxGeometry(31.6, 1.05, 0.5), new MeshStandardMaterial({ color: '#1f5a32', roughness: 0.6 }), 0, 3.85, fz + T / 2 + 0.25)
  void signBox
  const signFace = add(root, new PlaneGeometry(22, 1.0), new MeshStandardMaterial({ map: signTex, roughness: 0.5 }), 0, 3.85, fz + T / 2 + 0.505)
  void signFace
  add(stat, new BoxGeometry(31.6, 0.08, 0.1), neon('#ffe27a', 2.4), 0, 3.29, fz + T / 2 + 0.46)
  // awning planks under the windows (wood bulkhead)
  for (const [a, b] of windows) add(stat, boxGeo(b - a + 0.3, 0.9, 0.12, 1.2), m.woodDark, (a + b) / 2, 0.45, fz + T / 2 + 0.06)
  const poster = add(root, new PlaneGeometry(1.3, 1.72), new MeshStandardMaterial({ map: (() => { const t = paintPoster(); t.colorSpace = SRGBColorSpace; return t })(), roughness: 0.8 }), 4.2, 2.05, fz + 0.03)
  void poster
  // giant slice on the roof, on a round brick backdrop
  // (its lowest point is buried in the roof deck, never through the ceiling into the diner)
  const back = add(stat, new CylinderGeometry(4.2, 4.2, 0.6, 40), m.brick, 0, H + 0.33 + 4.2, fz - 2.2)
  back.rotation.x = Math.PI / 2
  const slice = giantSlice()
  slice.position.set(0, H + 7.0, fz - 1.75)
  slice.rotation.z = 0.12
  root.add(slice)

  // --- Street ---------------------------------------------------------------------------------------------------------
  const [r0, r1] = OUT.road
  floor(-90, 90, fz + 0.01, r0 - 0.3, sidewalk, 2.4, 0)
  add(stat, boxGeo(180, 0.32, 0.3, 1), curb, 0, -0.16 + 0.0, r0 - 0.15)
  add(stat, boxGeo(180, 0.2, r1 - r0, 6), road, 0, -0.12 - 0.1, (r0 + r1) / 2)
  solid(90, 0.5, (r1 - r0) / 2, 0, -0.62, (r0 + r1) / 2)
  add(stat, boxGeo(180, 0.32, 0.3, 1), curb, 0, -0.16, r1 + 0.15)
  floor(-90, 90, r1 + 0.3, r1 + 8, sidewalk, 2.4, 0)
  solid(90, 0.5, 4, 0, -0.5, r1 + 4.2)
  // road markings: double yellow centre line, dashed white edges (5 mm above the asphalt)
  const mid = (r0 + r1) / 2
  for (const dz of [-0.12, 0.12]) add(stat, new BoxGeometry(180, 0.01, 0.1), lineYellow, 0, -0.115, mid + dz)
  for (let x = -88; x < 90; x += 6) for (const z of [r0 + 0.5, r1 - 0.5]) add(stat, new BoxGeometry(3, 0.01, 0.12), lineWhite, x, -0.115, z)
  const grassM = add(root, new PlaneGeometry(500, 500), grass, 0, -0.35, 0)
  grassM.rotation.x = -Math.PI / 2
  grassM.receiveShadow = true
  // invisible fences + neighbour buildings
  solid(0.3, 3, (OUT.z1 - fz) / 2, OUT.x0, 3, (OUT.z1 + fz) / 2)
  solid(0.3, 3, (OUT.z1 - fz) / 2, OUT.x1, 3, (OUT.z1 + fz) / 2)
  solid((OUT.x1 - OUT.x0) / 2, 3, 0.3, 0, 3, OUT.z1)
  const neighbours = [
    [-27.5, 22.4, 10, '#e9dcc4', 701],
    [27.5, 22.4, 13, '#dfe4ea', 702],
  ]
  for (const [x, w, h, color, seed] of neighbours) {
    const b = apartment(w, h, 28, color, seed)
    b.position.set(x, 0, -0.2)
    root.add(b)
    solid(w / 2, h / 2, 14, x, h / 2, -0.2)
  }
  const far = [
    [-55, 18, 15, '#e8e2d6', 711],
    [-34, 20, 11, '#c9d8e8', 712],
    [-12, 22, 18, '#efe7d4', 713],
    [12, 20, 13, '#dfd0c0', 714],
    [33, 22, 16, '#e6eef2', 715],
    [55, 18, 12, '#e9dcc4', 716],
  ]
  for (const [x, w, h, color, seed] of far) {
    const b = apartment(w, h, 12, color, seed)
    b.position.set(x, 0, r1 + 16)
    b.rotation.y = Math.PI
    root.add(b)
  }
  // street lamps + trees
  for (let x = -35; x <= 35; x += 14) {
    const l = streetLamp()
    l.position.set(x, 0, r0 - 0.9)
    l.rotation.y = -Math.PI / 2
    stat.add(l)
    const l2 = streetLamp()
    l2.position.set(x + 7, 0, r1 + 0.9)
    l2.rotation.y = Math.PI / 2
    stat.add(l2)
  }
  for (const [x, z, h] of [[-48, r1 + 6, 6], [-44, r1 + 7.5, 7], [44, r1 + 6.5, 6.5], [70, 60, 14], [-80, 70, 16], [0, 95, 22], [40, 90, 18], [-40, 100, 20]]) {
    const t = pineTree(h)
    t.position.set(x, 0, z)
    root.add(t)
  }

  // --- Upgrades board (west wall) + conveyor pad ----------------------------------------------------------------------
  const bd = K.board
  const board = new Group()
  board.position.set(bd.x + 0.12, 0, bd.z)
  board.rotation.y = Math.PI / 2
  add(board, new BoxGeometry(5.2, 2.3, 0.1), m.woodDark, 0, 2.0, 0)
  add(board, new BoxGeometry(4.9, 2.0, 0.04), m.cork, 0, 2.0, 0.07)
  const sign = new Group()
  add(sign, new BoxGeometry(2.9, 0.6, 0.08), m.black, 0, 0, 0)
  const signLbl = label('UPGRADES', 0.46, { color: '#ffd23a', outline: '#3a2a00' })
  signLbl.position.z = 0.08
  sign.add(signLbl)
  sign.position.set(0, 3.5, 0.06)
  board.add(sign)
  root.add(board)

  // build pads: the conveyor, then each machine; index.js shows only the next one to build
  const pc = K.conveyorPad
  const builds = [{ name: 'Conveyor', price: K.conveyor.price }, ...K.machines]
  const pads = builds.map((c) => {
    const padGroup = new Group()
    padGroup.position.set(c.pad?.x ?? pc.x, 0, c.pad?.z ?? pc.z)
    const padDisc = new Mesh(new CircleGeometry(1.1, 40), new MeshStandardMaterial({ color: '#2fe04a', emissive: '#1aa82c', emissiveIntensity: 0.6, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    padDisc.rotation.x = -Math.PI / 2
    padDisc.position.y = 0.012
    const padRing = new Mesh(new RingGeometry(1.1, 1.3, 40), new MeshStandardMaterial({ color: '#2d3a4a', roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    padRing.rotation.x = -Math.PI / 2
    padRing.position.y = 0.012
    const padTitle = label(c.name, 0.6, { color: '#ffffff', outline: '#1d2438' })
    padTitle.position.y = 2.5
    const padPrice = label(c.price ? `$${c.price.toLocaleString()}` : 'FREE', 0.55, { color: '#56ff4a', outline: '#0f4a0a' })
    padPrice.position.y = 1.95
    padGroup.add(padDisc, padRing, padTitle, padPrice)
    padGroup.visible = false
    root.add(padGroup)
    return { group: padGroup, disc: padDisc, x: padGroup.position.x, z: padGroup.position.z }
  })

  // --- Prep spot tools (animated, not baked) ---------------------------------------------------------------------------
  // One spot per seat (K.prepSpots): your own spot has the live tools prep.js animates; the others
  // get a still copy (shown while that seat is in the team) so teammates' stations look equipped.
  const top = isl.top
  const P = K.prep
  const pin = rollingPin()
  const pinRest = { x: P - 1.0, y: top + 0.063, z: isl.z - 0.15, yaw: Math.PI / 2 }
  const pinPivot = new Group()
  pinPivot.add(pin)
  pinPivot.position.set(pinRest.x, pinRest.y, pinRest.z)
  pinPivot.rotation.y = pinRest.yaw
  root.add(pinPivot)
  const bottles = []
  for (let i = 0; i < 3; i++) {
    const b = sauceBottle()
    const pivot = new Group()
    pivot.add(b)
    pivot.position.set(P + 0.85 + (i % 2) * 0.17, top, isl.z - 0.72 + i * 0.16)
    root.add(pivot)
    bottles.push({ obj: pivot, bottle: b, rest: pivot.position.clone() })
  }
  const bowl = cheeseBowl()
  const bowlPivot = new Group()
  bowlPivot.add(bowl)
  const bowlRest = { x: P + 1.0, y: top, z: isl.z + 0.55 }
  bowlPivot.position.set(bowlRest.x, bowlRest.y, bowlRest.z)
  root.add(bowlPivot)
  const prepSign = pillSign('PREP TABLE', SCHEMES.yellow, { width: 1.4, aspect: 0.3 })
  prepSign.sprite.position.set(P, top + 1.95, isl.z - 0.9)
  root.add(prepSign.sprite)
  // still copies for the other seats' spots
  const spots = K.prepSpots.map((x, i) => {
    const g = new Group()
    const pc = rollingPin()
    pc.position.set(x - 1.0, top + 0.063, isl.z - 0.15)
    pc.rotation.y = Math.PI / 2
    g.add(pc)
    for (let j = 0; j < 3; j++) {
      const b = sauceBottle()
      b.position.set(x + 0.85 + (j % 2) * 0.17, top, isl.z - 0.72 + j * 0.16)
      g.add(b)
    }
    const bw = cheeseBowl()
    bw.position.set(x + 1.0, top, isl.z + 0.55)
    g.add(bw)
    const sign = pillSign(`PREP ${i + 1}`, SCHEMES.yellow, { width: 1.1, aspect: 0.3 })
    sign.sprite.position.set(x, top + 1.85, isl.z - 0.9)
    g.add(sign.sprite)
    g.visible = false
    root.add(g)
    return { x, group: g }
  })
  let spotI = 0
  // Moves your live tools to spot i and shows the still copies of the other seats in use (n).
  function setPrepSpot(i, n = 1) {
    i = Math.max(0, Math.min(spots.length - 1, i))
    spots.forEach((s, j) => (s.group.visible = j !== i && j < n))
    const dx = spots[i].x - spots[spotI].x
    spotI = i
    if (dx) {
      pinRest.x += dx
      pinPivot.position.x += dx
      for (const b of bottles) {
        b.rest.x += dx
        b.obj.position.x += dx
      }
      bowlRest.x += dx
      bowlPivot.position.x += dx
      prepSign.sprite.position.x += dx
    }
    prepSign.set(n > 1 ? `YOUR TABLE (${i + 1})` : 'PREP TABLE', SCHEMES.yellow)
    return spots[i].x
  }
  const ovenSign = pillSign('OVEN', SCHEMES.red, { width: 1.5, aspect: 0.34 })
  ovenSign.sprite.position.set(K.oven.x, 3.95, K.oven.z + 0.6)
  root.add(ovenSign.sprite)
  const sellSign = pillSign('SELL', SCHEMES.green, { width: 1.5, aspect: 0.34 })
  sellSign.sprite.position.set(ct.sell[0], 3.45, ct.z - 0.2)
  root.add(sellSign.sprite)

  // --- Cold room (behind the back wall; The Boss is trapped inside) -------------------------------------------------------
  const coldRoom = buildColdRoom(root, stat, solid, T)

  // --- Bake the static set ----------------------------------------------------------------------------------------------
  const baked = bake(stat, shadows)
  baked.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true
  })
  root.add(baked)
  stat.traverse((o) => o.isMesh && o.geometry.dispose())

  return {
    root,
    clocks,
    oven: { ...ov, light: fire, peel: ovenPeel },
    pinPivot,
    pin,
    pinRest,
    bottles,
    bowlPivot,
    bowlRest,
    setPrepSpot,
    bell:{ group: bell, dome: bellDome, sign: bellSign },
    doors,
    pads,
    board,
    chute,
    bulbLight,
    nightLights,
    slice,
    solid,
    mixer,
    coldRoom,
  }
}
