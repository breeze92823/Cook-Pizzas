import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from 'three'
import { mulberry32 } from '../textures.js'

// Shared lobby helpers: procedural textures, world-scaled UVs, decal materials
// (polygon offset against z-fighting) and glossy pill billboards.

const cv = (w, h = w) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function tex(canvas, { srgb = true, repeat = [1, 1], aniso = 8 } = {}) {
  const t = new CanvasTexture(canvas)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = aniso
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}

// --- Layered ground: decals share a plane with what is under them, so they get a
// polygon offset (stronger the higher the layer) on top of a small y step. ---------
export function decalMat(opts = {}, layer = 1) {
  return new MeshStandardMaterial({
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2 * layer,
    polygonOffsetUnits: -2 * layer,
    ...opts,
  })
}
export function glowMat(map, color = '#ffffff', opacity = 1, layer = 3) {
  return new MeshBasicMaterial({
    map,
    color,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2 * layer,
    polygonOffsetUnits: -2 * layer,
    side: DoubleSide,
    fog: true,
  })
}

// BoxGeometry whose UVs run in metres / tile, so one repeating texture keeps its scale
// on every face of every box (and boxes with the same material can be baked together).
export function boxGeo(w, h, d, tile = 1, origin = null) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] // +x -x +y -y +z -z
  const ox = origin?.[0] ?? 0
  const oy = origin?.[1] ?? 0
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile + ox, (uv.getY(i) * dims[f][1]) / tile + oy)
    }
  }
  return g
}

// --- Painters ---------------------------------------------------------------------
// Road tile: 14 m wide x 22 m long. Dark asphalt, speckle, a dashed yellow centre line
// and solid white edge lines.
export function paintAsphalt() {
  const W = 512
  const H = 512
  const rand = mulberry32(31)
  const c = cv(W, H)
  const b = cv(W, H)
  const x = c.getContext('2d')
  const y = b.getContext('2d')
  x.fillStyle = '#2b303d'
  x.fillRect(0, 0, W, H)
  y.fillStyle = '#808080'
  y.fillRect(0, 0, W, H)
  for (let i = 0; i < 9000; i++) {
    const px = rand() * W
    const py = rand() * H
    const l = 30 + rand() * 40
    x.fillStyle = `rgba(${l + 10},${l + 12},${l + 24},${0.25 + rand() * 0.3})`
    x.fillRect(px, py, 1 + rand() * 2, 1 + rand() * 2)
    const g = 90 + rand() * 90
    y.fillStyle = `rgb(${g},${g},${g})`
    y.fillRect(px, py, 2, 2)
  }
  for (let i = 0; i < 14; i++) { // tar patches
    x.fillStyle = `rgba(10,12,20,${0.12 + rand() * 0.12})`
    x.beginPath()
    x.ellipse(rand() * W, rand() * H, 20 + rand() * 50, 6 + rand() * 20, rand() * 3, 0, 7)
    x.fill()
  }
  const mx = (m) => (m / 14) * W // metres across -> px
  const my = (m) => (m / 22) * H
  x.fillStyle = '#e9c61e'
  for (let k = 0; k < 4; k++) x.fillRect(mx(7) - mx(0.14), my(k * 5.5 + 1.4), mx(0.28), my(2.6))
  x.fillStyle = 'rgba(225,230,240,0.85)'
  x.fillRect(mx(0.35), 0, mx(0.2), H)
  x.fillRect(mx(13.45), 0, mx(0.2), H)
  // worn lines: knock the paint back a little
  for (let i = 0; i < 400; i++) {
    x.fillStyle = `rgba(43,48,61,${0.3 + rand() * 0.4})`
    x.fillRect(rand() * W, rand() * H, 2 + rand() * 4, 2 + rand() * 6)
  }
  return { color: c, bump: b }
}

export function paintBrick(size = 512, seed = 5) {
  const rand = mulberry32(seed)
  const c = cv(size)
  const b = cv(size)
  const x = c.getContext('2d')
  const y = b.getContext('2d')
  x.fillStyle = '#9b8f86'
  x.fillRect(0, 0, size, size)
  y.fillStyle = '#202020'
  y.fillRect(0, 0, size, size)
  const rows = 16
  const cols = 8
  const bh = size / rows
  const bw = size / cols
  for (let r = 0; r < rows; r++) {
    for (let k = -1; k < cols; k++) {
      const px = k * bw + (r % 2 ? bw / 2 : 0)
      const hue = 10 + rand() * 12
      const sat = 45 + rand() * 20
      const lig = 30 + rand() * 14
      x.fillStyle = `hsl(${hue},${sat}%,${lig}%)`
      x.fillRect(px + 2, r * bh + 2, bw - 4, bh - 4)
      y.fillStyle = `rgb(${150 + rand() * 90},${150 + rand() * 90},${150 + rand() * 90})`
      y.fillRect(px + 2, r * bh + 2, bw - 4, bh - 4)
      if (rand() < 0.12) {
        x.fillStyle = 'rgba(0,0,0,0.18)'
        x.fillRect(px + 2, r * bh + 2, bw - 4, bh - 4)
      }
    }
  }
  return { color: c, bump: b }
}

