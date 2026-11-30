import { BoxGeometry, ConeGeometry, CylinderGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { CLASSES } from './config.js'

// Class outfits (CLASSES[].outfit): shells fitted over the rig's six body parts (shirt, sleeves,
// pants), a head piece, a few details, or a full-body costume (gingerbread, penguin, anomaly).
// Built in rig units and parented to the bone each part is skinned to, so they animate with it.
// Used for you (main.js), the Classes screen preview (ui/classScreen.js) and the others
// (net/remotePlayers.js, from PlayerState.outfit). The character faces +Z.

const PARTS = { torso: 'default_torso', armL: 'default_arm_L', armR: 'default_arm_R', legL: 'default_leg_L', legR: 'default_leg_R', head: 'default_head' }

const mats = new Map()
function mat(color, extra = {}) {
  const key = `${color}|${JSON.stringify(extra)}`
  if (!mats.has(key)) mats.set(key, extra.basic ? new MeshBasicMaterial({ color, toneMapped: false }) : new MeshStandardMaterial({ color, roughness: 0.6, ...extra }))
  return mats.get(key)
}
const geos = new Map()
const geo = (key, make) => geos.get(key) || (geos.set(key, make()), geos.get(key))
const unitBox = () => geo('box', () => new BoxGeometry(1, 1, 1))

// Where each body part is in the bind pose (rig units, relative to the avatar root) and which bone
// carries it. Read once per avatar, while it is still in its bind pose (right after it is built).
export function captureOutfitBind(avatar) {
  if (!avatar || avatar.userData.outfitBind) return
  avatar.updateMatrixWorld(true)
  const rootInv = new Matrix4().copy(avatar.matrixWorld).invert()
  const bind = {}
  for (const [key, name] of Object.entries(PARTS)) {
    let mesh = avatar.nodes?.[name]
    if (!mesh) avatar.traverse((o) => !mesh && o.name === name && o.geometry && (mesh = o))
    if (!mesh?.geometry) continue
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox.clone().applyMatrix4(new Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld))
    let bone = mesh.parent
    const si = mesh.geometry.attributes.skinIndex
    const sw = mesh.geometry.attributes.skinWeight
    if (mesh.isSkinnedMesh && mesh.skeleton && si) {
      let best = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(0, k) > sw.getComponent(0, best)) best = k
      bone = mesh.skeleton.bones[si.getComponent(0, best)] || bone
    }
    if (!bone) continue
    const boneInv = new Matrix4().multiplyMatrices(rootInv, bone.matrixWorld).invert()
    bind[key] = { box, bone, boneInv }
  }
  avatar.userData.outfitBind = bind
}

// Builds the outfit for class `id` ('' = none) on an avatar. Idempotent.
export function dressOutfit(avatar, id) {
  if (!avatar) return
  captureOutfitBind(avatar)
  id = id || ''
  if ((avatar.userData.outfitId ?? '') === id && avatar.userData.outfitParts) return
  for (const o of avatar.userData.outfitParts || []) o.parent?.remove(o)
  avatar.userData.outfitParts = []
  avatar.userData.outfitId = id
  const def = CLASSES.find((c) => c.id === id)?.outfit
  avatar.userData.outfitCoversHead = !!(def && (def.head || def.full))
  const hat = avatar.userData.cosmeticHat
  if (hat) hat.visible = !avatar.userData.outfitCoversHead
  if (!def) return
  const b = avatar.userData.outfitBind
  if (!b?.torso) return
  const kit = makeKit(avatar, b)
  if (def.full) FULL[def.full]?.(kit, b)
  else {
    kit.shell('torso', def.shirt)
    for (const arm of ['armL', 'armR']) def.sleeves === false ? kit.shell(arm, def.shirt, { top: 0.32 }) : kit.shell(arm, def.shirt)
    for (const leg of ['legL', 'legR']) kit.shell(leg, def.pants)
    for (const d of def.details || []) DETAILS[d]?.(kit, b, def)
    if (def.head) HEADS[def.head]?.(kit, b)
  }
  avatar.traverse((o) => o.isMesh && o.userData.outfit && (o.castShadow = true))
}

