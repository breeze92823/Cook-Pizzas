import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three'
import { COSMETICS } from './config.js'

// Cosmetic hats (COSMETICS.hat), built in rig units and pinned to the avatar's Neck1 bone (the
// slot Bloxity hats use), so they follow the head. Used for you (main.js) and teammates
// (net/remotePlayers.js, from PlayerState.hat).

const mats = new Map()
const mat = (color, extra = {}) => {
  const key = `${color}|${JSON.stringify(extra)}`
  if (!mats.has(key)) mats.set(key, new MeshStandardMaterial({ color, roughness: 0.5, ...extra }))
  return mats.get(key)
}

function build(id) {
  const def = COSMETICS.hat.find((h) => h.id === id)
  if (!def || !id) return null
  const g = new Group()
  g.name = 'cosmeticHat'
  if (id === 'chef') {
    const band = new Mesh(new CylinderGeometry(0.82, 0.82, 0.5, 20), mat('#ffffff'))
    band.position.y = 0.25
    const puff = new Mesh(new SphereGeometry(1.05, 20, 14), mat('#ffffff'))
    puff.scale.set(1, 0.75, 1)
    puff.position.y = 0.95
    g.add(band, puff)
  } else if (id === 'party') {
    const cone = new Mesh(new ConeGeometry(0.7, 1.7, 20), mat(def.color))
    cone.position.y = 0.85
    const pom = new Mesh(new SphereGeometry(0.22, 12, 8), mat('#ffe066'))
    pom.position.y = 1.75
    g.add(cone, pom)
  } else if (id === 'crown') {
    const gold = mat(def.color, { metalness: 0.7, roughness: 0.25, emissive: '#5a3a00', emissiveIntensity: 0.3 })
    const ring = new Mesh(new CylinderGeometry(0.78, 0.78, 0.45, 20, 1, true), gold)
    ring.position.y = 0.22
    g.add(ring)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const spike = new Mesh(new ConeGeometry(0.16, 0.45, 6), gold)
      spike.position.set(Math.cos(a) * 0.72, 0.65, Math.sin(a) * 0.72)
      g.add(spike)
    }
    const gem = new Mesh(new TorusGeometry(0.78, 0.06, 6, 24), mat('#ff3a5a', { emissive: '#ff1a3a', emissiveIntensity: 0.4 }))
    gem.rotation.x = Math.PI / 2
    gem.position.y = 0.1
    g.add(gem)
  }
  g.traverse((o) => o.isMesh && (o.castShadow = true))
  return g
}

// Puts hat `id` ('' = none) on an avatar group (character.js: `nodes` by bone name). Idempotent.
export function dressHat(avatar, id) {
  if (!avatar) return
  const neck = avatar.nodes?.Neck1
  const parent = neck || avatar
  const old = avatar.userData.cosmeticHat
  if (old?.userData.id === (id || '')) return
  if (old) old.parent?.remove(old)
  avatar.userData.cosmeticHat = null
  const hat = build(id)
  if (!hat) return
  hat.userData.id = id
  // on the bone: about a head above the neck (rig units); no bone (fallback character): metres
  if (neck) hat.position.set(0, 1.55, 0)
  else {
    hat.scale.setScalar(0.28)
    hat.position.set(0, 1.95, 0)
  }
  hat.visible = !avatar.userData.outfitCoversHead // a class outfit with a head piece wins (outfits.js)
  parent.add(hat)
  avatar.userData.cosmeticHat = hat
}