export function paintHazard() {
  const c = cv(128, 64)
  const x = c.getContext('2d')
  x.fillStyle = '#f2c617'
  x.fillRect(0, 0, 128, 64)
  x.fillStyle = '#17181c'
  for (let i = -2; i < 8; i++) {
    x.beginPath()
    x.moveTo(i * 24, 0)
    x.lineTo(i * 24 + 12, 0)
    x.lineTo(i * 24 + 12 - 64, 64)
    x.lineTo(i * 24 - 64, 64)
    x.fill()
  }
  return c
}

// Chain-link: a diamond mesh on a transparent canvas (alpha-tested on the fence).
export function paintChainLink() {
  const S = 128
  const c = cv(S)
  const x = c.getContext('2d')
  x.strokeStyle = '#9aa3ad'
  x.lineWidth = 3
  const n = 4
  const step = S / n
  for (let i = -n; i <= n * 2; i++) {
    x.beginPath()
    x.moveTo(i * step, 0)
    x.lineTo(i * step + S, S)
    x.moveTo(i * step + S, 0)
    x.lineTo(i * step, S)
    x.stroke()
  }
  return c
}

export function paintStone(seed = 12) {
  const rand = mulberry32(seed)
  const S = 256
  const c = cv(S)
  const x = c.getContext('2d')
  x.fillStyle = '#5c6068'
  x.fillRect(0, 0, S, S)
  for (let r = 0; r < 6; r++) {
    let px = -(rand() * 40)
    while (px < S) {
      const w = 36 + rand() * 40
      const l = 38 + rand() * 14
      x.fillStyle = `hsl(220,6%,${l}%)`
      x.fillRect(px + 2, r * 42 + 2, w - 4, 38)
      px += w
    }
  }
  return c
}

export function paintSoftGlow(size = 128) {
  const c = cv(size)
  const x = c.getContext('2d')
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.3, 'rgba(255,255,255,0.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, size, size)
  return c
}

// Vertical fade (bright at the bottom): light beams and lamp cones.
export function paintBeam(w = 64, h = 256) {
  const c = cv(w, h)
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(1, 'rgba(255,255,255,0.9)')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  const gx = x.createLinearGradient(0, 0, w, 0)
  gx.addColorStop(0, 'rgba(0,0,0,1)')
  gx.addColorStop(0.5, 'rgba(0,0,0,0)')
  gx.addColorStop(1, 'rgba(0,0,0,1)')
  x.globalCompositeOperation = 'destination-out'
  x.fillStyle = gx
  x.fillRect(0, 0, w, h)
  return c
}

// Rounded square outline with L-shaped corner brackets: the pad frame.
export function paintPad(color) {
  const S = 256
  const c = cv(S)
  const x = c.getContext('2d')
  const g = x.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S * 0.72)
  g.addColorStop(0, 'rgba(255,255,255,0.1)')
  g.addColorStop(1, color)
  x.fillStyle = g
  x.fillRect(0, 0, S, S)
  x.strokeStyle = '#ffffff'
  x.lineWidth = 7
  x.lineCap = 'round'
  const m = 26
  const L = 54
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const ox = sx > 0 ? m : S - m
    const oy = sy > 0 ? m : S - m
    x.beginPath()
    x.moveTo(ox + sx * L, oy)
    x.lineTo(ox, oy)
    x.lineTo(ox, oy + sy * L)
    x.stroke()
  }
  return c
}

// --- Pill billboards ------------------------------------------------------------------
const ROUND = (x, X, y, w, h, r) => {
  x.beginPath()
  x.moveTo(X + r, y)
  x.arcTo(X + w, y, X + w, y + h, r)
  x.arcTo(X + w, y + h, X, y + h, r)
  x.arcTo(X, y + h, X, y, r)
  x.arcTo(X, y, X + w, y, r)
  x.closePath()
}

