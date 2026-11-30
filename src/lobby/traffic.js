import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
} from 'three'
import { LOBBY, TRAFFIC } from '../config.js'
import { neon, std } from '../propkit.js'
import { bake } from '../bake.js'
import { sfx, setTraffic } from '../audio.js'
import { glowMat, paintBeam, paintSoftGlow, tex } from './kit.js'

const { road } = LOBBY

// Car models: a bevelled side-profile body, a greenhouse, glass, wheels, lights. Cars drive along
// +Z in their own space; northbound ones are turned round. Variants differ in size and colour.
const VARIANTS = [
  { name: 'sedan', color: '#d92a2a', len: 4.5, bodyH: 0.78, cabH: 0.62, cabBack: -1.5, cabFront: 0.95 },
  { name: 'taxi', color: '#f6c516', len: 4.6, bodyH: 0.8, cabH: 0.64, cabBack: -1.6, cabFront: 1.0, sign: 'taxi' },
  { name: 'van', color: '#f4f1ec', len: 4.9, bodyH: 1.15, cabH: 0.7, cabBack: -2.3, cabFront: 1.2, sign: 'pizza', stripe: '#d92a2a' },
  { name: 'hatch', color: '#2b79e8', len: 3.9, bodyH: 0.78, cabH: 0.68, cabBack: -1.7, cabFront: 0.8 },
  { name: 'pickup', color: '#8a3de0', len: 5.0, bodyH: 0.9, cabH: 0.62, cabBack: -0.3, cabFront: 1.2, bed: true },
  { name: 'sport', color: '#ff7a1a', len: 4.3, bodyH: 0.6, cabH: 0.5, cabBack: -1.0, cabFront: 0.7 },
  { name: 'wagon', color: '#26b86a', len: 4.7, bodyH: 0.8, cabH: 0.68, cabBack: -2.0, cabFront: 0.9 },
]
const GLASS = new MeshStandardMaterial({ color: '#0b1220', roughness: 0.08, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
const TIRE = std('#14151a', { roughness: 0.9 })
const RIM = std('#c8ccd6', { roughness: 0.3, metalness: 0.8 })
const HEAD = neon('#fff6d8', 3.4)
const TAIL = neon('#ff2a2a', 3)
const BLACK = std('#16181e', { roughness: 0.6 })
const wheelGeo = new CylinderGeometry(0.38, 0.38, 0.3, 18).rotateZ(Math.PI / 2)
const hubGeo = new CylinderGeometry(0.2, 0.2, 0.32, 10).rotateZ(Math.PI / 2)
const beamTex = tex(paintBeam(), { srgb: true })
const poolTex = tex(paintSoftGlow(), { srgb: true })
const beamMat = glowMat(beamTex, '#fff2c8', 0.16, 1)
const poolMat = glowMat(poolTex, '#fff0c0', 0.38, 3)
const roundedBox = (len, h, w, r) => {
  const s = new Shape()
  const x0 = -len / 2
  const y0 = 0
  s.moveTo(x0 + r, y0)
  s.lineTo(len / 2 - r, y0)
  s.quadraticCurveTo(len / 2, y0, len / 2, y0 + r)
  s.lineTo(len / 2, h - r)
  s.quadraticCurveTo(len / 2, h, len / 2 - r, h)
  s.lineTo(x0 + r, h)
  s.quadraticCurveTo(x0, h, x0, h - r)
  s.lineTo(x0, y0 + r)
  s.quadraticCurveTo(x0, y0, x0 + r, y0)
  const g = new ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 6 })
  g.translate(0, 0, -w / 2)
  g.rotateY(-Math.PI / 2) // shape x (length) -> world z, front = +z
  return g
}

