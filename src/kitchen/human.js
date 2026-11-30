import { Bone, BoxGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Detailed procedural customers. Same bone names as the shared rig (Rig1, Spine1, Spine2, Neck1,
// ArmL1/ArmR1, LegL1/LegR1 + knees LegL2/LegR2), so avatar/animator.js walks them unchanged; the
// elbows are named ForeL/ForeR so the animator leaves them alone (its elbow sign suits player.glb's
// twisted frames, not identity ones) and customers.js bends them itself. Built in metres (1.8 m).
//
// Every bone's parts are merged into ONE vertex-coloured mesh (per material), so a fully dressed
// person - face, ears, hair, glasses, belt, laces, fingers - costs ~18 draw calls and no textures.
// The face pieces that animate (eyes, lids, X-eyes, brows, smile, open mouth) are their own meshes.

// --- Palettes -----------------------------------------------------------------------------------
const SKINS = ['#ffe0c4', '#f6cfa6', '#eab88c', '#d39a6a', '#b07a4f', '#8a5636', '#603a24']
const HAIRS = ['#1b1310', '#2e1d14', '#4a2c1a', '#7a4a24', '#c48a3c', '#e2c27a', '#a8371c', '#d9d6d0', '#272727']
const IRIS = ['#5b3a1e', '#3b6fb6', '#4a8a4a', '#7a5a2a', '#2b2b2b']
const TOPS = ['#3d7be0', '#e04a4a', '#4fb85a', '#f0b43a', '#9a5fe0', '#e05fa8', '#2fb7c4', '#f2f2f2', '#2c2c34', '#ff8a3a', '#6a8f3a', '#c23a6a']
const PANTS = ['#2b3a5c', '#3c4f80', '#232328', '#5a4a3a', '#6b6f78', '#7a5a3a', '#40507a', '#2f3e2f']
const SHOES = ['#f4f4f4', '#232323', '#8a4a22', '#d23a2a', '#3a5fd0', '#f0c43a']
const CAPS = ['#e03d3d', '#222222', '#ffd23a', '#3d7be0', '#4fb85a', '#ffffff']
const pick = (a) => a[Math.floor(Math.random() * a.length)]

export function randomLook(vip = false) {
  const hair = pick(['short', 'short', 'long', 'bun', 'curly', 'spiky', 'buzz', 'bald', 'ponytail'])
  const top = pick(TOPS)
  let style = pick(['tee', 'tee', 'hoodie', 'jacket', 'sweater'])
  return {
    skin: pick(SKINS),
    hairColor: pick(HAIRS),
    hair,
    iris: pick(IRIS),
    top,
    inner: pick(TOPS.filter((c) => c !== top)),
    pants: pick(PANTS),
    shoes: pick(SHOES),
    style,
    hat: vip ? 'crown' : Math.random() < 0.3 ? pick(['cap', 'cap', 'beanie']) : 'none',
    hatColor: pick(CAPS),
    glasses: Math.random() < 0.22 ? pick(['#1a1a1a', '#c9a23a', '#7a2a2a']) : null,
    beard: hair !== 'long' && hair !== 'ponytail' && hair !== 'bun' && Math.random() < 0.25,
    logo: Math.random() < 0.6,
    scale: 0.94 + Math.random() * 0.1,
  }
}

// --- Shared base geometries ------------------------------------------------------------------------
const G = {}
const geo = (key, make) => G[key] || (G[key] = make())
const sph = () => geo('sph', () => new SphereGeometry(1, 16, 12))
const sphLo = () => geo('sphLo', () => new SphereGeometry(1, 10, 7))
const dome = () => geo('dome', () => new SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2))
const cyl = () => geo('cyl', () => new CylinderGeometry(1, 1, 1, 16))
const taper = () => geo('taper', () => new CylinderGeometry(0.88, 1, 1, 16))
const box = () => geo('box', () => new BoxGeometry(1, 1, 1))
const cone = () => geo('cone', () => new ConeGeometry(1, 1, 8))
const cap = (r, len) => geo(`cap${r}|${len}`, () => new CapsuleGeometry(r, len, 4, 10))
const torus = (r, t, arc = Math.PI * 2) => geo(`tor${r}|${t}|${arc}`, () => new TorusGeometry(r, t, 6, 18, arc))

// Collects parts (geometry + colour + transform) and merges them into one vertex-coloured mesh.
const _m = new Matrix4()
const _q = new Quaternion()
const _e = new Euler()
const _v = new Vector3()
const _s = new Vector3()
const _c = new Color()
class Parts {
  constructor() {
    this.list = []
  }
  add(g, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    _q.setFromEuler(_e.set(rx, ry, rz))
    _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz))
    const c = g.clone().applyMatrix4(_m)
    _c.set(color)
    const n = c.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r
      col[i * 3 + 1] = _c.g
      col[i * 3 + 2] = _c.b
    }
    c.setAttribute('color', new Float32BufferAttribute(col, 3))
    this.list.push(c)
    return this
  }
  mesh(material, shadow = true) {
    if (!this.list.length) return null
    const merged = mergeGeometries(this.list)
    for (const g of this.list) g.dispose()
    this.list.length = 0
    const m = new Mesh(merged, material)
    m.castShadow = shadow
    m.receiveShadow = false
    return m
  }
}