// Placement helpers: everything is positioned in avatar-root space, then re-expressed in the
// carrying bone's space.
function makeKit(avatar, b) {
  const m = new Matrix4()
  const add = (part, obj) => {
    const p = b[part]
    if (!p) return obj
    m.compose(obj.position, obj.quaternion, obj.scale)
    m.premultiply(p.boneInv)
    m.decompose(obj.position, obj.quaternion, obj.scale)
    obj.userData.outfit = true
    obj.traverse((o) => (o.userData.outfit = true))
    p.bone.add(obj)
    avatar.userData.outfitParts.push(obj)
    return obj
  }
  const mesh = (g, color, extra) => new Mesh(g, typeof color === 'string' ? mat(color, extra) : color)
  return {
    add,
    mesh,
    // A box covering `part` (pad in rig units); { top: k } keeps only the top k of its height.
    shell(part, color, { pad = 0.08, top = 1, extra } = {}) {
      const box = b[part]?.box
      if (!box) return null
      const s = box.getSize(new Vector3())
      const c = box.getCenter(new Vector3())
      const h = s.y * top
      // no two shells share a visible plane: the torso sits a hair outside the arms, and the
      // legs stop at the middle line instead of overlapping each other
      if (part === 'torso') pad += 0.02
      const padX = part.startsWith('leg') ? 0 : pad
      const o = mesh(unitBox(), color, extra)
      o.scale.set(s.x + padX, h + pad, s.z + pad)
      o.position.set(c.x + (part === 'legL' ? pad / 4 : part === 'legR' ? -pad / 4 : 0), box.max.y - h / 2, c.z)
      if (padX === 0) o.scale.x += pad / 2
      return add(part, o)
    },
    // A small piece at a root-space point on `part`.
    piece(part, g, color, x, y, z, { sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, extra } = {}) {
      const o = mesh(g, color, extra)
      o.position.set(x, y, z)
      o.scale.set(sx, sy, sz)
      o.rotation.set(rx, ry, rz)
      return add(part, o)
    },
  }
}

const front = (b, part, k = 0.06) => b[part].box.max.z + k
const center = (b, part) => b[part].box.getCenter(new Vector3())
const size = (b, part) => b[part].box.getSize(new Vector3())

// --- Details on the shirt -------------------------------------------------------------------------
const DETAILS = {
  // a pizza slice badge on the chest
  logo(kit, b) {
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    const z = front(b, 'torso')
    kit.piece('torso', geo('slice', () => new ConeGeometry(0.42, 0.72, 3)), '#ffcf3a', c.x, c.y + s.y * 0.12, z, { sz: 0.12, rz: Math.PI })
    for (const [dx, dy] of [[-0.12, 0.2], [0.1, 0.08], [-0.02, -0.1]]) kit.piece('torso', geo('dot', () => new SphereGeometry(0.075, 8, 6)), '#d23a1f', c.x + dx, c.y + s.y * 0.12 + dy, z + 0.04, { sz: 0.5 })
  },
  buttons(kit, b, def, color = '#2a2a33') {
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    const z = front(b, 'torso')
    for (const dx of [-0.32, 0.32]) for (const k of [0.28, 0, -0.28]) kit.piece('torso', geo('btn', () => new SphereGeometry(0.1, 10, 8)), color, c.x + dx, c.y + s.y * k, z, { sz: 0.5 })
  },
  goldButtons(kit, b, def) {
    DETAILS.buttons(kit, b, def, '#ffcc33')
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    // gold collar
    kit.piece('torso', unitBox(), '#ffcc33', c.x, b.torso.box.max.y + 0.02, c.z, { sx: s.x * 0.62, sy: 0.14, sz: s.z + 0.14 })
  },
  tie(kit, b) {
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    const z = front(b, 'torso', 0.05)
    kit.piece('torso', unitBox(), '#f4f4f4', c.x, c.y + s.y * 0.18, z, { sx: 0.55, sy: s.y * 0.64, sz: 0.04 })
    kit.piece('torso', unitBox(), '#14141a', c.x, c.y + s.y * 0.12, z + 0.03, { sx: 0.2, sy: s.y * 0.6, sz: 0.04 })
  },
  stripes(kit, b) {
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    const z = front(b, 'torso', 0.045)
    for (const dx of [-1.05, -0.7, 0.7, 1.05]) kit.piece('torso', unitBox(), '#4a4b55', c.x + dx * (s.x / 2.8), c.y, z, { sx: 0.035, sy: s.y, sz: 0.02 })
  },
}

