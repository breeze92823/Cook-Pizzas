import {
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  MeshStandardMaterial,
  Mesh,
  BoxGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from 'three'
import { buildDefaultCharacter } from '../avatar/character.js'
import { makeAnimator } from '../avatar/animator.js'
import { LOBBY } from '../config.js'
import { sfx } from '../audio.js'

const { pads: PADS, plaza, boards, chest, classes } = LOBBY

// --- Look presets -------------------------------------------------------------------------
const LOOKS = {
  chef: { suit: '#f4f4f2', skin: '#f2c79a', hair: '#3a2a20', hat: 'chef', title: 'CHEF' },
  chefB: { suit: '#ecebe6', skin: '#c68e5f', hair: '#1c1410', hat: 'chef', title: 'CHEF' },
  chefC: { suit: '#f6f6f6', skin: '#ffe0bd', hair: '#d8a24a', hat: 'chef', title: 'CHEF' },
  deliverer: { suit: '#d92b2b', skin: '#f2c79a', hair: '#2a1d14', hat: 'cap', capColor: '#d92b2b', title: 'DELIVERER' },
  delivererB: { suit: '#c32323', skin: '#b87b50', hair: '#111', hat: 'cap', capColor: '#c32323', title: 'DELIVERER' },
  boss: { suit: '#ff74c9', skin: '#f2c79a', hair: '#2a1d14', hat: 'crown', title: 'THE BOSS' },
  guy: { suit: '#ff9a2a', skin: '#e2ac7a', hair: '#4a2f1c', hat: 'cap', capColor: '#ff9a2a', title: 'PIZZA GUY' },
  classes: { suit: '#d92b2b', skin: '#f2c79a', hair: '#2a1d14', hat: 'chefRed', title: 'CLASSES' },
}
const hexOf = (c) => `#${c.getHexString()}`
const mats = new Map()
function mat(color) {
  if (!mats.has(color)) mats.set(color, new MeshStandardMaterial({ color, roughness: 0.65 }))
  return mats.get(color)
}
const hatGeo = {
  chefBand: new CylinderGeometry(0.78, 0.72, 0.8, 14),
  chefPuff: new SphereGeometry(0.98, 14, 10),
  capDome: new SphereGeometry(0.88, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  capBrim: new BoxGeometry(1.0, 0.1, 0.8),
  crownBase: new CylinderGeometry(0.8, 0.84, 0.45, 12),
  crownTip: new ConeGeometry(0.15, 0.4, 5),
}

export function makeCharacter(look) {
  const root = buildDefaultCharacter()
  const remap = { '#2f6fd0': look.suit, '#f2c79a': look.skin, '#4a2f1c': look.hair }
  root.traverse((o) => {
    if (o.isMesh) {
      const to = remap[hexOf(o.material.color)]
      if (to) o.material = mat(to)
    }
  })
  const neck = root.nodes.Neck1
  const add = (geo, color, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new Mesh(geo, mat(color))
    m.position.set(x, y, z)
    m.scale.set(sx, sy, sz)
    m.castShadow = true
    neck.add(m)
    return m
  }
  if (look.hat === 'chef' || look.hat === 'chefRed') {
    const c = look.hat === 'chef' ? '#ffffff' : '#ff4a4a'
    add(hatGeo.chefBand, c, 0, 1.9, 0)
    add(hatGeo.chefPuff, c, 0, 2.55, 0, 1, 0.72, 1)
  } else if (look.hat === 'cap') {
    add(hatGeo.capDome, look.capColor, 0, 1.45, 0, 1, 0.8, 1)
    add(hatGeo.capBrim, look.capColor, 0, 1.5, 0.78)
  } else if (look.hat === 'crown') {
    add(hatGeo.crownBase, '#ffd23a', 0, 1.7, 0)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      add(hatGeo.crownTip, '#ffd23a', Math.cos(a) * 0.62, 2.1, Math.sin(a) * 0.62)
    }
  }
  return root
}

// --- Name tag ---------------------------------------------------------------------------------------
export function nameTag(name, title) {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 130
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const draw = () => {
    const x = c.getContext('2d')
    x.clearRect(0, 0, 384, 130)
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineJoin = 'round'
    x.font = '700 30px Fredoka, "Arial Black", sans-serif'
    x.lineWidth = 7
    x.strokeStyle = 'rgba(8,12,24,0.95)'
    x.strokeText(title, 192, 28)
    x.fillStyle = '#c9d4f0'
    x.fillText(title, 192, 28)
    let size = 52
    x.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
    while (x.measureText(name).width > 360 && size > 18) {
      size -= 2
      x.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
    }
    x.lineWidth = 9
    x.strokeText(name, 192, 82)
    x.fillStyle = '#fff'
    x.fillText(name, 192, 82)
    t.needsUpdate = true
  }
  draw()
  document.fonts?.load?.('700 30px Fredoka').then(draw).catch(() => {})
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }))
  s.scale.set(3.0, 1.02, 1)
  s.renderOrder = 9
  return s
}

