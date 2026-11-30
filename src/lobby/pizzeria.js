import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Shape,
  SphereGeometry,
  CanvasTexture,
  SRGBColorSpace,
  Color,
} from 'three'
import { bake } from '../bake.js'
import { LOBBY } from '../config.js'
import { neon, put, solidBox, std } from '../propkit.js'
import { paintChecker } from '../textures.js'
import { boxGeo, decalMat, glowMat, paintBeam, paintBrick, paintPad, paintSoftGlow, pillSign, SCHEMES, tex } from './kit.js'

const { pizzeria: P, pads: PADS, rewards: RW } = LOBBY
const midZ = (P.z0 + P.z1) / 2

function signTexture() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 190
  const draw = () => {
    const x = c.getContext('2d')
    x.clearRect(0, 0, c.width, c.height)
    x.fillStyle = '#0d3b2a'
    x.fillRect(0, 0, c.width, c.height)
    const g = x.createLinearGradient(0, 0, 0, c.height)
    g.addColorStop(0, 'rgba(255,255,255,0.10)')
    g.addColorStop(0.5, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, c.width, c.height)
    x.font = '500 120px Fredoka, "Trebuchet MS", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillStyle = '#f4f7ee'
    x.shadowColor = 'rgba(0,0,0,0.4)'
    x.shadowBlur = 8
    if ('letterSpacing' in x) x.letterSpacing = '8px'
    x.fillText('Super dooper cool Pizzeria', c.width / 2, c.height / 2 + 6)
  }
  draw()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  document.fonts?.load?.('500 64px Fredoka').then(() => {
    draw()
    t.needsUpdate = true
  })
  return t
}

function slice() {
  const g = new Group()
  const sh = new Shape()
  const w = 3.3
  sh.moveTo(0, -6.8)
  sh.lineTo(w, 2.1)
  sh.quadraticCurveTo(0, 3.1, -w, 2.1)
  sh.closePath()
  const body = new Mesh(
    new ExtrudeGeometry(sh, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.16, bevelSegments: 3, curveSegments: 16 }),
    std('#ffc13d', { roughness: 0.45, emissive: '#ff9a1c', emissiveIntensity: 0.18 }),
  )
  body.position.z = -0.27
  g.add(body)
  const crust = new Mesh(new CapsuleGeometry(0.62, 6.5, 6, 16), std('#d98a35', { roughness: 0.8 }))
  crust.rotation.z = Math.PI / 2
  crust.position.set(0, 2.55, 0)
  crust.scale.set(1, 1, 0.8)
  g.add(crust)
  const pep = std('#d3301d', { roughness: 0.5 })
  const rim = std('#8f1a10', { roughness: 0.6 })
  for (const [x, y, r] of [[-1.5, 0.9, 0.78], [1.2, 1.3, 0.72], [0.1, -0.8, 0.7], [-0.7, -3, 0.5], [0.5, -4.4, 0.4], [1.5, -0.7, 0.5], [-1.9, -0.7, 0.4]]) {
    const a = new Mesh(new CylinderGeometry(r, r, 0.12, 20), pep)
    a.rotation.x = Math.PI / 2
    a.position.set(x, y, 0.45)
    const b = new Mesh(new CylinderGeometry(r * 0.75, r * 0.75, 0.14, 16), rim)
    b.rotation.x = Math.PI / 2
    b.position.set(x, y, 0.46)
    b.scale.set(1, 1, 1)
    g.add(a, b)
    // same on the back so it reads from either side
    const a2 = a.clone()
    a2.position.z = -0.45
    g.add(a2)
  }
  const leaf = std('#2f9a3a', { roughness: 0.7 })
  for (const [x, y, rz] of [[-0.3, 1.6, 0.5], [1.9, 0.2, -0.7], [-1.3, -1.8, 0.2]]) {
    const l = new Mesh(new SphereGeometry(0.34, 8, 6), leaf)
    l.scale.set(1.5, 0.35, 0.8)
    l.rotation.z = rz
    l.position.set(x, y, 0.5)
    g.add(l)
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  return g
}