const shade = (hex, k) => `#${_c.set(hex).multiplyScalar(k).getHexString()}`
const mix = (a, b, k) => `#${_c.set(a).lerp(new Color(b), k).getHexString()}`

// Shared materials for the non-body parts (vertex coloured, so one each for everyone).
let eyeMat = null
let shinyMat = null
function sharedMats() {
  eyeMat ||= new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0 })
  shinyMat ||= new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.85 })
}

function bone(name, parent, x, y, z) {
  const b = new Bone()
  b.name = name
  b.position.set(x, y, z)
  parent.add(b)
  return b
}

// --- The person -------------------------------------------------------------------------------------
export function makeHuman(look = randomLook()) {
  sharedMats()
  const L = look
  const body = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 })
  const skin = L.skin
  const skinD = shade(skin, 0.82)
  const lip = mix(skin, '#8a2a2a', 0.55)
  const blush = mix(skin, '#ff6a6a', 0.28)
  const top = L.top
  const topD = shade(top, 0.78)
  const longSleeve = L.style !== 'tee'
  const hairC = L.hairColor

  const root = new Group()
  root.name = 'character'
  const rig = bone('Rig1', root, 0, 0, 0)
  const spine1 = bone('Spine1', rig, 0, 0.93, 0)
  const spine2 = bone('Spine2', spine1, 0, 0.27, 0)
  const neck = bone('Neck1', bone('Neck_Offset', spine2, 0, 0.27, 0), 0, 0, 0)
  const armR = bone('ArmR1', bone('ArmR_Offset', spine2, -0.215, 0.19, 0), 0, 0, 0)
  const armL = bone('ArmL1', bone('ArmL_Offset', spine2, 0.215, 0.19, 0), 0, 0, 0)
  const foreR = bone('ForeR', armR, 0, -0.28, 0)
  const foreL = bone('ForeL', armL, 0, -0.28, 0)
  const legR = bone('LegR1', bone('LegR_Offset', rig, -0.1, 0.92, 0), 0, 0, 0)
  const legL = bone('LegL1', bone('LegL_Offset', rig, 0.1, 0.92, 0), 0, 0, 0)
  const shinR = bone('LegR2', legR, 0, -0.44, 0)
  const shinL = bone('LegL2', legL, 0, -0.44, 0)

  // ---- hips + belly (Spine1) ----
  {
    const p = new Parts()
    const s = new Parts()
    p.add(sph(), L.pants, 0, 0.0, 0, 0.17, 0.12, 0.11)
    if (L.style === 'hoodie' || L.style === 'sweater') {
      p.add(taper(), top, 0, 0.2, 0, 0.165, 0.24, 0.108)
      p.add(cyl(), topD, 0, 0.075, 0, 0.172, 0.05, 0.114) // ribbed hem
      if (L.style === 'hoodie') p.add(box(), topD, 0, 0.16, 0.1, 0.19, 0.09, 0.02) // kangaroo pocket
    } else {
      p.add(cyl(), '#2a1e16', 0, 0.075, 0, 0.162, 0.036, 0.106) // belt
      for (const x of [-0.11, 0.11]) p.add(box(), '#2a1e16', x, 0.075, 0.1, 0.012, 0.045, 0.012) // loops
      s.add(box(), '#d8c27a', 0, 0.075, 0.107, 0.045, 0.032, 0.01) // buckle
      const shirt = L.style === 'jacket' ? L.inner : top
      p.add(taper(), shirt, 0, 0.2, 0, 0.16, 0.2, 0.104)
      if (L.style === 'jacket') {
        for (const sx of [-1, 1]) p.add(box(), top, sx * 0.105, 0.19, 0.06, 0.075, 0.24, 0.1, 0, sx * 0.25, 0) // open jacket fronts
        p.add(cyl(), top, 0, 0.19, -0.02, 0.165, 0.24, 0.09)
      }
    }
    // fly seam + back pockets
    p.add(box(), shade(L.pants, 0.75), 0, -0.02, 0.105, 0.008, 0.08, 0.008)
    for (const x of [-0.07, 0.07]) p.add(box(), shade(L.pants, 0.82), x, -0.03, -0.102, 0.06, 0.06, 0.008)
    spine1.add(p.mesh(body))
    const sm = s.mesh(shinyMat, false)
    if (sm) spine1.add(sm)
  }

  // ---- chest + shoulders (Spine2) ----
  {
    const p = new Parts()
    p.add(sph(), top, 0, 0.07, 0, 0.2, 0.19, 0.125)
    p.add(sph(), top, 0, 0.17, 0, 0.235, 0.085, 0.11)
    for (const x of [-0.2, 0.2]) p.add(sph(), top, x, 0.18, 0, 0.07, 0.07, 0.07)
    if (L.style === 'tee') {
      p.add(torus(0.055, 0.012), topD, 0, 0.265, 0.01, 1, 1, 0.8, Math.PI / 2 + 0.25)
      if (L.logo) {
        p.add(cyl(), '#ffffff', 0.06, 0.1, 0.118, 0.045, 0.006, 0.045, Math.PI / 2 - 0.2)
        p.add(cyl(), L.inner, 0.06, 0.1, 0.121, 0.033, 0.006, 0.033, Math.PI / 2 - 0.2)
      }
    } else if (L.style === 'hoodie') {
      p.add(torus(0.085, 0.035), topD, 0, 0.25, -0.035, 1, 1, 1, Math.PI / 2 - 0.5) // hood rolled at the neck
      p.add(sph(), topD, 0, 0.25, -0.12, 0.1, 0.09, 0.06) // hood hanging down the back
      for (const x of [-0.03, 0.03]) {
        p.add(cyl(), '#f4f4f4', x, 0.15, 0.124, 0.005, 0.12, 0.005)
        p.add(sph(), '#f4f4f4', x, 0.09, 0.124, 0.009)
      }
    } else if (L.style === 'jacket') {
      p.add(box(), L.inner, 0, 0.09, 0.112, 0.1, 0.27, 0.03) // shirt showing through the open front
      for (const sx of [-1, 1]) {
        p.add(box(), topD, sx * 0.065, 0.19, 0.115, 0.05, 0.14, 0.012, 0.15, 0, sx * 0.45) // lapels
        p.add(box(), shade(top, 0.9), sx * 0.075, 0.05, 0.112, 0.05, 0.2, 0.03, 0, 0, 0)
      }
      p.add(box(), '#cfd2d8', 0.08, 0.13, 0.122, 0.006, 0.18, 0.006) // zip
    } else if (L.style === 'chef') {
      // double-breasted chef coat: stand collar + two rows of black buttons
      p.add(torus(0.06, 0.02), topD, 0, 0.26, 0.012, 1, 1, 0.8, Math.PI / 2 + 0.25)
      for (const sx of [-0.045, 0.045]) for (const y of [0.16, 0.08, 0.0]) p.add(sph(), '#1a1a1c', sx, y, 0.124, 0.011)
    } else if (L.style === 'sweater') {
      p.add(torus(0.06, 0.02), topD, 0, 0.26, 0.012, 1, 1, 0.8, Math.PI / 2 + 0.25)
      for (const y of [0.02, 0.1]) p.add(cyl(), shade(top, 1.2), 0, y, 0, 0.198, 0.018, 0.125) // knit stripes
    }
    spine2.add(p.mesh(body))
  }

  // ---- arms ----
  const hand = (p, sx) => {
    p.add(sph(), skin, 0, -0.295, 0, 0.028, 0.055, 0.042)
    for (let i = 0; i < 4; i++) p.add(cap(0.0095, 0.04), skin, 0, -0.35 + Math.abs(i - 1.5) * 0.006, -0.026 + i * 0.017, 1, 1, 1, -0.25, 0, 0)
    p.add(cap(0.011, 0.035), skin, -sx * 0.014, -0.29, 0.042, 1, 1, 1, 0.6, 0, sx * 0.3) // thumb
  }
  for (const [arm, fore, sx] of [[armL, foreL, 1], [armR, foreR, -1]]) {
    const u = new Parts()
    if (longSleeve) u.add(cap(0.058, 0.2), top, 0, -0.14, 0)
    else {
      u.add(cap(0.062, 0.06), top, 0, -0.06, 0)
      u.add(cyl(), topD, 0, -0.115, 0, 0.064, 0.02, 0.064)
      u.add(cap(0.049, 0.18), skin, 0, -0.17, 0)
    }
    arm.add(u.mesh(body))
    const f = new Parts()
    if (longSleeve) {
      f.add(cap(0.052, 0.16), top, 0, -0.1, 0)
      f.add(cyl(), topD, 0, -0.215, 0, 0.054, 0.04, 0.054)
    } else f.add(cap(0.045, 0.18), skin, 0, -0.12, 0)
    hand(f, sx)
    fore.add(f.mesh(body))
  }

  // ---- legs ----
  for (const [leg, shin] of [[legL, shinL], [legR, shinR]]) {
    const t = new Parts()
    t.add(cap(0.078, 0.3), L.pants, 0, -0.21, 0)
    leg.add(t.mesh(body))
    const s = new Parts()
    s.add(cap(0.064, 0.3), L.pants, 0, -0.19, 0)
    s.add(cyl(), shade(L.pants, 0.85), 0, -0.34, 0, 0.068, 0.04, 0.068)
    s.add(sph(), L.shoes, 0, -0.405, 0.035, 0.064, 0.052, 0.128)
    s.add(sph(), L.shoes, 0, -0.38, -0.02, 0.058, 0.06, 0.07)
    s.add(box(), L.shoes === '#f4f4f4' ? '#c9c9c9' : '#f4f4f4', 0, -0.452, 0.035, 0.13, 0.028, 0.27) // sole
    s.add(box(), mix(L.shoes, '#ffffff', 0.6), 0, -0.445, 0.035, 0.132, 0.008, 0.272)
    for (let i = 0; i < 3; i++) s.add(box(), '#ffffff', 0, -0.37 + i * 0.012, 0.075 - i * 0.022, 0.05, 0.007, 0.012, -0.5) // laces
    shin.add(s.mesh(body))
  }

  // ---- head (Neck1). Centre of the skull: y 0.165 ----
  const HY = 0.165
  {
    const p = new Parts()
    const s = new Parts()
    p.add(cyl(), skin, 0, 0.0, 0, 0.048, 0.12, 0.048) // neck
    p.add(sph(), skin, 0, HY, 0, 0.112, 0.13, 0.12) // skull
    p.add(sph(), skin, 0, HY - 0.055, 0.015, 0.094, 0.07, 0.1) // jaw / chin
    for (const sx of [-1, 1]) {
      p.add(sph(), skin, sx * 0.111, HY, -0.005, 0.02, 0.033, 0.025) // ear
      p.add(sph(), skinD, sx * 0.118, HY, -0.002, 0.009, 0.02, 0.014) // inner ear
      p.add(sph(), blush, sx * 0.064, HY - 0.03, 0.094, 0.022, 0.013, 0.008, 0, sx * 0.55) // cheek blush
    }
    p.add(sph(), skinD, 0, HY - 0.012, 0.117, 0.017, 0.022, 0.02) // nose
    p.add(sph(), skin, 0, HY - 0.002, 0.113, 0.011, 0.02, 0.012)
    // hair
    const H = hairC
    if (L.hair !== 'bald') {
      if (L.hair === 'buzz') p.add(dome(), H, 0, HY + 0.005, -0.004, 0.118, 0.137, 0.126, -0.22)
      else if (L.hair === 'curly') {
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2 * 3.1
          const e = 0.15 + (i / 26) * 1.15
          p.add(sphLo(), H, Math.cos(a) * Math.cos(e) * 0.12, HY + 0.02 + Math.sin(e) * 0.12, Math.sin(a) * Math.cos(e) * 0.125 - 0.02, 0.042)
        }
        p.add(sph(), H, 0, HY + 0.04, -0.02, 0.12, 0.12, 0.122)
      } else {
        p.add(dome(), H, 0, HY + 0.012, -0.006, 0.123, 0.14, 0.13, -0.22) // cap of hair
        p.add(sph(), H, 0, HY - 0.01, -0.04, 0.117, 0.12, 0.1) // back of the head
        p.add(sph(), H, 0.02, HY + 0.1, 0.085, 0.08, 0.03, 0.04, 0.3, 0, -0.2) // fringe sweep
        if (L.hair === 'long') {
          p.add(sph(), H, 0, HY - 0.08, -0.07, 0.125, 0.19, 0.07)
          for (const sx of [-1, 1]) p.add(sph(), H, sx * 0.1, HY - 0.06, 0.0, 0.032, 0.13, 0.05)
        } else if (L.hair === 'bun') p.add(sph(), H, 0, HY + 0.14, -0.07, 0.052)
        else if (L.hair === 'ponytail') {
          p.add(sph(), H, 0, HY + 0.05, -0.125, 0.035)
          p.add(cap(0.032, 0.14), H, 0, HY - 0.05, -0.15, 1, 1, 1, 0.25)
        } else if (L.hair === 'spiky') {
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2
            p.add(cone(), H, Math.cos(a) * 0.06, HY + 0.13, Math.sin(a) * 0.06 - 0.01, 0.035, 0.08, 0.035, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6)
          }
        }
      }
    }
    // brows are their own mesh (they move); beard + moustache
    if (L.beard) {
      p.add(sph(), hairC, 0, HY - 0.075, 0.03, 0.098, 0.072, 0.098)
      p.add(cap(0.012, 0.05), hairC, 0, HY - 0.035, 0.115, 1, 1, 1, 0, 0, Math.PI / 2)
    }
    // hats
    if (L.hat === 'cap') {
      p.add(dome(), L.hatColor, 0, HY + 0.035, -0.005, 0.127, 0.115, 0.135, -0.12)
      p.add(cyl(), L.hatColor, 0, HY + 0.055, 0.13, 0.095, 0.01, 0.085, 0.12)
      p.add(sph(), shade(L.hatColor, 0.8), 0, HY + 0.15, 0, 0.014)
      p.add(box(), '#ffffff', 0, HY + 0.1, 0.112, 0.05, 0.035, 0.01, -0.5)
    } else if (L.hat === 'beanie') {
      p.add(dome(), L.hatColor, 0, HY + 0.03, -0.005, 0.127, 0.14, 0.135, -0.12)
      p.add(cyl(), shade(L.hatColor, 0.85), 0, HY + 0.045, -0.004, 0.13, 0.04, 0.138, -0.12)
      p.add(sphLo(), '#ffffff', 0, HY + 0.175, -0.03, 0.04)
    } else if (L.hat === 'chef') {
      p.add(cyl(), '#ffffff', 0, HY + 0.12, -0.005, 0.122, 0.12, 0.13)
      p.add(sph(), '#ffffff', 0, HY + 0.235, -0.005, 0.16, 0.1, 0.165)
      p.add(sph(), '#f2f2f2', 0.06, HY + 0.25, 0.02, 0.09, 0.07, 0.09)
      p.add(sph(), '#f2f2f2', -0.06, HY + 0.25, -0.02, 0.09, 0.07, 0.09)
    } else if (L.hat === 'crown') {
      s.add(cyl(), '#ffd23a', 0, HY + 0.135, -0.01, 0.1, 0.05, 0.1)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        s.add(cone(), '#ffd23a', Math.cos(a) * 0.088, HY + 0.185, Math.sin(a) * 0.088 - 0.01, 0.022, 0.06, 0.022)
        s.add(sphLo(), i % 2 ? '#ff2a5a' : '#2ad0ff', Math.cos(a) * 0.1, HY + 0.135, Math.sin(a) * 0.1 - 0.01, 0.012)
      }
    }
    if (L.glasses) {
      for (const sx of [-1, 1]) {
        s.add(torus(0.028, 0.0045), L.glasses, sx * 0.043, HY + 0.015, 0.124)
        s.add(box(), L.glasses, sx * 0.106, HY + 0.02, 0.06, 0.005, 0.006, 0.12)
      }
      s.add(box(), L.glasses, 0, HY + 0.02, 0.126, 0.03, 0.005, 0.005)
    }
    neck.add(p.mesh(body))
    const sm = s.mesh(shinyMat, false)
    if (sm) neck.add(sm)
  }

  // ---- animated face pieces ----
  const EY = HY + 0.015
  const EZ = 0.104
  const face = { mood: 'neutral', blinkT: 1 + Math.random() * 3, blink: 0, browY: 0, open: 0 }
  {
    const e = new Parts()
    for (const sx of [-1, 1]) {
      const x = sx * 0.042
      e.add(sph(), '#fbfbf6', x, EY, EZ, 0.022, 0.024, 0.013)
      e.add(sph(), L.iris, x, EY - 0.002, EZ + 0.0095, 0.0145, 0.0145, 0.005)
      e.add(sph(), '#0a0a0a', x, EY - 0.002, EZ + 0.012, 0.0075, 0.0075, 0.004)
      e.add(sphLo(), '#ffffff', x + 0.006, EY + 0.005, EZ + 0.0145, 0.0035)
    }
    face.eyes = e.mesh(eyeMat, false)
    face.eyes.position.set(0, 0, 0)
    neck.add(face.eyes)
    // lids: shown (scaled down from the top) when blinking / dead
    const l = new Parts()
    for (const sx of [-1, 1]) l.add(sph(), skin, sx * 0.042, 0, EZ + 0.001, 0.0245, 0.026, 0.0145)
    face.lids = l.mesh(body, false)
    face.lids.position.y = EY
    face.lids.visible = false
    neck.add(face.lids)
    // cartoon X eyes (knocked out)
    const x = new Parts()
    for (const sx of [-1, 1]) for (const r of [0.75, -0.75]) x.add(box(), '#1a0a0a', sx * 0.042, EY, EZ + 0.018, 0.04, 0.008, 0.006, 0, 0, r)
    face.xeyes = x.mesh(body, false)
    face.xeyes.visible = false
    neck.add(face.xeyes)
    // brows
    const b = new Parts()
    for (const sx of [-1, 1]) b.add(cap(0.0055, 0.03), shade(hairC, 0.9), sx * 0.045, 0, 0.116, 1, 1, 1, 0, sx * 0.25, Math.PI / 2 - sx * 0.12)
    face.brows = b.mesh(body, false)
    face.browBase = EY + 0.038
    face.brows.position.y = face.browBase
    neck.add(face.brows)
    // smile (a torus arc) + open mouth (scream / shock)
    const m = new Parts()
    m.add(torus(0.028, 0.0055, Math.PI), lip, 0, 0, 0, 1, 1, 0.6, 0, 0, Math.PI)
    face.smile = m.mesh(body, false)
    face.smile.position.set(0, HY - 0.042, 0.117)
    neck.add(face.smile)
    const o = new Parts()
    o.add(sph(), '#3a0a10', 0, 0, 0, 0.022, 0.028, 0.008)
    o.add(sph(), '#e8505a', 0, -0.014, 0.002, 0.014, 0.008, 0.006) // tongue
    o.add(box(), '#ffffff', 0, 0.019, 0.004, 0.028, 0.008, 0.004) // teeth
    face.mouthO = o.mesh(body, false)
    face.mouthO.position.set(0, HY - 0.05, 0.114)
    face.mouthO.visible = false
    neck.add(face.mouthO)
  }

  root.animations = []
  root.nodes = {}
  root.traverse((o) => {
    if (o.name) root.nodes[o.name] = o
  })
  root.scale.setScalar(L.scale ?? 1)
  root.userData.face = face
  root.userData.body = body
  root.userData.look = L
  root.userData.headY = HY
  return root
}