// --- Head pieces (on the head's bone) ---------------------------------------------------------------
const HEADS = {
  cap(kit, b) {
    const hb = b.head.box
    const c = center(b, 'head')
    const r = size(b, 'head').x / 2
    kit.piece('head', geo('dome', () => new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), '#e0262b', c.x, hb.max.y - r * 0.42, c.z, { sx: r * 1.12, sy: r * 0.85, sz: r * 1.12 })
    kit.piece('head', unitBox(), '#c31820', c.x, hb.max.y - r * 0.4, hb.max.z + r * 0.45, { sx: r * 1.6, sy: 0.09, sz: r * 1.0, rx: -0.12 })
    kit.piece('head', geo('slice', () => new ConeGeometry(0.42, 0.72, 3)), '#ffcf3a', c.x, hb.max.y - r * 0.05, hb.max.z + 0.04, { sx: 0.6, sy: 0.6, sz: 0.1, rz: Math.PI, rx: -0.5 })
  },
  chef(kit, b, color = '#ffffff') {
    const hb = b.head.box
    const c = center(b, 'head')
    const r = size(b, 'head').x / 2
    kit.piece('head', geo('cyl', () => new CylinderGeometry(1, 1, 1, 20)), color, c.x, hb.max.y + 0.15, c.z, { sx: r * 1.08, sy: 0.6, sz: r * 1.08 })
    kit.piece('head', geo('puff', () => new SphereGeometry(1, 20, 14)), color, c.x, hb.max.y + 0.85, c.z, { sx: r * 1.35, sy: r * 1.0, sz: r * 1.35 })
  },
  toque(kit, b) {
    const hb = b.head.box
    const c = center(b, 'head')
    const r = size(b, 'head').x / 2
    kit.piece('head', geo('cyl', () => new CylinderGeometry(1, 1, 1, 20)), '#d8202e', c.x, hb.max.y + 0.55, c.z, { sx: r * 1.08, sy: 1.4, sz: r * 1.08 })
    kit.piece('head', geo('puff', () => new SphereGeometry(1, 20, 14)), '#d8202e', c.x, hb.max.y + 1.45, c.z, { sx: r * 1.4, sy: r * 0.95, sz: r * 1.4 })
    kit.piece('head', geo('star', () => new ConeGeometry(0.32, 0.18, 5)), '#ffcc33', c.x, hb.max.y + 0.55, hb.max.z + 0.12, { rx: Math.PI / 2, extra: { metalness: 0.6, roughness: 0.3, emissive: '#6a4a00', emissiveIntensity: 0.4 } })
  },
  fedora(kit, b) {
    const hb = b.head.box
    const c = center(b, 'head')
    const r = size(b, 'head').x / 2
    kit.piece('head', geo('cyl', () => new CylinderGeometry(1, 1, 1, 20)), '#1d1d23', c.x, hb.max.y - 0.05, c.z, { sx: r * 1.75, sy: 0.08, sz: r * 1.75 })
    kit.piece('head', geo('crown', () => new CylinderGeometry(0.88, 1, 1, 20)), '#26262e', c.x, hb.max.y + 0.32, c.z, { sx: r * 1.02, sy: 0.72, sz: r * 1.02 })
    kit.piece('head', geo('cyl', () => new CylinderGeometry(1, 1, 1, 20)), '#e8e8ee', c.x, hb.max.y + 0.08, c.z, { sx: r * 1.04, sy: 0.14, sz: r * 1.04 })
  },
  // An open pizza box worn like a helmet: tray under the chin, lid standing up behind the head.
  box(kit, b) {
    const hb = b.head.box
    const c = center(b, 'head')
    const s = size(b, 'head')
    const w = s.x * 1.5
    const card = '#b97a3c'
    const y0 = hb.min.y - 0.05
    kit.piece('head', unitBox(), '#efefef', c.x, y0, c.z, { sx: w, sy: 0.1, sz: w })
    for (const [dx, dz, sx, sz] of [[0, w / 2, w, 0.1], [w / 2, 0, 0.1, w], [-w / 2, 0, 0.1, w]]) kit.piece('head', unitBox(), card, c.x + dx, y0 + 0.2, c.z + dz, { sx, sy: 0.4, sz })
    const lidH = s.y * 1.7
    kit.piece('head', unitBox(), card, c.x, y0 + lidH / 2 - 0.05, c.z - w / 2 - 0.05, { sx: w, sy: lidH, sz: 0.1, rx: -0.12 })
    kit.piece('head', unitBox(), '#d9a066', c.x, y0 + lidH / 2, c.z - w / 2 + 0.02, { sx: w * 0.86, sy: lidH * 0.86, sz: 0.02, rx: -0.12 })
  },
}