export function buildPizzeria(scene, fx, { shadows = true, lights = true } = {}) {
  const root = new Group()
  scene.add(root)
  const brick = paintBrick(512, 5)
  const brickMat = new MeshStandardMaterial({ map: tex(brick.color), bumpMap: tex(brick.bump, { srgb: false }), bumpScale: 1.4, roughness: 0.95, color: '#c9b8b0' })
  const T = 3 // metres per brick tile
  const shell = new Group()
  const W = P.x1 - P.x0
  const L = P.z1 - P.z0
  const H = P.height
  const WINDOW_TOP = 4.4
  const add = (w, h, d, x, y, z) => put(shell, boxGeo(w, h, d, T), brickMat, x, y, z)

  // --- Shell: roof slab (includes the header), back block, side walls, sill, pillars ---
  add(W, H - WINDOW_TOP, L, P.x0 + W / 2, WINDOW_TOP + (H - WINDOW_TOP) / 2, midZ)
  add(11, WINDOW_TOP, L, P.x1 - 5.5, WINDOW_TOP / 2, midZ)
  const sideX0 = P.x0
  const sideLen = 34 - P.x0
  add(sideLen, WINDOW_TOP, 0.6, sideX0 + sideLen / 2, WINDOW_TOP / 2, P.z0 + 0.3)
  add(sideLen, WINDOW_TOP, 0.6, sideX0 + sideLen / 2, WINDOW_TOP / 2, P.z1 - 0.3)
  const fx0 = P.x0 // front plane x
  add(1.2, 1.0, L, fx0 + 0.6, 0.5, midZ) // sill
  const winHalf = 2.85
  const edges = [P.z0 + 0.6]
  for (const z of PADS.z) edges.push(z - winHalf, z + winHalf)
  edges.push(P.z1 - 0.6)
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i]
    const b = edges[i + 1]
    if (b - a > 0.05) add(1.2, WINDOW_TOP - 1.0, b - a, fx0 + 0.6, 1.0 + (WINDOW_TOP - 1.0) / 2, (a + b) / 2)
  }
  // roof parapet
  const para = (w, d, x, z) => add(w, 0.7, d, x, H + 0.35, z)
  para(W, 0.5, P.x0 + W / 2, P.z0 + 0.25)
  para(W, 0.5, P.x0 + W / 2, P.z1 - 0.25)
  para(0.5, L, P.x1 - 0.25, midZ)
  para(0.5, L, P.x0 + 0.25, midZ)
  root.add(bake(shell, shadows))
  // castShadow from the bake is off for baked meshes; give the big solid shell shadows
  root.children[root.children.length - 1].traverse((o) => {
    if (o.isMesh) {
      o.castShadow = shadows
      o.receiveShadow = true
    }
  })

  // Brick half-round pediment behind the slice.
  const ped = new Shape()
  ped.absarc(0, 0, 6.4, 0, Math.PI, false)
  ped.lineTo(6.4, 0)
  const pedMesh = new Mesh(new ExtrudeGeometry(ped, { depth: 1.2, bevelEnabled: false, curveSegments: 32 }), (() => {
    const m = brickMat.clone()
    m.map = brickMat.map.clone()
    m.map.repeat.set(1 / 3, 1 / 3)
    m.bumpMap = brickMat.bumpMap.clone()
    m.bumpMap.repeat.set(1 / 3, 1 / 3)
    m.color.set('#d6c2b8')
    return m
  })())
  pedMesh.rotation.y = -Math.PI / 2 // face -X
  pedMesh.position.set(P.x0 + 1.8, H + 0.7, midZ)
  pedMesh.castShadow = shadows
  root.add(pedMesh)

  // Giant pizza slice, leaning, swaying a little.
  const big = slice()
  big.scale.setScalar(1.25)
  const sliceAnchor = new Group()
  sliceAnchor.position.set(P.x0 + 0.5, H + 8.6, midZ)
  big.rotation.y = -Math.PI / 2
  sliceAnchor.add(big)
  root.add(sliceAnchor)

  // --- Sign band + text + neon underline ---------------------------------------------
  const signW = 31
  const band = new Mesh(boxGeo(0.45, 2.3, signW, 4), std('#0d3b2a', { roughness: 0.6 }))
  band.position.set(P.x0 - 0.225, 6.3, midZ)
  band.castShadow = shadows
  root.add(band)
  const text = new Mesh(new PlaneGeometry(signW - 0.8, (signW - 0.8) * (190 / 2048)), new MeshBasicMaterial({ map: signTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false, color: '#dfe6dc' }))
  text.rotation.y = -Math.PI / 2
  text.position.set(P.x0 - 0.47, 6.35, midZ)
  root.add(text)
  const underline = new Mesh(new BoxGeometry(0.12, 0.14, signW + 0.3), neon('#ff9b2f', 2.6))
  underline.position.set(P.x0 - 0.3, 5.05, midZ)
  root.add(underline)
  const underline2 = underline.clone()
  underline2.position.y = 7.55
  root.add(underline2)

  // --- Window mullions ------------------------------------------------------------------
  const frames = new Group()
  const frameMat = std('#2a1c14', { roughness: 0.6 })
  for (const z of PADS.z) {
    put(frames, new BoxGeometry(0.16, WINDOW_TOP - 1.0, 0.14), frameMat, P.x0 - 0.1, 1.0 + (WINDOW_TOP - 1.0) / 2, z, false)
    put(frames, new BoxGeometry(0.16, 0.14, winHalf * 2), frameMat, P.x0 - 0.1, 2.9, z, false)
  }
  root.add(bake(frames, false))

  // --- Door + awning (right of the windows) -----------------------------------------------
  const doorZ = (PADS.z[3] + winHalf + P.z1) / 2
  const door = new Group()
  put(door, new BoxGeometry(0.18, 3.2, 2.2), std('#5b3a22', { roughness: 0.7 }), P.x0 - 0.1, 1.7, doorZ)
  put(door, new BoxGeometry(0.2, 0.2, 0.2), std('#e2b84a', { metalness: 0.8, roughness: 0.3 }), P.x0 - 0.25, 1.6, doorZ - 0.7)
  const stripes = document.createElement('canvas')
  stripes.width = 128
  stripes.height = 32
  const sx = stripes.getContext('2d')
  for (let i = 0; i < 8; i++) {
    sx.fillStyle = i % 2 ? '#fdf6e6' : '#d92b2b'
    sx.fillRect(i * 16, 0, 16, 32)
  }
  const aw = new Mesh(new BoxGeometry(1.6, 0.15, 3.2), new MeshStandardMaterial({ map: tex(stripes, { srgb: true }), roughness: 0.8 }))
  aw.position.set(P.x0 - 0.85, 3.7, doorZ)
  aw.rotation.z = 0.18
  door.add(aw)
  root.add(door)
  // OPEN neon
  const oc = document.createElement('canvas')
  oc.width = 256
  oc.height = 96
  const ox = oc.getContext('2d')
  ox.font = '700 64px Fredoka, Arial'
  ox.textAlign = 'center'
  ox.textBaseline = 'middle'
  ox.lineWidth = 8
  ox.strokeStyle = '#ff2f6b'
  ox.shadowColor = '#ff2f6b'
  ox.shadowBlur = 18
  ox.strokeText('OPEN', 128, 50)
  ox.fillStyle = '#ffd9e6'
  ox.fillText('OPEN', 128, 50)
  const openSign = new Mesh(new PlaneGeometry(2.0, 0.75), new MeshBasicMaterial({ map: tex(oc, { srgb: true }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
  openSign.rotation.y = -Math.PI / 2
  openSign.position.set(P.x0 - 0.2, 3.05, doorZ + 1.9)
  root.add(openSign)

  // --- Interior (seen through the windows) ------------------------------------------------------
  const inner = new Group()
  const ix0 = P.x0 + 1.2
  const ix1 = 34
  const floorTex = tex(paintChecker('#b83a2c', '#f2e6cf', 64), { srgb: true })
  floorTex.repeat.set((ix1 - ix0) / 2, (P.z1 - P.z0) / 2)
  const floorMat = decalMat({ map: floorTex, roughness: 0.45, emissive: '#6b2a10', emissiveIntensity: 0.25 }, 1)
  const floor = new Mesh(new PlaneGeometry(ix1 - ix0, P.z1 - P.z0 - 1.2).rotateX(-Math.PI / 2), floorMat)
  floor.position.set((ix0 + ix1) / 2, 0.06, midZ)
  inner.add(floor)
  const wallMat = new MeshStandardMaterial({ color: '#e4b27a', emissive: '#ffa24a', emissiveIntensity: 0.55, roughness: 0.9 })
  const back = new Mesh(new PlaneGeometry(P.z1 - P.z0 - 1.2, WINDOW_TOP).rotateY(-Math.PI / 2), wallMat)
  back.position.set(ix1 - 0.02, WINDOW_TOP / 2, midZ)
  inner.add(back)
  const ceil = new Mesh(new PlaneGeometry(ix1 - ix0, P.z1 - P.z0 - 1.2).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#7a4a2c', emissive: '#c0652b', emissiveIntensity: 0.35 }))
  ceil.position.set((ix0 + ix1) / 2, WINDOW_TOP - 0.02, midZ)
  inner.add(ceil)
  // counter + pizza boxes + register
  const counterMat = std('#3d2415', { roughness: 0.6 })
  put(inner, new BoxGeometry(1.4, 1.1, 22), counterMat, 25, 0.6, midZ, false)
  put(inner, new BoxGeometry(1.6, 0.1, 22.2), std('#f3e3c5', { roughness: 0.4 }), 25, 1.2, midZ, false)
  const boxMat = std('#e8c68a', { roughness: 0.8 })
  for (let i = 0; i < 6; i++) put(inner, new BoxGeometry(0.9, 0.12 * (1 + (i % 3)), 0.9), boxMat, 25, 1.3 + 0.06 * (i % 3), midZ - 8 + i * 3.1, false)
  put(inner, new BoxGeometry(0.5, 0.35, 0.5), std('#2d3138'), 25.2, 1.4, midZ + 8.5, false)
  // brick ovens on the back wall with a flickering fire
  const fireMat = new MeshBasicMaterial({ color: '#ff8a2a', toneMapped: false })
  const ovenMat = new MeshStandardMaterial({ map: brickMat.map, color: '#8a4c36', roughness: 1 })
  for (const z of [midZ - 7, midZ + 7]) {
    put(inner, new BoxGeometry(2.4, 2.4, 3.6), ovenMat, ix1 - 1.3, 1.2, z, false)
    const dome = new Mesh(new SphereGeometry(1.8, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), ovenMat)
    dome.position.set(ix1 - 1.3, 2.4, z)
    dome.scale.set(0.8, 0.8, 1)
    inner.add(dome)
    put(inner, new BoxGeometry(0.2, 0.9, 1.5), fireMat, ix1 - 2.55, 1.0, z, false)
  }
  // tables + chairs near the glass
  const cloth = std('#c9302c', { roughness: 0.9 })
  const woodM = std('#7a4e2a', { roughness: 0.7 })
  for (const z of [midZ - 12, midZ - 4, midZ + 4, midZ + 12]) {
    put(inner, new CylinderGeometry(0.7, 0.7, 0.08, 16), cloth, 20.8, 1.0, z, false)
    put(inner, new CylinderGeometry(0.07, 0.07, 1, 6), woodM, 20.8, 0.5, z, false)
    for (const s of [-1, 1]) put(inner, new BoxGeometry(0.45, 0.08, 0.45), woodM, 20.8, 0.62, z + s * 1.0, false)
  }
  // pendant lamps
  const lampBulb = neon('#ffd49a', 2.4)
  for (let i = 0; i < 5; i++) {
    const z = midZ - 12 + i * 6
    put(inner, new CylinderGeometry(0.03, 0.03, 1.2, 4), std('#222'), 25, 3.8, z, false)
    put(inner, new CylinderGeometry(0.25, 0.55, 0.5, 12, 1, true), std('#2b2f38', { side: 2 }), 25, 3.15, z, false)
    put(inner, new SphereGeometry(0.2, 8, 6), lampBulb, 25, 3.0, z, false)
  }
  root.add(inner)
  if (lights) {
    const warm = new PointLight('#ff9d52', 38, 30, 1.6)
    warm.position.set(24, 3.4, midZ)
    root.add(warm)
  }
  // warm light spilling onto the pavement in front of each window
  const spill = glowMat(tex(paintSoftGlow(), { srgb: true }), '#ffb060', 0.28, 2)
  for (const z of PADS.z) {
    const m = new Mesh(new PlaneGeometry(9, 7.5).rotateX(-Math.PI / 2), spill)
    m.position.set(P.x0 - 3.2, 0.052, z)
    m.renderOrder = 2
    root.add(m)
  }

  // --- Chimney with smoke -----------------------------------------------------------------------
  const chim = new Mesh(boxGeo(2.2, 5, 2.2, T), brickMat)
  chim.position.set(40, H + 2.5, P.z0 + 6)
  chim.castShadow = shadows
  root.add(chim)
  const chimTop = [40, H + 5.1, P.z0 + 6]
  fx.every(6, (f) =>
    f.soft.emit({
      pos: [chimTop[0] + f.rnd(-0.5, 0.5), chimTop[1], chimTop[2] + f.rnd(-0.5, 0.5)],
      vel: [f.rnd(-0.3, 0.3) - 0.6, f.rnd(1.4, 2.2), f.rnd(-0.3, 0.3)],
      life: f.rnd(3, 4.5),
      size: f.rnd(1.2, 1.8),
      grow: 2.5,
      color: '#8d93a3',
      alpha: 0.34,
      wander: 0.8,
    }),
  )
  fx.every(8, (f) => f.glow.emit({ pos: [chimTop[0] + f.rnd(-0.4, 0.4), chimTop[1] + 0.2, chimTop[2] + f.rnd(-0.4, 0.4)], vel: [f.rnd(-1, 0), f.rnd(2, 4), f.rnd(-1, 1)], life: f.rnd(0.8, 1.6), size: 0.18, color: '#ff9a3a', gravity: 0.5, drag: 0.4 }))

  // collision: the whole building is solid
  solidBox(W / 2, 6, L / 2, P.x0 + W / 2, 6, midZ)

  // --- Pads ----------------------------------------------------------------------------------------
  const padGroup = new Group()
  root.add(padGroup)
  const defs = [
    { color: '#ff2a3d', scheme: SCHEMES.red, cap: 2, kind: 'queue', start: LOBBY.queueSeconds.red },
    { color: '#ffd21c', scheme: SCHEMES.yellow, cap: 4, kind: 'queue', start: LOBBY.queueSeconds.yellow },
    { color: '#ff2a3d', scheme: SCHEMES.red, cap: 2, kind: 'queue', start: LOBBY.queueSeconds.red },
    { color: '#26e8ff', scheme: SCHEMES.green, cap: 1, kind: 'play', start: 0 },
  ]
  const beamTex = tex(paintBeam(), { srgb: true })
  const baseMat = decalMat({ color: '#15171d', roughness: 0.5, metalness: 0.2 }, 1)
  const pads = defs.map((d, i) => {
    const g = new Group()
    g.position.set(PADS.x, 0, PADS.z[i])
    const base = new Mesh(new PlaneGeometry(PADS.size, PADS.size).rotateX(-Math.PI / 2), baseMat)
    base.position.y = 0.05
    base.receiveShadow = true
    g.add(base)
    const glowM = glowMat(tex(paintPad(d.color), { srgb: true }), '#ffffff', 0.9, 3)
    const gl = new Mesh(new PlaneGeometry(PADS.size, PADS.size).rotateX(-Math.PI / 2), glowM)
    gl.position.y = 0.062
    gl.renderOrder = 3
    g.add(gl)
    const beam = new Mesh(new CylinderGeometry(2.4, 2.4, 5.2, 4, 1, true), glowMat(beamTex, d.color, 0.16, 1))
    beam.rotation.y = Math.PI / 4
    beam.position.y = 2.6
    beam.renderOrder = 3
    g.add(beam)
    const sign = pillSign(d.kind === 'play' ? 'PLAY' : 'Picking...', d.kind === 'play' ? SCHEMES.green : d.scheme, { width: 4.3, aspect: 0.34 })
    sign.sprite.position.set(0, 4.5, 0)
    sign.sprite.renderOrder = 8
    g.add(sign.sprite)
    padGroup.add(g)
    // sparks rising off the pad
    fx.every(2.5, (f) => f.glow.emit({ pos: [PADS.x + f.rnd(-2, 2), 0.2, PADS.z[i] + f.rnd(-2, 2)], vel: [0, f.rnd(0.8, 1.8), 0], life: f.rnd(1.2, 2), size: 0.16, color: d.color, shape: f.SPARK, twinkle: 9 }))
    return {
      ...d,
      i,
      x: PADS.x,
      z: PADS.z[i],
      g,
      glowM,
      sign,
      occupants: 0,
      phase: 'picking',
      timer: 0,
      inside: false,
      start: d.start,
      clock: 4 + i * 2.3,
    }
  })

  // --- Rewards pad -------------------------------------------------------------------------------------
  const rew = new Group()
  rew.position.set(RW.x, 0, RW.z)
  const rpad = new Mesh(new PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2), glowMat(tex(paintSoftGlow(), { srgb: true }), '#2dff5a', 0.95, 3))
  rpad.position.y = 0.062
  rpad.renderOrder = 3
  rew.add(rpad)
  const rBeam = new Mesh(new CylinderGeometry(0.9, 1.5, 7, 16, 1, true), glowMat(beamTex, '#3dff6a', 0.35, 1))
  rBeam.position.y = 3.5
  rBeam.renderOrder = 3
  rew.add(rBeam)
  const gift = new Group()
  gift.position.y = 2.2
  const giftBox = std('#27d94a', { roughness: 0.35, emissive: '#0c8a28', emissiveIntensity: 0.6 })
  const ribbon = std('#fff3a8', { roughness: 0.4, emissive: '#ffd84a', emissiveIntensity: 0.3 })
  put(gift, new BoxGeometry(1.5, 1.2, 1.5), giftBox, 0, 0, 0)
  put(gift, new BoxGeometry(1.58, 1.28, 0.34), ribbon, 0, 0, 0)
  put(gift, new BoxGeometry(0.34, 1.28, 1.58), ribbon, 0, 0, 0)
  const lid = put(gift, new BoxGeometry(1.7, 0.34, 1.7), giftBox, 0, 0.72, 0)
  lid.userData.lid = true
  for (const s of [-1, 1]) {
    const bow = put(gift, new SphereGeometry(0.34, 10, 8), ribbon, s * 0.34, 1.05, 0)
    bow.scale.set(1, 0.7, 0.5)
  }
  rew.add(gift)
  const rewardsLabel = pillSign('REWARDS', { top: '#00000000', bottom: '#00000000', border: '#00000000', text: '#4dff6b', stroke: '#06521a' }, { width: 5.6, aspect: 0.3 })
  rewardsLabel.sprite.position.set(0, 4.9, 0)
  rewardsLabel.sprite.renderOrder = 8
  rew.add(rewardsLabel.sprite)
  root.add(rew)
  fx.every(8, (f) => f.glow.emit({ pos: [RW.x + f.rnd(-1.8, 1.8), 0.3, RW.z + f.rnd(-1.8, 1.8)], vel: [f.rnd(-0.3, 0.3), f.rnd(1.2, 2.8), f.rnd(-0.3, 0.3)], life: f.rnd(1.4, 2.4), size: f.rnd(0.18, 0.36), color: '#6bff8a', shape: f.SPARK, twinkle: 8, gravity: -0.2 }))

  // --- Per-frame ---------------------------------------------------------------------------------------------
  const state = { onPad: null, onRewards: false, onPlay: false }
  return {
    pads,
    rewards: { x: RW.x, z: RW.z },
    state,
    // Parks an NPC on a pad (counts toward its queue).
    occupy(padIndex, delta) {
      pads[padIndex].occupants = Math.max(0, pads[padIndex].occupants + delta)
    },
    update(dt, t, player, events) {
      sliceAnchor.rotation.z = Math.sin(t * 0.8) * 0.045 - 0.12
      sliceAnchor.position.y = H + 8.6 + Math.sin(t * 1.1) * 0.18
      fireMat.color.setScalar(1).multiply(tmpFire.set('#ff8a2a')).multiplyScalar(1.5 + Math.sin(t * 17) * 0.25 + Math.sin(t * 29) * 0.2)
      gift.rotation.y = t * 1.1
      gift.position.y = 2.2 + Math.sin(t * 2.2) * 0.22
      rBeam.rotation.y = t * 0.5
      let onPad = null
      for (const p of pads) {
        const pulse = 0.72 + 0.28 * Math.sin(t * 3 + p.i * 1.3)
        p.glowM.opacity = pulse
        const near = Math.abs(player.x - p.x) < PADS.size / 2 && Math.abs(player.z - p.z) < PADS.size / 2 && player.y < 1.6
        if (near) onPad = p
        if (near !== p.inside) {
          p.inside = near
          events?.pad?.(p, near)
        }
        if (p.kind === 'play') {
          p.sign.set('PLAY', SCHEMES.green)
          continue
        }
        // Team pads are run by net/pads.js (the server, or its offline twin): the sign shows its queue.
        const v = events?.padView?.(p.i)
        if (v) {
          if (v.phase === 'picking') p.sign.set('Picking...', p.scheme)
          else if (v.phase === 'queue') p.sign.set(`${v.count}/${v.size} ${v.seconds}s`, p.scheme)
          else if (v.phase === 'starting') p.sign.set('Starting!', SCHEMES.green)
          else p.sign.set('Join!', p.scheme)
          continue
        }
        const n = p.occupants + (p.inside ? 1 : 0)
        p.clock -= dt
        if (p.phase === 'picking') {
          p.sign.set('Picking...', p.scheme)
          if (p.clock <= 0) {
            p.phase = 'queue'
            p.timer = p.start
          }
        } else if (p.phase === 'queue') {
          if (n > 0) p.timer -= dt
          p.sign.set(`${n}/${p.cap} ${Math.max(0, Math.ceil(p.timer))}s`, p.scheme)
          if (p.timer <= 0 && n > 0) {
            p.phase = 'go'
            p.clock = 2.4
            events?.start?.(p)
          }
        } else if (p.phase === 'go') {
          p.sign.set('Starting!', SCHEMES.green)
          if (p.clock <= 0) {
            p.phase = 'picking'
            p.clock = 7 + p.i * 2
          }
        }
      }
      state.onPad = onPad
      const onRew = Math.hypot(player.x - RW.x, player.z - RW.z) < 2.4 && player.y < 1.6
      if (onRew !== state.onRewards) {
        state.onRewards = onRew
        if (onRew) events?.rewards?.()
      }
    },
  }
}
const tmpFire = new Color()
