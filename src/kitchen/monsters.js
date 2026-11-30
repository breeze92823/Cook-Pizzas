import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { mulberry32 } from '../textures.js'

// The things that come in at night (night.js drives them). All procedural:
// - Faceless: a tall, thin figure wrapped in crumpled newspaper, a blank head, two eyes that glow blue.
// - Shadow: a crawling knot of black limbs with a wide grin of white teeth. Hates light.
// - Watcher: a huge veiny eye in a cracked fleshy socket with tendrils, set into a wall.
// Each returns { group, ...rig } plus an `animate(dt, t, state)` the director calls.

function canvasTex(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

// Crumpled newspaper: off-white, columns of grey "text", creases and stains.
function paperTex(seed) {
  const r = mulberry32(seed)
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#d8d2c2'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) {
      x.fillStyle = `rgba(${90 + r() * 60},${80 + r() * 50},${60 + r() * 40},${0.05 + r() * 0.08})`
      x.beginPath()
      x.arc(r() * w, r() * h, 6 + r() * 40, 0, 6.3)
      x.fill()
    }
    x.fillStyle = 'rgba(40,36,30,0.55)'
    for (let col = 0; col < 3; col++) {
      for (let y = 14; y < h - 6; y += 7) {
        if (r() < 0.12) continue
        const x0 = 8 + col * 82
        x.fillRect(x0, y, 60 + r() * 12, 2.2)
      }
    }
    x.fillStyle = 'rgba(20,18,14,0.8)'
    x.font = '700 22px serif'
    x.fillText('MISSING', 10 + r() * 60, 30)
    // creases
    for (let i = 0; i < 14; i++) {
      x.strokeStyle = `rgba(${r() < 0.5 ? '255,255,250' : '60,50,40'},${0.25 + r() * 0.3})`
      x.lineWidth = 1 + r() * 2
      x.beginPath()
      x.moveTo(r() * w, r() * h)
      for (let k = 0; k < 3; k++) x.lineTo(r() * w, r() * h)
      x.stroke()
    }
  })
}

// Eye: white sclera, red veins, a black pupil with two highlights and a cold blue rim.
function eyeballTex() {
  return canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = '#f2f0ea'
    x.fillRect(0, 0, w, h)
    const r = mulberry32(7)
    x.strokeStyle = 'rgba(190,30,30,0.55)'
    for (let i = 0; i < 26; i++) {
      x.lineWidth = 0.6 + r() * 1.4
      x.beginPath()
      let px = w * 0.75 + (r() - 0.5) * 30
      let py = r() < 0.5 ? 2 : h - 2
      x.moveTo(px, py)
      for (let k = 0; k < 5; k++) {
        px += (w * 0.25 - px) * 0.2 + (r() - 0.5) * 16
        py += (h / 2 - py) * 0.25 + (r() - 0.5) * 10
        x.lineTo(px, py)
      }
      x.stroke()
    }
    // iris/pupil centred at u = 0.25 (front of a sphere whose seam faces back)
    const cx = w * 0.25
    const cy = h / 2
    const g = x.createRadialGradient(cx, cy, 2, cx, cy, 30)
    g.addColorStop(0, '#000')
    g.addColorStop(0.62, '#050508')
    g.addColorStop(0.8, '#1a4a6a')
    g.addColorStop(1, 'rgba(120,200,255,0)')
    x.fillStyle = g
    x.beginPath()
    x.ellipse(cx, cy, 30, 32, 0, 0, 6.3)
    x.fill()
    x.fillStyle = '#fff'
    x.beginPath()
    x.arc(cx - 7, cy - 8, 4.5, 0, 6.3)
    x.arc(cx + 5, cy - 9, 2.4, 0, 6.3)
    x.fill()
  })
}

let glowTexCache = null
function glowTex() {
  if (glowTexCache) return glowTexCache
  glowTexCache = canvasTex(64, 64, (x, w) => {
    const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, w, w)
  })
  return glowTexCache
}
export function glowSprite(color, size) {
  const s = new Sprite(new SpriteMaterial({ map: glowTex(), color, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false }))
  s.scale.setScalar(size)
  return s
}