// Expressions: neutral | happy | scared | dead | evil.
export function setMood(char, mood) {
  const f = char.userData.face
  if (!f || f.mood === mood) return
  f.mood = mood
  f.smile.visible = mood === 'neutral' || mood === 'happy'
  f.mouthO.visible = mood === 'scared' || mood === 'dead'
  f.xeyes.visible = mood === 'dead'
  f.eyes.visible = mood !== 'dead' && !f.hideEyes
  f.lids.visible = false
  f.smile.scale.set(mood === 'happy' ? 1.25 : 0.8, mood === 'happy' ? 1.3 : 0.7, 1)
  f.mouthO.scale.setScalar(mood === 'dead' ? 0.6 : 1)
}

// Blinks, brow and mouth motion. Call once per frame.
export function updateFace(char, dt, t) {
  const f = char.userData.face
  if (!f) return
  const wantBrow = f.mood === 'scared' ? 0.016 : f.mood === 'happy' ? 0.007 : f.mood === 'evil' ? -0.008 : 0
  f.browY += (wantBrow - f.browY) * Math.min(1, dt * 12)
  f.brows.position.y = f.browBase + f.browY
  f.brows.rotation.z = f.mood === 'evil' ? 0 : 0
  if (f.mood === 'dead' || f.hideEyes) return
  f.blinkT -= dt
  if (f.blinkT <= 0) {
    f.blink = 0.14
    f.blinkT = 1.8 + Math.random() * 3.5
  }
  if (f.blink > 0) {
    f.blink -= dt
    f.lids.visible = true
    f.lids.scale.y = Math.max(0.05, Math.sin((1 - f.blink / 0.14) * Math.PI))
  } else f.lids.visible = false
  if (f.mood === 'scared') {
    f.mouthO.scale.set(1 + Math.sin(t * 30) * 0.08, 1.1 + Math.sin(t * 23) * 0.15, 1)
    f.eyes.scale.setScalar(1.12)
  } else f.eyes.scale.setScalar(1)
}

// Sets the listed bones' local rotations ([x, y, z]); every other posable bone goes back to rest.
const POSABLE = ['Spine1', 'Spine2', 'Neck1', 'ArmL1', 'ArmR1', 'ForeL', 'ForeR', 'LegL1', 'LegR1', 'LegL2', 'LegR2']
export function pose(char, def, k = 1) {
  const n = char.nodes
  for (const name of POSABLE) {
    const b = n[name]
    if (!b) continue
    const r = def[name]
    if (k >= 1) {
      if (r) b.rotation.set(r[0], r[1] ?? 0, r[2] ?? 0)
      else b.rotation.set(0, 0, 0)
    } else {
      const x = r ? r[0] : 0
      const y = r ? (r[1] ?? 0) : 0
      const z = r ? (r[2] ?? 0) : 0
      b.rotation.set(b.rotation.x + (x - b.rotation.x) * k, b.rotation.y + (y - b.rotation.y) * k, b.rotation.z + (z - b.rotation.z) * k)
    }
  }
}

export function disposeHuman(char) {
  char.traverse((o) => {
    if (o.isMesh && o.geometry && !Object.values(G).includes(o.geometry)) o.geometry.dispose()
  })
  char.userData.body?.dispose()
}