// A glossy rounded sign with outlined text (the 1/2 22s, Picking..., PLAY, LUCKY CHEST pills).
// `scheme` = { top, bottom, border, text, stroke }. Returns { sprite, set(text, scheme?) }.
export function pillSign(text, scheme, { width = 3.6, aspect = 0.36, icon = null, font = 700 } = {}) {
  const W = 512
  const H = Math.round(W * aspect)
  const c = cv(W, H)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  let cur = { text: null, scheme: null }
  const draw = (txt, sch) => {
    const x = c.getContext('2d')
    x.clearRect(0, 0, W, H)
    const pad = 6
    const r = H * 0.34
    const g = x.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, sch.top)
    g.addColorStop(1, sch.bottom)
    ROUND(x, pad, pad, H * 0 + W - pad * 2, H - pad * 2, r)
    x.fillStyle = sch.border
    x.fill()
    ROUND(x, pad + 7, pad + 5, W - pad * 2 - 14, H - pad * 2 - 14, r * 0.8)
    x.fillStyle = g
    x.fill()
    // gloss
    ROUND(x, pad + 14, pad + 9, W - pad * 2 - 28, (H - pad * 2) * 0.38, r * 0.5)
    x.fillStyle = 'rgba(255,255,255,0.22)'
    x.fill()
    const iconW = icon ? H * 0.62 : 0
    if (icon) icon(x, pad + 14 + iconW / 2, H / 2, H * 0.62)
    let size = H * 0.62
    x.font = `${font} ${size}px Fredoka, "Arial Black", sans-serif`
    const avail = W - pad * 2 - 36 - iconW
    while (x.measureText(txt).width > avail && size > 10) {
      size -= 2
      x.font = `${font} ${size}px Fredoka, "Arial Black", sans-serif`
    }
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineJoin = 'round'
    x.lineWidth = size * 0.17
    x.strokeStyle = sch.stroke
    const tx = W / 2 + iconW / 2
    x.strokeText(txt, tx, H / 2 + size * 0.04)
    x.fillStyle = sch.text
    x.fillText(txt, tx, H / 2 + size * 0.04)
    t.needsUpdate = true
    cur = { text: txt, scheme: sch }
  }
  draw(text, scheme)
  const sprite = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  sprite.scale.set(width, width * aspect, 1)
  document.fonts?.load?.('700 64px Fredoka').then(() => draw(cur.text, cur.scheme)).catch(() => {})
  return {
    sprite,
    set(txt, sch = cur.scheme) {
      if (txt !== cur.text || sch !== cur.scheme) draw(txt, sch)
    },
    get text() {
      return cur.text
    },
  }
}

export const SCHEMES = {
  red: { top: '#ff5555', bottom: '#c01426', border: '#6d0a18', text: '#ffffff', stroke: '#7a0c1c' },
  yellow: { top: '#ffe27a', bottom: '#f0a914', border: '#8a5a06', text: '#ffffff', stroke: '#9a6208' },
  green: { top: '#7bf05a', bottom: '#2ca81a', border: '#146a10', text: '#ffffff', stroke: '#176a12' },
  purple: { top: '#b46bff', bottom: '#6a22c9', border: '#34107a', text: '#ffffff', stroke: '#3a127f' },
  cyan: { top: '#8cf6ff', bottom: '#1cb3d6', border: '#0a6078', text: '#ffffff', stroke: '#0b6b88' },
}

export function gemIcon(x, cx, cy, s) {
  x.save()
  x.translate(cx, cy)
  const r = s / 2
  const pts = [[0, -r], [r * 0.9, -r * 0.2], [r * 0.5, r * 0.85], [-r * 0.5, r * 0.85], [-r * 0.9, -r * 0.2]]
  x.beginPath()
  pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)))
  x.closePath()
  const g = x.createLinearGradient(-r, -r, r, r)
  g.addColorStop(0, '#f1b9ff')
  g.addColorStop(1, '#7a2fd8')
  x.fillStyle = g
  x.fill()
  x.strokeStyle = '#3b127a'
  x.lineWidth = s * 0.07
  x.stroke()
  x.fillStyle = 'rgba(255,255,255,0.55)'
  x.beginPath()
  x.moveTo(-r * 0.2, -r * 0.7)
  x.lineTo(r * 0.3, -r * 0.2)
  x.lineTo(-r * 0.3, -r * 0.1)
  x.closePath()
  x.fill()
  x.restore()
}

export function clockIcon(x, cx, cy, s) {
  x.save()
  x.translate(cx, cy)
  const r = s * 0.42
  x.fillStyle = '#fff6c4'
  x.strokeStyle = '#7a4d06'
  x.lineWidth = s * 0.08
  x.beginPath()
  x.arc(0, 0, r, 0, 7)
  x.fill()
  x.stroke()
  x.lineWidth = s * 0.07
  x.beginPath()
  x.moveTo(0, 0)
  x.lineTo(0, -r * 0.65)
  x.moveTo(0, 0)
  x.lineTo(r * 0.45, r * 0.1)
  x.stroke()
  x.restore()
}

export function pizzaIcon(x, cx, cy, s) {
  x.save()
  x.translate(cx, cy)
  const r = s * 0.46
  x.fillStyle = '#e7a23c'
  x.strokeStyle = '#7a3a06'
  x.lineWidth = s * 0.07
  x.beginPath()
  x.arc(0, 0, r, 0, 7)
  x.fill()
  x.stroke()
  x.fillStyle = '#ffd36a'
  x.beginPath()
  x.arc(0, 0, r * 0.82, 0, 7)
  x.fill()
  x.fillStyle = '#d6381f'
  for (const [a, b] of [[-0.3, -0.3], [0.35, -0.15], [0, 0.35], [-0.4, 0.2], [0.3, 0.4]]) {
    x.beginPath()
    x.arc(a * r, b * r, r * 0.17, 0, 7)
    x.fill()
  }
  x.restore()
}

export const color = (c) => new Color(c)
