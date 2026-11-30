import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three'
import { KITCHEN } from '../config.js'
import { guideArrow, paintGuide } from './models.js'

// Where to go next: a bobbing yellow arrow over the goal and a trail of scrolling chevrons on the
// floor that routes through the doors between rooms (dough room / kitchen / front of house).
const MAX_SEGMENTS = 8 // street -> dough room crosses three doors
const FLOOR_Y = 0.03 // above the door mats (top 0.02), so the chevrons never fight them

export function roomOf(x, z) {
  const R = KITCHEN.rooms
  if (x < R.dough.x1 && z < R.dough.z1) return 'dough'
  if (z > R.front.z1) return 'outside'
  if (z > R.front.z0) return 'front'
  return 'kitchen'
}
// The rooms form a chain: dough room - kitchen - front of house - street.
const CHAIN = ['dough', 'kitchen', 'front', 'outside']

export function createGuide(root) {
  const R = KITCHEN.rooms
  const arrow = guideArrow()
  arrow.scale.setScalar(0.55)
  arrow.visible = false
  root.add(arrow)

  const canvas = paintGuide()
  const segs = []
  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = 4
    const mat = new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false })
    const plane = new Mesh(new PlaneGeometry(1, 1), mat)
    plane.rotation.x = -Math.PI / 2
    plane.renderOrder = 2
    const g = new Group()
    g.add(plane)
    g.position.y = FLOOR_Y
    g.visible = false
    root.add(g)
    segs.push({ g, plane, tex: t })
  }

  const pts = []
  // doors[i] joins CHAIN[i] (north, -Z) and CHAIN[i + 1] (south, +Z); all lie in walls along X
  const doors = [R.dough.door, R.front.door, R.front.street]
  function route(fx, fz, tx, tz) {
    pts.length = 0
    pts.push([fx, fz])
    let a = CHAIN.indexOf(roomOf(fx, fz))
    const b = CHAIN.indexOf(roomOf(tx, tz))
    while (a !== b) {
      const south = b > a
      const d = doors[south ? a : a - 1]
      // a point just before the door, then just through it
      pts.push([d[0], d[1] + (south ? -1.0 : 1.0)], [d[0], d[1] + (south ? 1.2 : -1.2)])
      a += south ? 1 : -1
    }
    pts.push([tx, tz])
    return pts
  }

  let scroll = 0
  return {
    // target: { at: [x, y, z] local arrow point, floor: [x, z] local approach point } or null
    update(dt, t, feet, target) {
      if (!target) {
        arrow.visible = false
        for (const s of segs) s.g.visible = false
        return
      }
      arrow.visible = true
      arrow.position.set(target.at[0], target.at[1] + 0.75 + Math.sin(t * 3.2) * 0.12, target.at[2])
      arrow.rotation.y = t * 1.6

      scroll -= dt * 1.4
      const p = route(feet.x, feet.z, target.floor[0], target.floor[1])
      // trim the start (under the player) and the end (at the goal)
      let n = 0
      for (let i = 0; i < p.length - 1 && n < MAX_SEGMENTS; i++) {
        let [ax, az] = p[i]
        let [bx, bz] = p[i + 1]
        let dx = bx - ax
        let dz = bz - az
        let L = Math.hypot(dx, dz)
        if (L < 0.05) continue
        const ux = dx / L
        const uz = dz / L
        if (i === 0) {
          const cut = Math.min(1.2, L)
          ax += ux * cut
          az += uz * cut
        }
        if (i === p.length - 2) {
          const cut = Math.min(0.9, Math.hypot(bx - ax, bz - az))
          bx -= ux * cut
          bz -= uz * cut
        }
        dx = bx - ax
        dz = bz - az
        L = Math.hypot(dx, dz)
        if (L < 0.4) continue
        const s = segs[n++]
        s.g.visible = true
        s.g.position.set((ax + bx) / 2, FLOOR_Y, (az + bz) / 2)
        s.g.rotation.y = Math.atan2(-dz, dx)
        s.plane.scale.set(L, 0.8, 1)
        s.tex.repeat.set(L / 0.8, 1)
        s.tex.offset.x = scroll
      }
      for (let i = n; i < MAX_SEGMENTS; i++) segs[i].g.visible = false
    },
  }
}
