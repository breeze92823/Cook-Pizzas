import { BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three'
import { bake } from '../bake.js'
import { materials } from './models.js'

// The Golden Mixer: a big gold-plated industrial mixer on casters - hazard band, riveted panels,
// control panel (pressure gauge, green screen, three lit buttons), coin emblem, side motor with
// cooling fins and pipes, an open hopper with spinning blades inside, a chute, and an amber
// beacon. Static parts bake to a few draw calls; blades / needle / lights / shake animate.
// Front faces +Z. `update(dt, t, churn)`: churn 0 = idle hum, 1 = grinding something.
export function goldenMixer() {
  const m = materials()
  const gold = new MeshStandardMaterial({ color: '#ffcf45', metalness: 0.7, roughness: 0.28, emissive: '#6a4300', emissiveIntensity: 0.4 })
  const goldD = new MeshStandardMaterial({ color: '#d09a2a', metalness: 0.75, roughness: 0.32, emissive: '#3a2400', emissiveIntensity: 0.3 })
  const panel = new MeshStandardMaterial({ color: '#1f2226', roughness: 0.5, metalness: 0.4 })
  const white = new MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.4 })
  const inside = new MeshStandardMaterial({ color: '#2a2418', roughness: 0.9, side: DoubleSide })
  const grp = new Group()
  const stat = new Group()
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const o = new Mesh(geo, mat)
    o.position.set(x, y, z)
    o.rotation.set(rx, ry, rz)
    parent.add(o)
    return o
  }
  const H = Math.PI / 2
  // casters + skid
  add(stat, new BoxGeometry(1.6, 0.1, 1.2), m.steelDark, 0, 0.2, 0)
  for (const [x, z] of [[-0.66, -0.46], [0.66, -0.46], [-0.66, 0.46], [0.66, 0.46]]) {
    add(stat, new CylinderGeometry(0.09, 0.09, 0.07, 16), m.black, x, 0.09, z, 0, 0, H)
    add(stat, new CylinderGeometry(0.035, 0.035, 0.08, 10), m.steel, x, 0.09, z, 0, 0, H)
    add(stat, new BoxGeometry(0.11, 0.08, 0.06), m.steelDark, x, 0.17, z)
  }
  // body, corner posts, hazard band, deck
  add(stat, new BoxGeometry(1.42, 0.92, 1.02), gold, 0, 0.71, 0)
  for (const [x, z] of [[-0.71, -0.51], [0.71, -0.51], [-0.71, 0.51], [0.71, 0.51]]) add(stat, new CylinderGeometry(0.05, 0.05, 0.94, 12), goldD, x, 0.71, z)
  add(stat, new BoxGeometry(1.47, 0.13, 1.07), m.hazard, 0, 1.08, 0)
  add(stat, new BoxGeometry(1.52, 0.06, 1.12), m.steel, 0, 1.18, 0)
  add(stat, new BoxGeometry(1.5, 0.05, 1.1), m.steel, 0, 0.27, 0)
  // panel seams + rivets
  const rivet = new SphereGeometry(0.013, 8, 6)
  for (const z of [0.515, -0.515]) {
    add(stat, new BoxGeometry(0.012, 0.86, 0.01), goldD, 0, 0.71, z)
    for (let i = 0; i < 8; i++) for (const y of [0.33, 0.98]) add(stat, rivet, m.steel, -0.62 + i * 0.177, y, z * 1.006)
  }
  for (const x of [0.715, -0.715]) for (let i = 0; i < 6; i++) for (const y of [0.33, 0.98]) add(stat, rivet, m.steel, x * 1.003, y, -0.42 + i * 0.168)
  // control panel: plate, gauge, screen, buttons (buttons/needle/screen animate)
  add(stat, new BoxGeometry(0.74, 0.46, 0.03), panel, -0.27, 0.72, 0.525)
  for (const [x, y] of [[-0.62, 0.93], [0.08, 0.93], [-0.62, 0.51], [0.08, 0.51]]) add(stat, rivet, m.steel, x, y, 0.545)
  add(stat, new CylinderGeometry(0.1, 0.1, 0.02, 24), white, -0.46, 0.79, 0.545, H)
  add(stat, new TorusGeometry(0.1, 0.014, 8, 24), m.steel, -0.46, 0.79, 0.555)
  for (let i = 0; i < 9; i++) {
    const a = -2.3 + (i / 8) * 4.6
    add(stat, new BoxGeometry(0.004, 0.018, 0.004), m.black, -0.46 + Math.sin(a) * 0.08, 0.79 + Math.cos(a) * 0.08, 0.558, 0, 0, -a)
  }
  add(stat, new BoxGeometry(0.06, 0.02, 0.004), new MeshStandardMaterial({ color: '#d8261e' }), -0.46 + Math.sin(1.9) * 0.08, 0.79 + Math.cos(1.9) * 0.08, 0.557, 0, 0, -1.9)
  add(stat, new BoxGeometry(0.26, 0.14, 0.02), m.black, -0.16, 0.82, 0.54)
  add(stat, new TorusGeometry(0.05, 0.008, 6, 16), m.steel, -0.16 + 0.17, 0.62, 0.548)
  // coin emblem with a raised star
  add(stat, new CylinderGeometry(0.2, 0.2, 0.03, 32), goldD, 0.36, 0.74, 0.525, H)
  add(stat, new TorusGeometry(0.2, 0.022, 8, 32), gold, 0.36, 0.74, 0.54)
  add(stat, new TorusGeometry(0.15, 0.008, 6, 32), gold, 0.36, 0.74, 0.545)
  const st = new ConeGeometry(0.11, 0.03, 5)
  add(stat, st, gold, 0.36, 0.74, 0.55, H, 0, 0)
  // chute + tray
  add(stat, new BoxGeometry(0.42, 0.06, 0.32), m.steel, 0.36, 0.42, 0.66, 0.35)
  for (const s of [-1, 1]) add(stat, new BoxGeometry(0.03, 0.1, 0.32), m.steel, 0.36 + s * 0.2, 0.46, 0.66, 0.35)
  add(stat, new BoxGeometry(0.3, 0.16, 0.06), m.steelDark, 0.36, 0.48, 0.52)
  // side motor with cooling fins, pipe up to the hopper
  add(stat, new CylinderGeometry(0.22, 0.22, 0.42, 20), m.steelDark, 0.92, 0.62, 0, 0, 0, H)
  for (let i = 0; i < 7; i++) add(stat, new TorusGeometry(0.225, 0.016, 6, 24), m.steel, 0.76 + i * 0.05, 0.62, 0, 0, H, 0)
  add(stat, new CylinderGeometry(0.16, 0.18, 0.06, 20), m.steel, 1.14, 0.62, 0, 0, 0, H)
  add(stat, new CylinderGeometry(0.04, 0.04, 0.06, 10), m.black, 1.18, 0.62, 0, 0, 0, H)
  add(stat, new CylinderGeometry(0.05, 0.05, 0.75, 12), goldD, 0.92, 1.12, -0.3)
  add(stat, new TorusGeometry(0.12, 0.05, 8, 12, H), goldD, 0.8, 1.49, -0.3, 0, 0, 0)
  add(stat, new CylinderGeometry(0.04, 0.04, 0.55, 10), m.steel, -0.78, 0.7, -0.4)
  add(stat, new TorusGeometry(0.1, 0.04, 8, 12, H), m.steel, -0.68, 1.0, -0.4, 0, Math.PI, 0)
  // hopper: 4-sided funnel, dark inside, rim frame
  const hopper = new CylinderGeometry(0.78, 0.34, 0.72, 4, 1, true)
  add(stat, hopper, gold, 0, 1.57, 0, 0, Math.PI / 4)
  add(stat, new CylinderGeometry(0.76, 0.32, 0.7, 4, 1, true), inside, 0, 1.57, 0, 0, Math.PI / 4)
  add(stat, new CylinderGeometry(0.34, 0.34, 0.02, 4), m.black, 0, 1.22, 0, 0, Math.PI / 4)
  const r = 0.78 * Math.SQRT1_2
  for (const [x, z, ry] of [[0, r, 0], [0, -r, 0], [r, 0, H], [-r, 0, H]]) add(stat, new BoxGeometry(1.12, 0.05, 0.05), m.steel, x, 1.94, z, 0, ry, 0)
  const baked = bake(stat, true)
  grp.add(baked)

  // --- animated parts ---
  const blades = new Group()
  blades.position.y = 1.32
  add(blades, new CylinderGeometry(0.035, 0.035, 0.3, 10), m.steel, 0, 0.05, 0)
  for (let i = 0; i < 3; i++) {
    const b = add(blades, new BoxGeometry(0.5, 0.02, 0.09), m.steel, 0, 0.0 + i * 0.07, 0, 0.35, (i / 3) * Math.PI * 2, 0)
    b.position.set(Math.cos((i / 3) * Math.PI * 2) * 0.0, i * 0.07, 0)
  }
  grp.add(blades)
  const needle = new Group()
  needle.position.set(-0.46, 0.79, 0.56)
  add(needle, new BoxGeometry(0.008, 0.08, 0.006), m.black, 0, 0.035, 0)
  add(needle, new CylinderGeometry(0.012, 0.012, 0.01, 10), m.black, 0, 0, 0, H)
  grp.add(needle)
  const screen = add(grp, new BoxGeometry(0.22, 0.1, 0.005), new MeshStandardMaterial({ color: '#0a2a10', emissive: '#3aff6a', emissiveIntensity: 0.8 }), -0.16, 0.82, 0.553)
  const buttons = []
  ;['#ff3a2a', '#3aff5a', '#ffd23a'].forEach((c, i) => {
    const b = add(grp, new CylinderGeometry(0.032, 0.036, 0.03, 16), new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.3 }), -0.44 + i * 0.1, 0.6, 0.55, H)
    buttons.push(b)
  })
  const beaconBase = add(grp, new CylinderGeometry(0.08, 0.09, 0.06, 16), m.black, -0.6, 1.24, -0.42)
  const beaconMat = new MeshStandardMaterial({ color: '#ffae1a', emissive: '#ff8a00', emissiveIntensity: 0.3, transparent: true, opacity: 0.85, roughness: 0.15 })
  const beacon = add(grp, new SphereGeometry(0.075, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), beaconMat, -0.6, 1.27, -0.42)
  const reflector = add(grp, new BoxGeometry(0.1, 0.05, 0.01), m.steel, -0.6, 1.3, -0.42)
  void beaconBase

  let churnE = 0
  return {
    group: grp,
    hopperY: 1.9,
    update(dt, t, churn = 0) {
      churnE += (churn - churnE) * Math.min(1, dt * 4)
      blades.rotation.y += dt * (1.2 + churnE * 26)
      needle.rotation.z = 1.9 - 0.6 - Math.sin(t * 1.3) * 0.15 - churnE * (2.2 + Math.sin(t * 40) * 0.25)
      screen.material.emissiveIntensity = 0.6 + Math.sin(t * 3) * 0.15 + churnE * (0.8 + Math.random() * 0.6)
      buttons.forEach((b, i) => (b.material.emissiveIntensity = 0.3 + (Math.sin(t * (2 + i) + i * 2) > 0.3 ? 0.9 : 0) + churnE * 1.5 * (Math.sin(t * 18 + i * 2) > 0 ? 1 : 0)))
      beaconMat.emissiveIntensity = 0.25 + churnE * (2.5 + Math.sin(t * 20) * 1.5)
      reflector.rotation.y += dt * (0.5 + churnE * 14)
      // the whole machine rattles while it grinds
      const s = churnE * 0.022
      grp.children[0].position.set((Math.random() - 0.5) * s, Math.abs(Math.sin(t * 47)) * s, (Math.random() - 0.5) * s)
      blades.position.x = grp.children[0].position.x
    },
  }
}
