import { BackSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { KITCHEN } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { mulberry32 } from '../textures.js'
import { doughGeometry, materials } from './models.js'

// The dough pile: a heap of lumpy balls (two InstancedMeshes, plain + golden) resting on a sloped
// ramp collider the player can climb. A grabbed ball disappears and, after KITCHEN.refill seconds,
// a new one tumbles out of the ceiling chute and bounces back into its place.
export function buildPile(root, { goldenChance = () => KITCHEN.goldenChance } = {}) {
  const K = KITCHEN
  const P = K.pile
  const O = K.origin
  const m = materials()
  const rand = mulberry32(2024)

  // Ramp: top plane rises from y0 at the front edge (z1) toward the back wall.
  const y0 = 0.28
  const slope = (P.high - y0) / (P.z1 - P.z0 - 0.4)
  const rampY = (z) => y0 + (P.z1 - z) * slope
  const a = Math.atan(slope)
  const hx = (P.x1 - P.x0) / 2
  const hy = 1
  const hz = 6
  const zMid = (P.z0 + P.z1) / 2
  const cx = (P.x0 + P.x1) / 2
  // normal of the ramp's top face (rises toward -Z)
  const n = new Vector3(0, Math.cos(a), Math.sin(a))
  const top = new Vector3(cx, rampY(zMid) - 0.18, zMid)
  const centre = top.clone().addScaledVector(n, -hy)
  addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x: centre.x + O.x, y: centre.y, z: centre.z + O.z }, { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }, { friction: 1 })

  // Ball layout: a jittered grid on the slope, two layers deep, plus a few strays on the floor.
  const balls = [] // { x, y, z, r, q: Quaternion, golden, state: 'on'|'gone'|'falling', t }
  const step = 0.6
  for (let x = P.x0 + 0.35; x < P.x1 - 0.2; x += step)
    for (let z = P.z0 + 0.35; z < P.z1; z += step) {
      const jx = x + (rand() - 0.5) * 0.28
      const jz = z + (rand() - 0.5) * 0.28
      const bump = Math.sin(jx * 1.7) * 0.1 + Math.cos(jz * 2.1) * 0.08
      const surf = rampY(jz) + bump
      for (const depth of [0, 0.5]) {
        const y = surf - depth
        if (y < 0.24) continue
        const r = 0.3 + rand() * 0.12
        balls.push({ x: jx, y, z: jz, r, rot: [rand() * 6.28, rand() * 6.28, rand() * 6.28], golden: depth === 0 && rand() < K.goldenChance, state: 'on', t: 0, top: depth === 0 })
      }
    }
  for (let i = 0; i < 10; i++) {
    const r = 0.3 + rand() * 0.08
    balls.push({ x: P.x0 + 0.8 + rand() * (P.x1 - P.x0 - 1.6), y: r * 0.62, z: P.z1 + 0.15 + rand() * 0.5, r, rot: [0, rand() * 6.28, 0], golden: false, state: 'on', t: 0, top: true })
  }
  const geo = doughGeometry(2, 11)
  const plain = new InstancedMesh(geo, m.pileDough, balls.length)
  const gold = new InstancedMesh(geo, m.golden, balls.length)
  for (const im of [plain, gold]) {
    im.castShadow = true
    im.receiveShadow = true
    root.add(im)
  }
  const o = new Object3D()
  const zero = new Matrix4().makeScale(0, 0, 0)
  function write(i, scale = 1, y = null) {
    const b = balls[i]
    o.position.set(b.x, y ?? b.y, b.z)
    o.rotation.set(b.rot[0], b.rot[1], b.rot[2])
    o.scale.setScalar(b.r * scale)
    o.updateMatrix()
    const show = b.state !== 'gone'
    plain.setMatrixAt(i, show && !b.golden ? o.matrix : zero)
    gold.setMatrixAt(i, show && b.golden ? o.matrix : zero)
    plain.instanceMatrix.needsUpdate = true
    gold.instanceMatrix.needsUpdate = true
  }
  for (let i = 0; i < balls.length; i++) write(i)
  plain.computeBoundingSphere()
  gold.computeBoundingSphere()

  // White outline on the ball you would grab.
  const outline = new Mesh(geo, new MeshBasicMaterial({ color: '#ffffff', side: BackSide, transparent: true, opacity: 0.95 }))
  outline.visible = false
  root.add(outline)

  const chute = new Vector3(-11, K.wallHeight - 1.3, -11)
  const v = new Vector3()
  const w = new Vector3()

  return {
    balls,
    count: balls.length,
    // Index of the ball best matching an aim ray (local space), within reach of the player; -1 if none.
    pick(eye, dir, reach, feet) {
      let best = -1
      let bestScore = Infinity
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        if (b.state !== 'on' || !b.top) continue
        const dx = b.x - feet.x
        const dz = b.z - feet.z
        if (dx * dx + dz * dz > reach * reach) continue
        v.set(b.x - eye.x, b.y - eye.y, b.z - eye.z)
        const t = v.dot(dir)
        if (t < 0) continue
        w.copy(dir).multiplyScalar(t)
        const perp = v.distanceTo(w)
        const score = perp + t * 0.06 - (b.golden ? 0.25 : 0)
        if (score < bestScore) {
          bestScore = score
          best = i
        }
      }
      return best
    },
    highlight(i) {
      if (i < 0) {
        outline.visible = false
        return
      }
      const b = balls[i]
      outline.visible = true
      outline.position.set(b.x, b.y, b.z)
      outline.rotation.set(b.rot[0], b.rot[1], b.rot[2])
      outline.scale.setScalar(b.r * 1.09)
    },
    // Local position of ball i.
    position(i, out) {
      const b = balls[i]
      return out.set(b.x, b.y, b.z)
    },
    take(i) {
      const b = balls[i]
      b.state = 'gone'
      b.t = 0
      write(i)
      return b.golden
    },
    frontCentre: new Vector3((P.x0 + P.x1) / 2, 0.9, P.z1 - 0.6),
    // Pile footprint test (local x/z).
    contains(x, z, pad = 0) {
      return x > P.x0 - pad && x < P.x1 + pad && z > P.z0 - pad && z < P.z1 + pad
    },
    update(dt, onLand) {
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        if (b.state === 'gone') {
          b.t += dt
          if (b.t >= K.refill) {
            b.state = 'falling'
            b.t = 0
            b.golden = b.top && Math.random() < goldenChance()
          }
        } else if (b.state === 'falling') {
          b.t += dt
          const dur = 0.85
          const k = Math.min(1, b.t / dur)
          // drop from the chute along an arc, then two little bounces
          let y
          let x
          let z
          if (k < 0.7) {
            const u = k / 0.7
            x = chute.x + (b.x - chute.x) * u
            z = chute.z + (b.z - chute.z) * u
            y = chute.y + (b.y - chute.y) * u * u + Math.sin(u * Math.PI) * 0.5
          } else {
            const u = (k - 0.7) / 0.3
            x = b.x
            z = b.z
            y = b.y + Math.abs(Math.sin(u * Math.PI * 2)) * 0.22 * (1 - u)
          }
          o.position.set(x, y, z)
          o.rotation.set(b.rot[0] + k * 6, b.rot[1], b.rot[2])
          o.scale.setScalar(b.r * (k < 0.7 ? 1 : 1 + Math.sin(((k - 0.7) / 0.3) * Math.PI * 2) * 0.08))
          o.updateMatrix()
          plain.setMatrixAt(i, !b.golden ? o.matrix : zero)
          gold.setMatrixAt(i, b.golden ? o.matrix : zero)
          plain.instanceMatrix.needsUpdate = true
          gold.instanceMatrix.needsUpdate = true
          if (k >= 1) {
            b.state = 'on'
            write(i)
            onLand?.(b)
          }
        }
      }
    },
  }
}