// Red "!" bubble over something that noticed you.
export function alertSprite() {
  const t = canvasTex(128, 128, (x) => {
    x.fillStyle = '#ffffff'
    x.beginPath()
    x.arc(64, 64, 60, 0, 6.3)
    x.fill()
    x.fillStyle = '#e8202a'
    x.beginPath()
    x.arc(64, 64, 52, 0, 6.3)
    x.fill()
    x.fillStyle = '#fff'
    x.font = '900 86px Fredoka, "Arial Black", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText('!', 64, 68)
  })
  const s = new Sprite(new SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false, fog: false }))
  s.renderOrder = 10
  s.scale.setScalar(0.55)
  return s
}

const put = (parent, geo, mat, x = 0, y = 0, z = 0) => {
  const m = new Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

// --- Faceless ---------------------------------------------------------------------------------------------
export function buildFaceless() {
  const skin = new MeshStandardMaterial({ color: '#cfccc4', roughness: 0.92, emissive: '#2a3848', emissiveIntensity: 0.55 })
  const skinDark = new MeshStandardMaterial({ color: '#8d897f', roughness: 0.95 })
  const papers = [paperTex(3), paperTex(11), paperTex(29)].map((map) => new MeshStandardMaterial({ map, roughness: 0.95, side: DoubleSide }))
  const r = mulberry32(41)
  const paper = () => papers[Math.floor(r() * papers.length)]
  const g = new Group()
  const body = new Group() // everything above the feet (bobs + leans)
  g.add(body)

  // legs: hip pivot -> thigh -> knee pivot -> shin -> foot
  const legs = []
  for (const s of [-1, 1]) {
    const hip = new Group()
    hip.position.set(s * 0.17, 1.22, 0)
    const thigh = put(hip, new CylinderGeometry(0.075, 0.06, 0.62, 8), skin, 0, -0.31, 0)
    void thigh
    const knee = new Group()
    knee.position.y = -0.62
    hip.add(knee)
    put(knee, new SphereGeometry(0.068, 8, 6), skinDark)
    put(knee, new CylinderGeometry(0.058, 0.045, 0.58, 8), skin, 0, -0.29, 0)
    const foot = put(knee, new BoxGeometry(0.11, 0.06, 0.26), skinDark, 0, -0.6, 0.06)
    void foot
    // newspaper wrapped round the thigh
    for (let i = 0; i < 3; i++) {
      const w = put(hip, new CylinderGeometry(0.095, 0.09, 0.16, 9, 1, true), paper(), 0, -0.1 - i * 0.17, 0)
      w.rotation.set((r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4)
    }
    body.add(hip)
    legs.push({ hip, knee, s })
  }

  // torso: pelvis + long ribcage, wrapped in overlapping paper strips
  put(body, new CylinderGeometry(0.2, 0.17, 0.24, 10), skinDark, 0, 1.28, 0)
  const chest = new Group()
  chest.position.y = 1.4
  body.add(chest)
  put(chest, new CylinderGeometry(0.25, 0.19, 0.78, 10), skin, 0, 0.39, 0)
  for (let i = 0; i < 9; i++) {
    const strip = put(chest, new CylinderGeometry(0.27 - i * 0.004, 0.265, 0.13, 12, 1, true), paper(), 0, 0.06 + i * 0.085, 0)
    strip.rotation.set((r() - 0.5) * 0.35, r() * 6, (r() - 0.5) * 0.3)
  }
  // loose paper scraps hanging off it (they sway)
  const scraps = []
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2
    const sc = new Group()
    sc.position.set(Math.sin(a) * 0.25, 0.1 + r() * 0.6, Math.cos(a) * 0.25)
    sc.rotation.y = a
    const pl = put(sc, new PlaneGeometry(0.14 + r() * 0.1, 0.22 + r() * 0.16), paper(), 0, -0.12, 0.01)
    pl.rotation.x = 0.1
    chest.add(sc)
    scraps.push({ sc, ph: r() * 6 })
  }

  // arms: far too long, hands hanging past the knees
  const arms = []
  for (const s of [-1, 1]) {
    const sh = new Group()
    sh.position.set(s * 0.29, 0.7, 0)
    chest.add(sh)
    put(sh, new SphereGeometry(0.08, 8, 6), skinDark)
    put(sh, new CylinderGeometry(0.055, 0.045, 0.68, 8), skin, 0, -0.34, 0)
    const wrap = put(sh, new CylinderGeometry(0.075, 0.07, 0.22, 9, 1, true), paper(), 0, -0.22, 0)
    wrap.rotation.z = (r() - 0.5) * 0.3
    const el = new Group()
    el.position.y = -0.68
    sh.add(el)
    put(el, new SphereGeometry(0.052, 8, 6), skinDark)
    put(el, new CylinderGeometry(0.044, 0.034, 0.64, 8), skin, 0, -0.32, 0)
    const hand = new Group()
    hand.position.y = -0.66
    el.add(hand)
    put(hand, new BoxGeometry(0.09, 0.12, 0.04), skin, 0, -0.04, 0)
    for (let f = 0; f < 4; f++) {
      const fg = put(hand, new CylinderGeometry(0.011, 0.007, 0.2, 5), skinDark, -0.033 + f * 0.022, -0.19, 0)
      fg.rotation.x = 0.15
    }
    arms.push({ sh, el, hand, s })
  }

  // neck + head: tall, smooth, faceless; eyes sit in shallow pits
  const neck = new Group()
  neck.position.y = 0.8
  chest.add(neck)
  put(neck, new CylinderGeometry(0.05, 0.065, 0.24, 8), skin, 0, 0.12, 0)
  const head = new Group()
  head.position.y = 0.24
  neck.add(head)
  const skull = put(head, new SphereGeometry(0.2, 20, 16), skin, 0, 0.2, 0)
  skull.scale.set(0.92, 1.32, 0.98)
  // a paper hood draped over the back of the head
  const hood = put(head, new SphereGeometry(0.215, 16, 12, Math.PI * 0.62, Math.PI * 1.76, 0, Math.PI * 0.62), paper(), 0, 0.22, -0.01)
  hood.scale.set(0.98, 1.36, 1.02)
  const eyeMat = new MeshStandardMaterial({ map: eyeballTex(), roughness: 0.25, emissive: '#7ccaff', emissiveIntensity: 0.25 })
  const eyes = []
  for (const s of [-1, 1]) {
    const pit = put(head, new CircleGeometry(0.055, 14), new MeshBasicMaterial({ color: '#2a2622' }), s * 0.07, 0.25, 0.188)
    pit.rotation.y = s * 0.2
    const e = put(head, new SphereGeometry(0.042, 16, 12), eyeMat, s * 0.07, 0.25, 0.165)
    e.rotation.y = -Math.PI / 2 // texture's pupil (u = 0.25) faces +Z
    const glow = glowSprite('#6cc8ff', 0.34)
    glow.position.set(s * 0.07, 0.25, 0.22)
    head.add(glow)
    eyes.push({ e, glow })
  }
  const eyeLight = new PointLight('#59b8ff', 9, 6, 1.6)
  eyeLight.position.set(0, 0.1, 0.55)
  head.add(eyeLight)

  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  let phase = 0
  let crouch = 0
  return {
    group: g,
    head,
    eyes,
    eyeLight,
    headHeight: 2.37, // world y of the eyes when standing
    // speed m/s; mode: 'walk' | 'stand' | 'peek' | 'reach' | 'scare'
    animate(dt, t, speed, mode = 'walk') {
      phase += dt * (1.2 + speed * 1.55)
      const w = Math.min(1, speed / 2)
      const sw = Math.sin(phase)
      for (const L of legs) {
        const k = L.s > 0 ? sw : -sw
        L.hip.rotation.x = k * 0.55 * w
        L.knee.rotation.x = Math.max(0, -Math.cos(phase + (L.s > 0 ? 0 : Math.PI))) * 0.9 * w + 0.05
      }
      const peek = mode === 'peek' ? 1 : 0
      crouch += (peek - crouch) * Math.min(1, dt * 3)
      body.position.y = Math.abs(Math.cos(phase)) * 0.06 * w - crouch * 0.92
      if (crouch > 0.01) {
        // squat down to the locker vents: thighs forward, shins back
        for (const L of legs) {
          L.hip.rotation.x = L.hip.rotation.x * (1 - crouch) - crouch * 1.15
          L.knee.rotation.x = L.knee.rotation.x * (1 - crouch) + crouch * 1.9
        }
      }
      const reach = mode === 'reach' || mode === 'scare' ? 1 : 0
      chest.rotation.x = 0.12 + crouch * 0.18 + Math.sin(t * 0.9) * 0.02
      for (const A of arms) {
        const k = A.s > 0 ? -sw : sw
        const dangle = k * 0.35 * w + Math.sin(t * 1.3 + A.s) * 0.04
        A.sh.rotation.x = reach ? -1.35 + Math.sin(t * 17 + A.s) * 0.05 : dangle - peek * 0.5
        A.sh.rotation.z = A.s * (0.08 + reach * 0.1)
        A.el.rotation.x = reach ? -0.25 : -0.12 - peek * 0.3
      }
      for (const S of scraps) S.sc.rotation.x = Math.sin(t * 2.3 + S.ph) * 0.25 + speed * 0.08
      // the head: slow tilt, with sudden twitches
      const tw = Math.sin(t * 13.7) > 0.96 ? Math.sin(t * 61) * 0.25 : 0
      head.rotation.z = Math.sin(t * 0.7) * 0.18 + tw + peek * 0.35
      head.rotation.x = -crouch * 0.1 + (mode === 'scare' ? Math.sin(t * 40) * 0.08 : 0)
      neck.rotation.y = mode === 'scare' ? Math.sin(t * 33) * 0.06 : 0
      const blink = (Math.sin(t * 0.83) > 0.985 ? 0.1 : 1) * (mode === 'scare' ? 1.6 : 1)
      for (const E of eyes) {
        E.e.scale.set(1, blink, 1).multiplyScalar(mode === 'scare' ? 1.5 : 1)
        E.glow.material.opacity = 0.7 + Math.sin(t * 9 + E.e.position.x * 30) * 0.2
      }
      // close up (peeking into a locker / in your face) it would blow the picture out
      eyeLight.intensity = (mode === 'peek' || mode === 'scare' ? 0.5 : 8) * (1 + Math.sin(t * 7) * 0.18)
    },
  }
}

// --- Shadow -----------------------------------------------------------------------------------------------------
export function buildShadow() {
  const black = new MeshStandardMaterial({ color: '#060508', roughness: 0.32, metalness: 0.25 })
  const ink = new MeshStandardMaterial({ color: '#0d0a12', roughness: 0.75 })
  const tooth = new MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.3, emissive: '#3a3a3a', emissiveIntensity: 0.4 })
  const gum = new MeshBasicMaterial({ color: '#160105' })
  const r = mulberry32(77)
  const g = new Group()
  const body = new Group()
  g.add(body)
  const blobs = []
  for (let i = 0; i < 11; i++) {
    const b = put(body, new SphereGeometry(0.22 + r() * 0.2, 14, 10), i % 3 ? black : ink, (r() - 0.5) * 0.7, 0.32 + r() * 0.25, (r() - 0.5) * 0.8 - 0.1)
    b.scale.set(1, 0.7 + r() * 0.3, 1.1)
    blobs.push({ b, ph: r() * 6, s: b.scale.clone() })
  }
  // spiky fur: thin cones bristling out of the body
  for (let i = 0; i < 26; i++) {
    const c = put(body, new ConeGeometry(0.035, 0.28 + r() * 0.25, 5), black)
    const a = r() * Math.PI * 2
    const e = r() * 1.2
    c.position.set(Math.cos(a) * 0.38, 0.45 + Math.sin(e) * 0.2, Math.sin(a) * 0.42 - 0.1)
    c.lookAt(c.position.x * 3, c.position.y + 1.2, c.position.z * 3)
    c.rotateX(Math.PI / 2)
  }
  // the grin: a wide dark mouth on the front, two arcs of teeth
  const mouth = new Group()
  mouth.position.set(0, 0.4, 0.42)
  body.add(mouth)
  const gap = put(mouth, new SphereGeometry(0.26, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), gum, 0, 0, -0.04)
  gap.rotation.x = Math.PI / 2
  gap.scale.set(1.25, 1, 0.55)
  const upper = new Group()
  const lower = new Group()
  mouth.add(upper, lower)
  const toothG = new ConeGeometry(0.028, 0.11, 6)
  for (let i = 0; i < 15; i++) {
    const a = -1.25 + (i / 14) * 2.5
    const tu = put(upper, toothG, tooth, Math.sin(a) * 0.3, 0.02 - Math.cos(a) * 0.02, Math.cos(a) * 0.06)
    tu.rotation.x = Math.PI
    tu.scale.y = 0.8 + r() * 0.6
    const tl = put(lower, toothG, tooth, Math.sin(a) * 0.27, -0.05 + Math.cos(a) * 0.015, Math.cos(a) * 0.05)
    tl.scale.y = 0.7 + r() * 0.5
  }
  // two pin-prick eyes over the grin
  const pin = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
  for (const s of [-1, 1]) put(body, new SphereGeometry(0.022, 8, 6), pin, s * 0.13, 0.66, 0.36)

  // legs: eight spindly limbs (two segments each) that skitter
  const legs = []
  for (let i = 0; i < 8; i++) {
    const s = i < 4 ? -1 : 1
    const k = i % 4
    const root = new Group()
    root.position.set(s * 0.32, 0.42, 0.3 - k * 0.22)
    root.rotation.y = s * (Math.PI / 2) + (k - 1.5) * 0.35 * -s
    body.add(root)
    const upperL = put(root, new CylinderGeometry(0.03, 0.022, 0.55, 6), black, 0, 0, 0.27)
    upperL.rotation.x = Math.PI / 2
    const knee = new Group()
    knee.position.z = 0.55
    root.add(knee)
    const lowerL = put(knee, new CylinderGeometry(0.022, 0.006, 0.62, 6), black, 0, -0.29, 0.06)
    lowerL.rotation.x = 0.2
    legs.push({ root, knee, ph: (k % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0) + k * 0.3 })
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  const bang = alertSprite()
  bang.position.set(0, 1.45, 0)
  bang.visible = false
  g.add(bang)
  let phase = 0
  return {
    group: g,
    bang,
    mouth,
    mouthHeight: 0.4,
    // speed m/s; open 0..1 (jaw); alert 0..1 (bristles up)
    animate(dt, t, speed, open = 0, alert = 0) {
      phase += dt * (3 + speed * 7)
      for (const L of legs) {
        const p = phase + L.ph
        L.root.rotation.x = -0.35 + Math.sin(p) * 0.35 * Math.min(1, speed + 0.15)
        L.knee.rotation.x = 0.9 + Math.cos(p) * 0.4 + alert * 0.2
      }
      body.position.y = Math.abs(Math.sin(phase)) * 0.04 + alert * 0.12
      body.rotation.z = Math.sin(phase * 0.5) * 0.06
      for (const B of blobs) {
        const k = 1 + Math.sin(t * 3 + B.ph) * 0.07 + alert * 0.12
        B.b.scale.set(B.s.x * k, B.s.y * (2 - k), B.s.z * k)
      }
      upper.position.y = open * 0.07
      lower.position.y = -open * 0.12 + Math.sin(t * 9) * 0.008
      mouth.scale.setScalar(1 + open * 0.35)
    },
  }
}