// --- Full-body costumes ------------------------------------------------------------------------------
const EYE = () => geo('eye', () => new SphereGeometry(0.13, 10, 8))
const FULL = {
  ginger(kit, b) {
    const brown = '#a8622a'
    for (const p of Object.keys(PARTS)) kit.shell(p, brown, { pad: 0.1 })
    const icing = '#fbf6ee'
    // icing bands at the wrists / ankles
    for (const p of ['armL', 'armR', 'legL', 'legR']) {
      const bx = b[p]?.box
      if (!bx) continue
      const c = bx.getCenter(new Vector3())
      const s = bx.getSize(new Vector3())
      kit.piece(p, unitBox(), icing, c.x, bx.min.y + 0.35, c.z, { sx: s.x + 0.16, sy: 0.1, sz: s.z + 0.16 })
    }
    // gumdrop buttons
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    const colors = ['#2fbf46', '#e8282b', '#2fbf46']
    ;[0.25, 0, -0.25].forEach((k, i) => kit.piece('torso', geo('btn2', () => new SphereGeometry(0.15, 10, 8)), colors[i], c.x, c.y + s.y * k, front(b, 'torso', 0.08), { sz: 0.6 }))
    // face: icing eyes + smile
    const hc = center(b, 'head')
    const hz = front(b, 'head', 0.09)
    for (const dx of [-0.3, 0.3]) kit.piece('head', EYE(), icing, hc.x + dx, hc.y + 0.18, hz, { sz: 0.4 })
    kit.piece('head', geo('smile', () => new TorusGeometry(0.32, 0.05, 6, 16, Math.PI)), icing, hc.x, hc.y - 0.08, hz, { rz: Math.PI })
  },
  penguin(kit, b) {
    const black = '#17181f'
    for (const p of Object.keys(PARTS)) kit.shell(p, black, { pad: 0.1 })
    const c = center(b, 'torso')
    const s = size(b, 'torso')
    // white belly + face
    kit.piece('torso', geo('disc', () => new CylinderGeometry(1, 1, 0.06, 24)), '#f4f4f6', c.x, c.y - s.y * 0.05, front(b, 'torso', 0.07), { sx: s.x * 0.36, sz: s.y * 0.44, rx: Math.PI / 2 })
    const hc = center(b, 'head')
    const hz = front(b, 'head', 0.08)
    kit.piece('head', geo('disc', () => new CylinderGeometry(1, 1, 0.06, 24)), '#f4f4f6', hc.x, hc.y - 0.05, hz, { sx: 0.62, sz: 0.55, rx: Math.PI / 2 })
    for (const dx of [-0.26, 0.26]) kit.piece('head', EYE(), '#111111', hc.x + dx, hc.y + 0.12, hz + 0.05, { sx: 0.7, sy: 0.9, sz: 0.4 })
    kit.piece('head', geo('beak', () => new ConeGeometry(0.2, 0.5, 8)), '#ff9a1a', hc.x, hc.y - 0.15, hz + 0.25, { rx: Math.PI / 2 })
    // orange feet
    for (const p of ['legL', 'legR']) {
      const bx = b[p]?.box
      if (!bx) continue
      const lc = bx.getCenter(new Vector3())
      kit.piece(p, unitBox(), '#ff9a1a', lc.x, bx.min.y + 0.08, lc.z + 0.35, { sx: 1.3, sy: 0.18, sz: 1.9 })
    }
  },
  anomaly(kit, b) {
    const shadow = '#050507'
    for (const p of Object.keys(PARTS)) kit.shell(p, shadow, { pad: 0.12, extra: { roughness: 1 } })
    const hc = center(b, 'head')
    const hz = front(b, 'head', 0.1)
    for (const dx of [-0.28, 0.28]) kit.piece('head', EYE(), '#ff2236', hc.x + dx, hc.y + 0.15, hz, { sx: 1, sy: 0.55, sz: 0.3, extra: { basic: true } })
    kit.piece('head', geo('grin', () => new TorusGeometry(0.4, 0.04, 6, 18, Math.PI)), '#9a0f1a', hc.x, hc.y - 0.12, hz, { rz: Math.PI, extra: { basic: true } })
  },
}

// Black silhouette (a locked class in the Classes screen): every mesh drawn flat black, or restored.
const SIL = new MeshBasicMaterial({ color: '#000000' })
export function silhouette(avatar, on) {
  avatar?.traverse((o) => {
    if (!o.isMesh || o.isSprite) return
    if (on) {
      if (!o.userData.realMat) o.userData.realMat = o.material
      o.material = SIL
    } else if (o.userData.realMat) {
      o.material = o.userData.realMat
      o.userData.realMat = null
    }
  })
}