// --- Obstacles for wandering -------------------------------------------------------------------------
const boxes = []
for (const z of boards.z) boxes.push([boards.x - 1.6, boards.x + 1.6, z - 2.6, z + 2.6])
boxes.push([chest.x - 3.4, chest.x + 3.4, chest.z - 3.4, chest.z + 3.4])
boxes.push([classes.x - 1, classes.x + 4.6, classes.z - 1.5, classes.z + 3.5])
boxes.push([16.3, 99, -99, 99])
for (const z of PADS.z) boxes.push([PADS.x - 3.1, PADS.x + 3.1, z - 3.1, z + 3.1])
boxes.push([-12, -7.5, 3, 15], [-12, -7.5, -49, -40]) // benches/bins edge
const blocked = (x, z) => boxes.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3])
const segBlocked = (ax, az, bx, bz) => {
  for (let i = 1; i <= 8; i++) if (blocked(ax + ((bx - ax) * i) / 8, az + ((bz - az) * i) / 8)) return true
  return false
}

const ZONES = {
  plaza: { x0: plaza.x0 + 1, x1: -9, z0: plaza.z0 + 2, z1: plaza.z1 - 1 },
  front: { x0: 7.6, x1: 16, z0: -41, z1: 3 },
}
const rnd = (a, b) => a + Math.random() * (b - a)
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function createNpcs(scene, fx, traffic, pizzeria) {
  const root = new Group()
  scene.add(root)
  const list = []

  function spawn(look, name, opts = {}) {
    const g = new Group()
    const char = makeCharacter(look)
    g.add(char)
    const tag = nameTag(name, look.title)
    tag.position.set(0, 2.85, 0)
    g.add(tag)
    g.position.set(opts.x, 0, opts.z)
    g.rotation.order = 'YXZ'
    root.add(g)
    const npc = {
      g,
      char,
      tag,
      name,
      title: look.title,
      animator: makeAnimator(char),
      zone: opts.zone ?? 'plaza',
      kind: opts.kind ?? 'wander',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw ?? rnd(0, 6.28),
      tx: opts.x,
      tz: opts.z,
      speed: 0,
      cruise: rnd(2.4, 3.4),
      pause: rnd(0.5, 3),
      state: 'idle',
      vy: 0,
      y: 0,
      fly: null,
      hitCooldown: 0,
      hop: rnd(2, 6),
      pad: opts.pad ?? -1,
      cross: rnd(6, 16),
      interact: opts.interact ?? true,
      action: opts.action ?? null,
    }
    list.push(npc)
    return npc
  }

  // --- The crowd ---------------------------------------------------------------------------------
  spawn(LOOKS.classes, 'Classes', { x: classes.x, z: classes.z, yaw: Math.PI / 2, kind: 'stand', interact: true, action: 'classes' })
  const padNpcs = [
    [0, LOOKS.chef, 'sage_luv', 0],
    [1, LOOKS.chefB, 'Cool_Chef88', -1.1],
    [1, LOOKS.chefC, 'Nikko_', 1.1],
    [2, LOOKS.deliverer, 'PoggyDelivers', 0],
  ]
  for (const [pi, look, name, dz] of padNpcs) {
    spawn(look, name, { x: PADS.x, z: PADS.z[pi] + dz, yaw: Math.PI / 2, kind: 'pad', pad: pi })
    pizzeria.occupy(pi, 1)
  }
  const zonePick = (zone) => {
    const z = ZONES[zone]
    for (let i = 0; i < 12; i++) {
      const x = rnd(z.x0, z.x1)
      const zz = rnd(z.z0, z.z1)
      if (!blocked(x, zz)) return [x, zz]
    }
    return null
  }
  const wanderers = [
    [LOOKS.boss, 'belen_boss', 'plaza'],
    [LOOKS.guy, 'Noah_Pizza', 'plaza'],
    [LOOKS.chefB, 'amialyxx', 'plaza'],
    [LOOKS.delivererB, 'fry_rider', 'plaza'],
    [LOOKS.chef, 'cat_lover_09', 'plaza'],
    [LOOKS.chefC, 'Dough_Dan', 'front'],
    [LOOKS.deliverer, 'ZoomZoom', 'front'],
  ]
  for (const [look, name, zone] of wanderers) {
    const p = zonePick(zone) ?? [-20, 0]
    spawn(look, name, { x: p[0], z: p[1], zone })
  }
  // two jaywalkers who cross the road every so often (and sometimes get a surprise)
  for (const npc of list.slice(-2)) npc.kind = 'jay'

  const startFly = (npc, car, power) => {
    npc.fly = { t: 0, spin: rnd(7, 11) * (Math.random() < 0.5 ? -1 : 1), tumble: 0 }
    npc.state = 'fly'
    npc.vx = car.dir === 0 ? 0 : (Math.random() - 0.5) * 6
    npc.vz = car.dir * car.speed * 0.8
    npc.vy = rnd(9, 12)
    npc.y = 0.1
    npc.hitCooldown = 3
    fx.burst(npc.x, 1.1, npc.z, { n: 18, speed: [2, 6], up: 2, colors: ['#ffe27a', '#ffffff', '#ff9a3a'], life: [0.3, 0.7], size: [0.2, 0.45], gravity: -6 })
    sfx.hit(power)
  }

  const out = { list, spawn }
  out.update = (dt, t, listener) => {
    for (const n of list) {
      n.hitCooldown = Math.max(0, n.hitCooldown - dt)
      if (n.state === 'fly') {
        n.vy -= 22 * dt
        n.y += n.vy * dt
        n.x += n.vx * dt
        n.z += n.vz * dt
        n.vx *= 1 - 0.8 * dt
        n.vz *= 1 - 0.8 * dt
        n.fly.tumble += n.fly.spin * dt
        n.g.rotation.x = n.fly.tumble
        n.animator?.update(dt, { grounded: false, speed: 0, verticalVelocity: n.vy, turn: 0 })
        if (n.y <= 0 && n.vy < 0) {
          n.y = 0
          n.state = 'down'
          n.pause = 1.1
          const a = n.fly.tumble
          n.fly.land = a
          n.fly.targetA = -Math.PI / 2 + Math.PI * 2 * Math.round((a + Math.PI / 2) / (Math.PI * 2))
          fx.burst(n.x, 0.15, n.z, { n: 10, speed: [1.5, 4], life: [0.4, 0.8], size: [0.8, 1.4], color: '#9aa0b4', gravity: 0.5, drag: 2, shape: 0, layer: 'soft', ring: true, grow: 1.4 })
          sfx.land()
        }
      } else if (n.state === 'down') {
        n.pause -= dt
        const k = Math.min(1, (1.1 - n.pause) / 0.15)
        n.g.rotation.x = n.fly.land + (n.fly.targetA - n.fly.land) * k
        n.animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
        if (Math.random() < dt * 8) fx.glow.emit({ pos: [n.x + Math.cos(t * 9) * 0.6, 2.0, n.z + Math.sin(t * 9) * 0.6], life: 0.3, size: 0.28, color: '#ffe27a', shape: 1 })
        if (n.pause <= 0) {
          n.state = 'idle'
          n.g.rotation.x = 0
          n.pause = 1
          n.fly = null
          sfx.recover()
          fx.burst(n.x, 1, n.z, { n: 8, speed: [1, 3], colors: ['#ffe27a', '#fff'], life: [0.3, 0.6], size: [0.2, 0.35], gravity: -3 })
          // walk away from the road after a tumble
          n.zone = n.x < 0 ? 'plaza' : 'front'
          n.kind = n.kind === 'jay' ? 'jay' : n.kind
        }
      } else {
        // --- walking logic --------------------------------------------------------------------
        let moving = false
        if (n.kind === 'stand' || n.kind === 'pad') {
          n.hop -= dt
          if (n.kind === 'pad' && n.hop < 0 && n.state === 'idle') {
            n.state = 'hop'
            n.vy = 7.5
            n.hop = rnd(4, 9)
          }
        } else {
          n.pause -= dt
          if (n.state === 'idle' && n.pause <= 0) {
            // jaywalkers sometimes cross; everyone else wanders their zone
            if (n.kind === 'jay' && (n.cross -= 1) <= 0) {
              n.cross = rnd(2, 5)
              const side = n.x < 0 ? 1 : -1
              n.tx = side * (road.halfWidth + 1.6)
              n.tz = n.z + rnd(-3, 3)
              n.cruiseNow = 5.5
              n.state = 'cross'
            } else {
              const p = zonePick(n.zone)
              if (p && !segBlocked(n.x, n.z, p[0], p[1])) {
                n.tx = p[0]
                n.tz = p[1]
                n.cruiseNow = n.cruise
                n.state = 'walk'
              } else n.pause = 0.3
            }
          }
          if (n.state === 'walk' || n.state === 'cross') {
            const dx = n.tx - n.x
            const dz = n.tz - n.z
            const d = Math.hypot(dx, dz)
            if (d < 0.4) {
              if (n.state === 'cross') n.zone = n.x < 0 ? 'plaza' : 'front'
              n.state = 'idle'
              n.pause = rnd(1.5, 5)
              n.speed = 0
            } else {
              n.speed += ((n.cruiseNow ?? n.cruise) - n.speed) * (1 - Math.exp(-6 * dt))
              const step = Math.min(d, n.speed * dt)
              const nx = n.x + (dx / d) * step
              const nz = n.z + (dz / d) * step
              if (n.state === 'walk' && blocked(nx, nz)) {
                n.state = 'idle'
                n.pause = 0.4
                n.speed = 0
              } else {
                n.x = nx
                n.z = nz
                moving = true
                n.yaw += wrapPi(Math.atan2(dx, dz) - n.yaw) * (1 - Math.exp(-10 * dt))
              }
            }
          } else n.speed = 0
        }
        if (n.state === 'hop') {
          n.vy -= 22 * dt
          n.y = Math.max(0, n.y + n.vy * dt)
          if (n.y === 0 && n.vy < 0) n.state = 'idle'
          n.animator?.update(dt, { grounded: n.y === 0, speed: 0, verticalVelocity: n.vy, turn: 0 })
        } else {
          n.animator?.update(dt, { grounded: true, speed: moving ? n.speed : 0, verticalVelocity: 0, turn: 0 })
        }
        // cars hit anyone in the road
        if (n.hitCooldown <= 0 && Math.abs(n.x) < road.halfWidth + 1) {
          const car = traffic.hitTest(n.x, n.y, n.z, 0.55)
          if (car) startFly(n, car, 0.5)
        }
      }
      n.g.position.set(n.x, n.y, n.z)
      if (n.state !== 'fly' && n.state !== 'down') n.g.rotation.x = 0
      n.g.rotation.y = n.yaw
    }
  }

  // Nearest NPC the player can interact with (E), within range and not mid-tumble.
  out.nearest = (px, pz, range = 5) => {
    let best = null
    let bd = range * range
    for (const n of list) {
      if (!n.interact || n.state === 'fly' || n.state === 'down') continue
      const d = (n.x - px) ** 2 + (n.z - pz) ** 2
      if (d < bd) {
        bd = d
        best = n
      }
    }
    return best
  }
  return out
}

const road = LOBBY.road
export const tmpColor = new Color()