// --- Watcher ----------------------------------------------------------------------------------------------------
function fleshTex() {
  const r = mulberry32(5)
  return canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = '#8f8a84'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 900; i++) {
      const v = 60 + r() * 140
      x.fillStyle = `rgba(${v},${v * 0.95},${v * 0.9},0.35)`
      x.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4)
    }
    x.strokeStyle = 'rgba(25,18,16,0.85)'
    for (let i = 0; i < 70; i++) {
      x.lineWidth = 0.6 + r() * 1.6
      x.beginPath()
      let px = r() * w
      let py = r() * h
      x.moveTo(px, py)
      for (let k = 0; k < 4; k++) {
        px += (r() - 0.5) * 30
        py += (r() - 0.5) * 22
        x.lineTo(px, py)
      }
      x.stroke()
    }
  })
}
function scleraTex() {
  const r = mulberry32(9)
  return canvasTex(512, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#a49a90')
    g.addColorStop(0.25, '#e8e2d6')
    g.addColorStop(0.5, '#a49a90')
    g.addColorStop(1, '#7a7068')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.strokeStyle = 'rgba(150,14,20,0.75)'
    for (let i = 0; i < 80; i++) {
      x.lineWidth = 0.5 + r() * 2.2
      x.beginPath()
      let px = w * 0.25 + (r() < 0.5 ? -1 : 1) * (60 + r() * 80)
      let py = r() * h
      x.moveTo(px, py)
      for (let k = 0; k < 6; k++) {
        px += (w * 0.25 - px) * 0.18 + (r() - 0.5) * 18
        py += (h / 2 - py) * 0.15 + (r() - 0.5) * 14
        x.lineTo(px, py)
      }
      x.stroke()
    }
    // iris: a dark cracked ring around the pupil (u = 0.25)
    const cx = w * 0.25
    const cy = h / 2
    const ig = x.createRadialGradient(cx, cy, 10, cx, cy, 58)
    ig.addColorStop(0, '#000')
    ig.addColorStop(0.45, '#14100c')
    ig.addColorStop(0.75, '#4a3a2c')
    ig.addColorStop(0.92, '#2a1a12')
    ig.addColorStop(1, 'rgba(40,20,10,0)')
    x.fillStyle = ig
    x.beginPath()
    x.ellipse(cx, cy, 58, 60, 0, 0, 6.3)
    x.fill()
    x.strokeStyle = 'rgba(200,180,150,0.4)'
    for (let i = 0; i < 40; i++) {
      const a = r() * 6.3
      x.lineWidth = 0.8
      x.beginPath()
      x.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 25)
      x.lineTo(cx + Math.cos(a + (r() - 0.5) * 0.3) * (44 + r() * 12), cy + Math.sin(a) * (45 + r() * 12))
      x.stroke()
    }
  })
}

