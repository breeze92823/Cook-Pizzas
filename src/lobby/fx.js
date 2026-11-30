import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, NormalBlending, Points, ShaderMaterial, SRGBColorSpace } from 'three'
import { paintSoftDot, paintSparkle } from '../textures.js'

// Pooled GPU-point particles, two layers sharing one atlas (soft dot | sparkle):
//  - `glow`  additive: fireflies, sparks, sparkles, light dust
//  - `soft`  normal blending: chimney smoke, steam, dust puffs
// All state lives in typed arrays (no per-frame allocation); sizes are in metres and
// attenuate with distance. `density` (graphics preset) thins out ambient emitters.
const dotShape = 0
const sparkShape = 1

function atlas() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const x = c.getContext('2d')
  x.drawImage(paintSoftDot(64), 0, 0)
  x.drawImage(paintSparkle(64), 64, 0)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const vert = /* glsl */ `
  attribute vec4 aColor;
  attribute float aSize;
  attribute float aShape;
  uniform float uScale;
  varying vec4 vColor;
  varying float vShape;
  void main() {
    vColor = aColor;
    vShape = aShape;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 220.0);
    gl_Position = projectionMatrix * mv;
  }`
const frag = /* glsl */ `
  uniform sampler2D uMap;
  varying vec4 vColor;
  varying float vShape;
  void main() {
    vec2 uv = vec2(gl_PointCoord.x * 0.5 + vShape * 0.5, 1.0 - gl_PointCoord.y);
    vec4 t = texture2D(uMap, uv);
    float a = t.a * vColor.a;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor.rgb * t.rgb, a);
  }`

class Layer {
  constructor(scene, count, additive, map) {
    this.n = count
    this.cursor = 0
    this.pos = new Float32Array(count * 3)
    this.col = new Float32Array(count * 4)
    this.size = new Float32Array(count)
    this.shape = new Float32Array(count)
    this.vel = new Float32Array(count * 3)
    this.life = new Float32Array(count) // remaining
    this.max = new Float32Array(count)
    this.size0 = new Float32Array(count)
    this.grow = new Float32Array(count)
    this.grav = new Float32Array(count)
    this.drag = new Float32Array(count)
    this.wander = new Float32Array(count)
    this.twinkle = new Float32Array(count)
    this.alpha0 = new Float32Array(count)
    this.pos.fill(0, 0, count * 3)
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(35048))
    geo.setAttribute('aColor', new BufferAttribute(this.col, 4).setUsage(35048))
    geo.setAttribute('aSize', new BufferAttribute(this.size, 1).setUsage(35048))
    geo.setAttribute('aShape', new BufferAttribute(this.shape, 1).setUsage(35048))
    this.uniforms = { uMap: { value: map }, uScale: { value: 800 } }
    this.points = new Points(
      geo,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      }),
    )
    this.points.frustumCulled = false
    this.points.renderOrder = additive ? 6 : 5
    scene.add(this.points)
    this.geo = geo
  }

  emit(o) {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.n
    const p = o.pos
    this.pos[i * 3] = p[0]
    this.pos[i * 3 + 1] = p[1]
    this.pos[i * 3 + 2] = p[2]
    const v = o.vel ?? [0, 0, 0]
    this.vel[i * 3] = v[0]
    this.vel[i * 3 + 1] = v[1]
    this.vel[i * 3 + 2] = v[2]
    const life = o.life ?? 1
    this.life[i] = life
    this.max[i] = life
    this.size0[i] = o.size ?? 0.3
    this.grow[i] = o.grow ?? 0
    this.grav[i] = o.gravity ?? 0
    this.drag[i] = o.drag ?? 0
    this.wander[i] = o.wander ?? 0
    this.twinkle[i] = o.twinkle ?? 0
    this.shape[i] = o.shape ?? dotShape
    const c = o.color instanceof Color ? o.color : tmp.set(o.color ?? '#ffffff')
    this.col[i * 4] = c.r
    this.col[i * 4 + 1] = c.g
    this.col[i * 4 + 2] = c.b
    this.alpha0[i] = o.alpha ?? 1
  }

  update(dt) {
    const { pos, vel, life, max, col, size } = this
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) {
        size[i] = 0
        continue
      }
      life[i] -= dt
      const t = 1 - life[i] / max[i] // 0 -> 1 over the life
      const w = this.wander[i]
      if (w) {
        vel[i * 3] += (Math.random() - 0.5) * w * dt
        vel[i * 3 + 1] += (Math.random() - 0.5) * w * dt
        vel[i * 3 + 2] += (Math.random() - 0.5) * w * dt
      }
      vel[i * 3 + 1] += this.grav[i] * dt
      const d = Math.max(0, 1 - this.drag[i] * dt)
      vel[i * 3] *= d
      vel[i * 3 + 1] *= d
      vel[i * 3 + 2] *= d
      pos[i * 3] += vel[i * 3] * dt
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt
      // fade in fast, out slowly
      const fade = Math.min(t * 8, 1) * (1 - t * t)
      const tw = this.twinkle[i] ? 0.6 + 0.4 * Math.sin(t * max[i] * this.twinkle[i] + i) : 1
      col[i * 4 + 3] = this.alpha0[i] * fade * tw
      size[i] = this.size0[i] * (1 + this.grow[i] * t)
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.aColor.needsUpdate = true
    this.geo.attributes.aSize.needsUpdate = true
    this.geo.attributes.aShape.needsUpdate = true
  }
}
const tmp = new Color()

export function createFx(scene, density = 1) {
  const map = atlas()
  const glow = new Layer(scene, Math.round(900 * Math.max(density, 0.5)), true, map)
  const soft = new Layer(scene, 260, false, map)
  const loops = [] // { rate, acc, fn }
  const rnd = (a, b) => a + Math.random() * (b - a)

  const fx = {
    density,
    glow,
    soft,
    rnd,
    DOT: dotShape,
    SPARK: sparkShape,
    // Calls fn(fx) `rate` times a second (ambient emitters scale with density).
    every(rate, fn, ambient = true) {
      loops.push({ rate: ambient ? rate * density : rate, acc: 0, fn })
    },
    // A radial burst: n particles flying out with speed [min,max].
    burst(x, y, z, { n = 20, speed = [2, 6], up = 0, life = [0.4, 0.9], size = [0.2, 0.4], color = '#ffffff', colors = null, gravity = -9, drag = 1.2, shape = sparkShape, layer = 'glow', ring = false, grow = -0.3 } = {}) {
      const L = layer === 'soft' ? soft : glow
      for (let i = 0; i < n; i++) {
        const a = ring ? (i / n) * Math.PI * 2 : Math.random() * Math.PI * 2
        const e = ring ? 0 : Math.random() * 2 - 1
        const s = rnd(speed[0], speed[1])
        const r = Math.sqrt(1 - e * e)
        L.emit({
          pos: [x, y, z],
          vel: [Math.cos(a) * r * s, e * s + up, Math.sin(a) * r * s],
          life: rnd(life[0], life[1]),
          size: rnd(size[0], size[1]),
          color: colors ? colors[i % colors.length] : color,
          gravity,
          drag,
          shape,
          grow,
        })
      }
    },
    update(dt, camera, renderer) {
      const scale = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
      glow.uniforms.uScale.value = soft.uniforms.uScale.value = scale
      for (const l of loops) {
        l.acc += dt * l.rate
        let guard = 6
        while (l.acc >= 1 && guard--) {
          l.acc -= 1
          l.fn(fx)
        }
        if (l.acc > 1) l.acc = 0
      }
      glow.update(dt)
      soft.update(dt)
    },
  }
  return fx
}