function buildCar(v) {
  const g = new Group()
  const body = new Group()
  const paint = std(v.color, { roughness: 0.28, metalness: 0.35 })
  const W = v.name === 'van' || v.name === 'pickup' ? 2.1 : 1.9
  const baseY = 0.32
  const lower = new Mesh(roundedBox(v.len, v.bodyH, W, 0.22), paint)
  lower.position.y = baseY
  body.add(lower)
  // greenhouse: trapezoid prism
  const cabTop = baseY + v.bodyH
  const cb = v.cabBack
  const cf = v.cabFront
  const sh = new Shape()
  sh.moveTo(cb, 0)
  sh.lineTo(cf, 0)
  sh.lineTo(cf - 0.62, v.cabH)
  sh.lineTo(cb + (v.name === 'van' ? 0.12 : 0.55), v.cabH)
  sh.closePath()
  const cabGeo = new ExtrudeGeometry(sh, { depth: W - 0.24, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 })
  cabGeo.translate(0, 0, -(W - 0.24) / 2)
  cabGeo.rotateY(-Math.PI / 2)
  const cab = new Mesh(cabGeo, paint)
  cab.position.y = cabTop - 0.04
  body.add(cab)
  // glass: same prism, thinner in length, a hair wider so the side windows show
  const gs = new Shape()
  const gi = 0.12
  gs.moveTo(cb + gi, 0.1)
  gs.lineTo(cf - gi * 0.6, 0.1)
  gs.lineTo(cf - 0.62 - gi * 0.2, v.cabH - 0.1)
  gs.lineTo(cb + (v.name === 'van' ? 0.12 : 0.55) + gi * 0.4, v.cabH - 0.1)
  gs.closePath()
  const glassGeo = new ExtrudeGeometry(gs, { depth: W - 0.2, bevelEnabled: false })
  glassGeo.translate(0, 0, -(W - 0.2) / 2)
  glassGeo.rotateY(-Math.PI / 2)
  const glass = new Mesh(glassGeo, GLASS)
  glass.position.y = cabTop - 0.04
  body.add(glass)
  if (v.bed) {
    const bed = new Mesh(new BoxGeometry(W - 0.1, 0.5, 1.9), BLACK)
    bed.position.set(0, cabTop + 0.05, -1.5)
    body.add(bed)
  }
  if (v.stripe) {
    const st = new Mesh(new BoxGeometry(W + 0.03, 0.2, v.len - 0.4), std(v.stripe))
    st.position.y = baseY + v.bodyH * 0.45
    body.add(st)
  }
  // bumpers + grille
  const bump = std('#1b1d23', { roughness: 0.5, metalness: 0.4 })
  for (const s of [-1, 1]) {
    const b = new Mesh(new BoxGeometry(W + 0.05, 0.22, 0.2), bump)
    b.position.set(0, baseY + 0.18, s * (v.len / 2 + 0.02))
    body.add(b)
  }
  // lights
  for (const s of [-1, 1]) {
    const h = new Mesh(new BoxGeometry(0.42, 0.16, 0.05), HEAD)
    h.position.set(s * (W / 2 - 0.34), baseY + v.bodyH * 0.68, v.len / 2 + 0.11)
    body.add(h)
    const t = new Mesh(new BoxGeometry(0.42, 0.14, 0.05), TAIL)
    t.position.set(s * (W / 2 - 0.34), baseY + v.bodyH * 0.7, -v.len / 2 - 0.11)
    body.add(t)
  }
  // roof signs
  if (v.sign === 'taxi') {
    const m = new Mesh(new BoxGeometry(0.8, 0.22, 0.36), neon('#fff2a0', 2.2))
    m.position.set(0, cabTop + v.cabH + 0.1, (cb + cf) / 2 - 0.3)
    body.add(m)
  }
  if (v.sign === 'pizza') {
    const m = new Mesh(new BoxGeometry(1.0, 0.4, 0.3), neon('#ff5a1f', 2.2))
    m.position.set(0, cabTop + v.cabH + 0.2, (cb + cf) / 2 - 0.2)
    body.add(m)
  }
  g.add(bake(body, true))
  // wheels (separate so they can spin)
  const wheels = []
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const w = new Group()
      w.position.set(sx * (W / 2 - 0.1), 0.38, sz * (v.len / 2 - 0.85))
      const tire = new Mesh(wheelGeo, TIRE)
      tire.castShadow = true
      const hub = new Mesh(hubGeo, RIM)
      w.add(tire, hub)
      g.add(w)
      wheels.push(w)
    }
  }
  // headlight beam + pool on the road, lit-up taillight glow
  const beam = new Mesh(new PlaneGeometry(2.8, 9).rotateX(-Math.PI / 2), beamMat)
  beam.position.set(0, 0.07, v.len / 2 + 4.8)
  beam.renderOrder = 3
  g.add(beam)
  const pool = new Mesh(new PlaneGeometry(6, 8).rotateX(-Math.PI / 2), poolMat)
  pool.position.set(0, 0.075, v.len / 2 + 3.6)
  pool.renderOrder = 4
  g.add(pool)
  const tailGlow = new Mesh(new PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), glowMat(poolTex, '#ff2a2a', 0.3, 3))
  tailGlow.position.set(0, 0.07, -v.len / 2 - 0.8)
  tailGlow.renderOrder = 3
  g.add(tailGlow)
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = o.castShadow || false
  })
  return { g, wheels, W, len: v.len, height: baseY + v.bodyH + v.cabH + 0.1 }
}