export function buildWatcher() {
  const flesh = new MeshStandardMaterial({ map: fleshTex(), roughness: 0.85, color: '#c9c2ba' })
  const dark = new MeshStandardMaterial({ color: '#1a1414', roughness: 0.6 })
  const sclera = new MeshStandardMaterial({ map: scleraTex(), roughness: 0.18, metalness: 0.05 })
  const pupilMat = new MeshBasicMaterial({ color: '#000000' })
  const wet = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.12 })
  const g = new Group()
  const R = 0.95
  // socket: a lumpy cracked ring of flesh
  const ring = new Mesh(new TorusGeometry(R * 1.05, R * 0.38, 18, 40), flesh)
  {
    const p = ring.geometry.attributes.position
    const v = new Vector3()
    const r = mulberry32(13)
    const bumps = Array.from({ length: 10 }, () => [r() * 6.3, 0.05 + r() * 0.1])
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      const a = Math.atan2(v.y, v.x)
      let k = 1
      for (const [ba, bh] of bumps) k += Math.max(0, Math.cos(a - ba)) ** 8 * bh * 3
      v.multiplyScalar(k * 0.97 + 0.03)
      p.setXYZ(i, v.x, v.y, v.z)
    }
    ring.geometry.computeVertexNormals()
  }
  g.add(ring)
  // a dark hollow behind the eye (so the socket reads as deep)
  put(g, new CircleGeometry(R * 1.2, 32), dark, 0, 0, -0.35)
  // the eyeball: looks at you
  const ball = new Group()
  g.add(ball)
  const eye = new Mesh(new SphereGeometry(R, 40, 28), sclera)
  eye.rotation.y = -Math.PI / 2
  ball.add(eye)
  const pupil = put(ball, new CircleGeometry(R * 0.2, 28), pupilMat, 0, 0, R * 0.985)
  ball.add(new Mesh(new SphereGeometry(R * 1.02, 32, 24), wet))
  // lids: two shells that close over it
  const lids = []
  for (const s of [1, -1]) {
    const lid = new Mesh(new SphereGeometry(R * 1.07, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), flesh)
    lid.rotation.x = s > 0 ? -0.2 : Math.PI + 0.2
    const piv = new Group()
    piv.add(lid)
    g.add(piv)
    lids.push({ piv, s })
  }
  // tendrils: chains of tapering segments radiating out
  const tendrils = []
  const r = mulberry32(23)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4
    const root = new Group()
    root.position.set(Math.cos(a) * R * 1.25, Math.sin(a) * R * 1.25, -0.2)
    root.rotation.z = a - Math.PI / 2
    g.add(root)
    const segs = []
    let parent = root
    const n = 7
    for (let k = 0; k < n; k++) {
      const len = 0.38 - k * 0.025
      const rad = 0.09 * (1 - k / (n + 1))
      const sg = new Group()
      sg.position.y = k === 0 ? 0 : 0.36 - (k - 1) * 0.025
      parent.add(sg)
      put(sg, new CylinderGeometry(rad * 0.8, rad, len, 7), k % 2 ? dark : flesh, 0, len / 2, 0)
      segs.push(sg)
      parent = sg
    }
    tendrils.push({ root, segs, ph: r() * 6, bend: (r() - 0.5) * 0.5 })
  }
  // a cold glint so it reads in the dark
  const glint = new PointLight('#ffe8d8', 3, 6, 2)
  glint.position.set(0, 0.4, 1.6)
  g.add(glint)
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false
  })
  const tmp = new Vector3()
  return {
    group: g,
    ball,
    radius: R,
    // open 0..1 (lids + tendrils grow), look: world point the eye stares at, dilate 0..1
    animate(dt, t, open, look, dilate = 0) {
      // lids part from the middle: each shell rotates away
      lids[0].piv.rotation.x = -(open * 1.2)
      lids[1].piv.rotation.x = open * 1.2
      if (look) {
        tmp.copy(look)
        g.worldToLocal(tmp)
        tmp.normalize()
        const yaw = Math.atan2(tmp.x, tmp.z)
        const pitch = -Math.asin(Math.max(-1, Math.min(1, tmp.y)))
        ball.rotation.y += (Math.max(-0.7, Math.min(0.7, yaw)) - ball.rotation.y) * Math.min(1, dt * 6)
        ball.rotation.x += (Math.max(-0.6, Math.min(0.6, pitch)) - ball.rotation.x) * Math.min(1, dt * 6)
      }
      // saccades
      if (Math.sin(t * 2.7) > 0.97) ball.rotation.y += Math.sin(t * 50) * 0.03
      pupil.scale.setScalar(0.8 + dilate * 1.5 + Math.sin(t * 5) * 0.05)
      for (const T of tendrils) {
        T.root.scale.setScalar(Math.max(0.001, open))
        T.segs.forEach((s, k) => {
          s.rotation.z = T.bend + Math.sin(t * 2.2 + T.ph + k * 0.7) * 0.22
          s.rotation.x = Math.cos(t * 1.7 + T.ph + k * 0.5) * 0.15 + 0.08
        })
      }
      ring.scale.setScalar(1 + Math.sin(t * 2.1) * 0.02)
      glint.intensity = 2 + open * 2
    },
  }
}