export function createTraffic(scene) {
  const root = new Group()
  scene.add(root)
  const cars = []
  const rnd = (a, b) => a + Math.random() * (b - a)
  for (let i = 0; i < TRAFFIC.cars; i++) {
    const v = VARIANTS[i % VARIANTS.length]
    const built = buildCar(v)
    const dir = i % 2 === 0 ? 1 : -1 // +1 heads south (+Z) in the -X lane
    const car = {
      ...built,
      v,
      dir,
      x: -dir * LOBBY.road.lane + rnd(-0.35, 0.35),
      z: 0,
      speed: 0,
      cruise: rnd(...TRAFFIC.speed),
      wait: 0,
      honkCooldown: 0,
      whooshed: false,
      hitCooldown: 0,
    }
    car.g.rotation.y = dir > 0 ? 0 : Math.PI
    root.add(car.g)
    cars.push(car)
  }
  const startZ = (dir) => (dir > 0 ? road.zMin - 8 : road.zMax + 8)
  const endZ = (dir) => (dir > 0 ? road.zMax + 12 : road.zMin - 12)
  // Spread the first cars along the road so it is busy from the first frame.
  cars.forEach((c, i) => {
    c.z = road.zMin + ((i + 0.5) / cars.length) * (road.zMax - road.zMin) + rnd(-6, 6)
    c.speed = c.cruise
  })

  let nearest = 99
  return {
    cars,
    // First car overlapping a circle (x,z,r) at height y; returns { car, vz } or null. Jumping clear over
    // a car (feet above its roof) never counts.
    hitTest(x, y, z, r) {
      for (const c of cars) {
        if (c.wait > 0 || c.hitCooldown > 0) continue
        if (y > c.height - 0.1) continue
        if (Math.abs(x - c.x) < c.W / 2 + r && Math.abs(z - c.z) < c.len / 2 + r) return c
      }
      return null
    },
    nearestDistance: () => nearest,
    // `listener` = { x, z } (the player) for horns, whooshes and the engine bed.
    update(dt, t, listener) {
      nearest = 99
      for (const c of cars) {
        c.hitCooldown = Math.max(0, c.hitCooldown - dt)
        if (c.wait > 0) {
          c.wait -= dt
          c.g.visible = false
          if (c.wait <= 0) {
            c.z = startZ(c.dir)
            c.cruise = rnd(...TRAFFIC.speed)
            c.speed = c.cruise
            c.x = -c.dir * LOBBY.road.lane + rnd(-0.35, 0.35)
            c.g.visible = true
            c.whooshed = false
          }
          continue
        }
        // follow the car ahead in the same lane
        let target = c.cruise
        for (const o of cars) {
          if (o === c || o.dir !== c.dir || o.wait > 0) continue
          const gap = (o.z - c.z) * c.dir - (o.len + c.len) / 2
          if (gap > 0 && gap < 14) target = Math.min(target, o.speed * (gap / 14))
        }
        c.speed += (target - c.speed) * (1 - Math.exp(-2.5 * dt))
        c.z += c.dir * c.speed * dt
        c.g.position.set(c.x, 0, c.z)
        for (const w of c.wheels) w.rotation.x += (c.speed * dt) / 0.38 * c.dir
        // tiny body roll so they do not look glued to rails
        c.g.rotation.z = Math.sin(t * 7 + c.x) * 0.004
        if ((endZ(c.dir) - c.z) * c.dir < 0) {
          c.wait = rnd(...TRAFFIC.respawnDelay)
          continue
        }
        if (listener) {
          const dx = listener.x - c.x
          const dzAhead = (listener.z - c.z) * c.dir // + = listener ahead of the car
          const d = Math.hypot(dx, listener.z - c.z)
          nearest = Math.min(nearest, d)
          // honk at someone standing in the lane ahead
          c.honkCooldown -= dt
          if (dzAhead > 3 && dzAhead < 20 && Math.abs(dx) < 2.3 && listener.y < 1.5 && c.honkCooldown <= 0) {
            c.honkCooldown = 3.5 + Math.random() * 2
            sfx.honk(Math.max(-1, Math.min(1, dx / 14)), Math.max(0.3, 1 - d / 40), 0.9 + Math.random() * 0.25)
          }
          // pass-by whoosh when a car goes by close to the listener
          if (!c.whooshed && Math.abs(dzAhead) < 2.5 && Math.abs(dx) < 7) {
            c.whooshed = true
            sfx.whoosh(Math.max(-1, Math.min(1, -dx / 6)), Math.min(1, c.speed / 18))
          }
          if (Math.abs(dzAhead) > 8) c.whooshed = c.whooshed && Math.abs(dzAhead) < 8
        }
      }
      setTraffic(nearest, 16)
    },
  }
}
