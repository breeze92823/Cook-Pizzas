import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three'
import { KITCHEN } from '../config.js'
import { nameTag } from '../lobby/npcs.js'
import { disposeHuman, makeHuman, pose, randomLook, setMood, updateFace } from './human.js'
import { makeAnimator } from '../avatar/animator.js'
import { sfx } from '../audio.js'
import { pizzaBox } from './models.js'
import { makeAnomalous } from './anomaly.js'

// Customers (detailed people from human.js, a random outfit each) walk along the sidewalk, in
// through the glass doors (which swing open for anyone close), queue at the counter with a "pizza
// please" bubble while glancing at you, take the pizza in a box, say something nice, hop with joy
// and walk back out. VIP customers (rung in with the counter bell) wear a crown and pay
// KITCHEN.bell.mult times as much.
//
// Shooting (index.js): an anomaly hit is knocked back, flails, glitches, implodes and pops
// (`shoot`); a real customer hit is knocked out cold (`kill`): they fly back, slam down and lie
// there with X eyes, everyone else panics, and NO new customers come until the body is carried
// (`carry`) to the Golden Mixer. Bodies can be dropped (`dropBody`) and picked up again.

const NAMES = ['Milo', 'Ava_Bakes', 'pizzafan42', 'Noah', 'CheesyLuna', 'Kai', 'Zara', 'TomatoTim', 'Ivy', 'Leo_TheHungry', 'Nina', 'crustlord', 'Omar', 'Pip', 'Rosa', 'Theo99']
const THANKS = ['Have a great day!', 'Smells amazing!', 'Thank you!!', 'Best pizza in town!', 'Yum yum!', "I'll be back!", 'Perfect crust!']

// Rounded speech bubble with text (or a pizza icon when text is empty).
function bubbleTexture(text) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 192
  const x = c.getContext('2d')
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const draw = () => {
    x.clearRect(0, 0, 512, 192)
    const w = text ? 480 : 150
    const l = (512 - w) / 2
    x.fillStyle = '#ffffff'
    x.strokeStyle = '#1b1230'
    x.lineWidth = 8
    x.beginPath()
    x.roundRect(l, 14, w, 128, 40)
    x.moveTo(236, 140)
    x.lineTo(256, 178)
    x.lineTo(276, 140)
    x.fill()
    x.stroke()
    x.fillRect(240, 132, 32, 12)
    if (text) {
      x.fillStyle = '#1b1230'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      let size = 58
      x.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
      while (x.measureText(text).width > w - 50 && size > 20) {
        size -= 2
        x.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
      }
      x.fillText(text, 256, 80)
    } else {
      const dot = (px, py, r, col) => {
        x.fillStyle = col
        x.beginPath()
        x.arc(px, py, r, 0, Math.PI * 2)
        x.fill()
      }
      dot(256, 78, 50, '#e9a43c')
      dot(256, 78, 40, '#ffd36a')
      for (const [px, py] of [[240, 62], [274, 66], [256, 98], [234, 92], [280, 94]]) dot(px, py, 8, '#d63a1f')
    }
    t.needsUpdate = true
  }
  draw()
  document.fonts?.load?.('700 58px Fredoka').then(draw).catch(() => {})
  return t
}
const wantTex = bubbleTexture('')

// Poses (bone -> [x, y, z] local radians; +x swings a limb backward / tips the spine forward).
const POSE_DEAD = {
  Spine1: [0, 0, 0.06],
  Neck1: [0.15, 0.55, 0.1],
  ArmL1: [-0.3, 0, 1.35],
  ArmR1: [-0.15, 0, -1.2],
  ForeL: [-0.5, 0, 0],
  ForeR: [-0.25, 0, 0],
  LegL1: [-0.08, 0, 0.18],
  LegR1: [-0.22, 0, -0.12],
  LegL2: [0.15],
  LegR2: [0.4],
}
const POSE_CARRY = {
  Spine1: [1.15, 0, 0],
  Spine2: [0.35, 0, 0],
  Neck1: [0.5, 0, 0],
  ArmL1: [-2.9, 0, 0.12],
  ArmR1: [-3.0, 0, -0.12],
  ForeL: [-0.2],
  ForeR: [-0.3],
  LegL1: [-1.3, 0, 0.08],
  LegR1: [-1.15, 0, -0.08],
  LegL2: [0.35],
  LegR2: [0.5],
}
const BODY_STATES = new Set(['fall', 'dead', 'carried', 'mixed'])
const easeOutBounce = (x) => {
  const n = 7.5625
  const d = 2.75
  if (x < 1 / d) return n * x * x
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375
  return n * (x -= 2.625 / d) * x + 0.984375
}

// hooks: { onArrive(c), onGotYou(c), anomalyChance(), onPop(c), onFallen(c) } (read late, may be filled after creation)
export function createCustomers(root, room, hooks = {}) {
  const K = KITCHEN
  const C = K.customers
  const st = K.rooms.front.street[0] // x of the front door
  const fz = K.rooms.front.z1
  const walkZ = fz + 3
  const list = []
  let timer = C.first
  let nameIdx = Math.floor(Math.random() * NAMES.length)
  const spots = K.queue.map(([x, z]) => ({ x, z, who: null }))
  let vipQueued = 0
  let anomalyQueued = null // null, or { tutorial }

  function spawn(vip = false, anomaly = null) {
    const spot = spots.find((s) => !s.who)
    if (!spot) return false
    const char = makeHuman(randomLook(vip))
    const weird = anomaly ? makeAnomalous(char) : null
    const g = new Group()
    g.add(char)
    root.add(g)
    const name = NAMES[nameIdx++ % NAMES.length]
    // type + order (index.js makeCustomer): { kind, order, title, text, patience, scale }
    const info = hooks.makeCustomer?.(name, vip, anomaly) ?? { kind: 'normal', order: null, title: vip ? 'VIP CUSTOMER' : 'CUSTOMER', text: '', patience: 0, scale: 1 }
    if (info.scale !== 1) char.scale.multiplyScalar(info.scale)
    const tag = nameTag(name, anomaly ? 'CUSTOMER' : info.title)
    tag.position.y = (vip ? 2.4 : 2.2) * (info.scale < 1 ? 0.8 : 1)
    tag.scale.multiplyScalar(0.7)
    g.add(tag)
    const bubble = new Sprite(new SpriteMaterial({ map: info.text ? bubbleTexture(info.text) : wantTex, transparent: true, depthWrite: false }))
    if (info.text) bubble.scale.set(2.2, 0.82, 1)
    else bubble.scale.set(1.2, 0.45, 1)
    bubble.position.y = tag.position.y + 0.55
    bubble.visible = false
    g.add(bubble)
    const box = pizzaBox()
    box.scale.setScalar(0.42)
    box.position.set(0, 1.16, 0.4)
    box.visible = false
    g.add(box)
    const side = Math.random() < 0.5 ? -1 : 1
    const c = {
      group: g,
      char,
      name,
      vip,
      tag,
      bubble,
      box,
      animator: makeAnimator(char),
      spot,
      side,
      path: [[st + side * 6, walkZ], [st, walkZ], [st, fz + 1.2], [st, fz - 1.6], [spot.x, spot.z]],
      x: st + side * 18,
      z: walkZ,
      yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2,
      state: 'in',
      t: 0,
      hop: 0,
      speed: 0,
      pop: 0,
      anomaly: !!anomaly,
      tutorial: !!anomaly?.tutorial,
      kind: anomaly ? 'anomaly' : info.kind,
      order: anomaly ? null : info.order,
      patience: info.patience,
      flickT: 1 + Math.random() * 2,
      weird,
      waitT: 0,
      twitch: 0,
      look: 0,
      kb: { x: 0, z: 0, v: 0 },
      lift: 0,
      flash: 0,
      head: false,
    }
    g.position.set(c.x, 0, c.z)
    spot.who = c
    list.push(c)
    return true
  }

  function walk(c, dt) {
    const target = c.path[0]
    if (!target) return true
    const dx = target[0] - c.x
    const dz = target[1] - c.z
    const d = Math.hypot(dx, dz)
    const step = C.walk * (c.state === 'out' ? 1.15 : c.state === 'flee' ? 2.4 : 1) * dt
    if (d <= step) {
      c.x = target[0]
      c.z = target[1]
      c.path.shift()
    } else {
      c.x += (dx / d) * step
      c.z += (dz / d) * step
      const want = Math.atan2(dx, dz)
      c.yaw += Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw)) * Math.min(1, dt * 10)
    }
    c.speed = C.walk * (c.state === 'flee' ? 2.4 : 1)
    return c.path.length === 0
  }

  function despawn(c) {
    const i = list.indexOf(c)
    if (i < 0) return
    c.group.parent?.remove(c.group)
    if (c.bubble.material.map !== wantTex) c.bubble.material.map.dispose()
    c.bubble.material.dispose()
    c.tag.material.map?.dispose()
    c.tag.material.dispose()
    disposeHuman(c.char)
    if (c.spot.who === c) c.spot.who = null
    list.splice(i, 1)
  }
  function say(c, text, scale = 2.4) {
    if (c.bubble.material.map !== wantTex) c.bubble.material.map.dispose()
    c.bubble.material.map = bubbleTexture(text)
    c.bubble.scale.set(scale, scale * 0.375, 1)
    c.bubble.visible = true
    c.pop = 0
  }
  const shootable = (c) => c.state === 'in' || c.state === 'wait' || c.state === 'happy' || c.state === 'out' || c.state === 'flee' || c.state === 'paying'
  function hideUi(c) {
    c.bubble.visible = false
    c.tag.visible = false
    c.box.visible = false
    if (c.spot.who === c) c.spot.who = null
  }
  // Turn to face back along the shot and get pushed along it.
  function knock(c, dx, dz, v) {
    const l = Math.hypot(dx, dz) || 1
    c.kb.x = dx / l
    c.kb.z = dz / l
    c.kb.v = v
    c.yaw = Math.atan2(-c.kb.x, -c.kb.z)
    c.t = 0
    c.flash = 1
    c.hop = 0
    c.char.position.set(0, 0, 0)
  }
  function scare(c) {
    if (c.anomaly || BODY_STATES.has(c.state) || c.state === 'flee' || c.state === 'shot' || c.state === 'vanish') return
    c.state = 'flee'
    c.hop = 0
    c.box.visible = false
    if (c.spot.who === c) c.spot.who = null
    say(c, pickScream())
    setMood(c.char, 'scared')
    c.path = c.z > fz ? [[st - c.side * 34, walkZ]] : [[st, fz - 1.6], [st, fz + 1.2], [st, walkZ], [st - c.side * 34, walkZ]]
  }
  const SCREAMS = ['AAAH!! HELP!', 'RUN!!!', 'HE HAS A GUN!', 'NOPE NOPE NOPE', 'CALL THE COPS!', 'MOMMY!!']
  const pickScream = () => SCREAMS[Math.floor(Math.random() * SCREAMS.length)]

  const api = {
    list,
    // A body lies around (or is being carried): the shop is closed to new customers.
    get blocked() {
      return list.some((c) => BODY_STATES.has(c.state))
    },
    bodies: () => list.filter((c) => c.state === 'dead'),
    // The next customer is an anomaly (tutorial: it never attacks).
    callAnomaly(tutorial = false) {
      if (!spawn(false, { tutorial })) anomalyQueued = { tutorial }
    },
    // First customer hit by the ray (root-local origin + unit dir) within maxD, or null.
    // { c, d, y } with y the hit height above their feet (head shots: y > ~1.5).
    rayHit(ox, oy, oz, dx, dy, dz, maxD, r = KITCHEN.anomaly.hitRadius) {
      let best = null
      let bt = maxD
      let by = 0
      const a = dx * dx + dz * dz
      if (a < 1e-6) return null
      for (const c of list) {
        if (!shootable(c)) continue
        const px = ox - c.x
        const pz = oz - c.z
        const b = 2 * (px * dx + pz * dz)
        const cc = px * px + pz * pz - r * r
        const disc = b * b - 4 * a * cc
        if (disc < 0) continue
        const sq = Math.sqrt(disc)
        let tt = (-b - sq) / (2 * a)
        if (tt < 0) tt = (-b + sq) / (2 * a)
        if (tt < 0 || tt > bt) continue
        // the whole body height (and a little over the head)
        const y = oy + tt * dy - c.hop
        if (y < 0.1 || y > 2.0) continue
        bt = tt
        best = c
        by = y
      }
      return best ? { c: best, d: bt, y: by } : null
    },
    // An anomaly is caught: blasted back, flails, glitches, implodes and pops (hooks.onPop).
    shoot(c, dx, dz, head = false) {
      hideUi(c)
      c.state = 'shot'
      c.head = head
      knock(c, dx, dz, head ? 6.5 : 5.5)
      c.char.userData.body.emissive.set('#ffffff')
    },
    // A real customer gets shot: knocked out cold (lies there until carried to the mixer).
    kill(c, dx, dz) {
      hideUi(c)
      c.state = 'fall'
      knock(c, dx, dz, 4)
      setMood(c.char, 'dead')
      c.char.userData.body.emissive.set('#ff6a4a')
      c.path = []
    },
    // Everyone (real people) runs out screaming.
    panic() {
      for (const c of list) if (c.state === 'in' || c.state === 'wait' || c.state === 'happy' || c.state === 'out') scare(c)
    },
    // An anomaly left too long gets you (index.js plays the scare).
    vanish(c) {
      c.state = 'vanish'
      c.t = 0
      hideUi(c)
    },
    // A real customer got shot at (legacy: a miss that scared them).
    scare,
    // The body is picked up (index.js parents and places the group).
    carry(c) {
      c.state = 'carried'
      c.t = 0
      c.char.rotation.set(0, 0, 0)
      c.char.position.set(0, 0, 0)
      pose(c.char, POSE_CARRY)
    },
    // Put down at (x, z) root-local, lying on its back.
    dropBody(c, x, z, yaw) {
      if (c.group.parent !== root) root.attach(c.group)
      c.group.rotation.set(0, 0, 0)
      c.group.scale.setScalar(1)
      c.state = 'fall'
      c.x = x
      c.z = z
      c.yaw = yaw
      c.t = 0.3
      c.kb.v = 0
      c.lift = 0.6
    },
    remove: despawn,
    // A VIP comes next (the counter bell).
    callVip() {
      if (!spawn(true)) vipQueued++
    },
    say,
    // The waiting customer closest to (x, z) (local), within `reach`.
    nearest(x, z, reach) {
      let best = null
      let bd = reach
      for (const c of list) {
        if (c.state !== 'wait') continue
        const d = Math.hypot(c.x - x, c.z - z)
        if (d < bd) {
          bd = d
          best = c
        }
      }
      return best
    },
    waitingCount: () => list.filter((c) => c.state === 'wait').length,
    // Root-local point the pizza flies to (their hands).
    handAt(c, out) {
      return out.set(c.x + Math.sin(c.yaw) * 0.4, 1.16, c.z + Math.cos(c.yaw) * 0.4)
    },
    // A customer who gave up: walks out without a pizza, grumbling.
    leaveAngry(c, text) {
      c.state = 'happy'
      c.t = 0
      c.box.visible = false
      c.spot.who = null
      if (c.bubble.material.map !== wantTex) c.bubble.material.map.dispose()
      c.bubble.material.map = bubbleTexture(text)
      c.bubble.scale.set(2.4, 0.9, 1)
      c.bubble.visible = true
      c.pop = 0
      sfx.error()
    },
    // line: their reaction (stars, a wrong order, the critic), else a random thank-you
    serve(c, line = null) {
      c.state = 'happy'
      c.t = 0
      c.box.visible = true
      c.spot.who = null
      if (c.bubble.material.map !== wantTex) c.bubble.material.map.dispose()
      c.bubble.material.map = bubbleTexture(line || THANKS[Math.floor(Math.random() * THANKS.length)])
      c.bubble.scale.set(2.4, 0.9, 1)
      c.bubble.visible = true
      c.pop = 0
      setMood(c.char, 'happy')
      sfx.chime()
    },
    update(dt, t, player) {
      const closed = api.blocked || !!hooks.closed?.() // a body lies around / monster hours (no new customers)
      if (!closed) {
        timer -= dt
        if (timer <= 0) {
          timer = (C.every[0] + Math.random() * (C.every[1] - C.every[0])) / (hooks.rate?.() ?? 1)
          if (anomalyQueued) {
            if (spawn(false, anomalyQueued)) anomalyQueued = null
          } else if (vipQueued > 0) spawn(true) && vipQueued--
          else spawn(false, Math.random() < (hooks.anomalyChance?.() ?? 0) ? { tutorial: false } : null)
        }
        if (anomalyQueued && spots.some((s) => !s.who) && spawn(false, anomalyQueued)) anomalyQueued = null
        if (vipQueued > 0 && spots.some((s) => !s.who) && spawn(true)) vipQueued--
      } else timer = Math.max(timer, 2.5) // a short beat after the body is gone
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i]
        const n = c.char.nodes
        const body = c.char.userData.body
        c.speed = 0
        c.pop = Math.min(1, c.pop + dt * 5)
        if (c.flash > 0) {
          c.flash = Math.max(0, c.flash - dt * 5)
          body.emissiveIntensity = c.flash * 1.6
          if (c.flash <= 0 && c.state !== 'shot') body.emissive.set('#000000')
        }
        if (c.state === 'in') {
          if (walk(c, dt)) {
            c.state = 'wait'
            c.bubble.visible = true
            c.pop = 0
            c.waitT = 0
            hooks.onArrive?.(c)
          }
        } else if (c.state === 'wait') {
          c.yaw += Math.atan2(Math.sin(Math.PI - c.yaw), Math.cos(Math.PI - c.yaw)) * Math.min(1, dt * 6)
          c.waitT += dt
          // a kid gives up after their patience runs out
          if (c.patience && !c.anomaly && c.waitT > c.patience) {
            api.leaveAngry(c, 'Too slow!')
            hooks.onLeft?.(c)
            continue
          }
          // anomalies' name tags flicker now and then (a tell)
          if (c.anomaly && !c.tutorial) {
            c.flickT -= dt
            c.tag.visible = c.flickT > 0 || c.flickT < -0.12
            if (c.flickT < -0.12) c.flickT = 1.2 + Math.random() * 2.5
          }
          // an anomaly (not the tutorial one) left alone too long gets you
          if (c.anomaly && !c.tutorial && c.waitT > K.anomaly.patience) {
            hooks.onGotYou?.(c)
            c.state = 'vanish'
            c.t = 0.3
            hideUi(c)
          }
        } else if (c.state === 'vanish') {
          c.t += dt
          const k = Math.min(1, c.t / 0.7)
          const s0 = c.char.userData.s0 ?? (c.char.userData.s0 = c.char.scale.x)
          c.char.scale.set(s0 * (1 - k * 0.9), s0 * (1 + k * 1.4), s0 * (1 - k * 0.9))
          c.char.position.x = (Math.random() - 0.5) * 0.14 * (1 - k)
          if (k >= 1) {
            despawn(c)
            continue
          }
        } else if (c.state === 'shot') {
          // blasted back + up, flailing; glitching; then implodes and pops
          c.t += dt
          const T = c.t
          c.kb.v *= Math.exp(-3.2 * dt)
          c.x += c.kb.x * c.kb.v * dt
          c.z += c.kb.z * c.kb.v * dt
          c.hop = Math.sin(Math.min(1, T / 0.62) * Math.PI) * (c.head ? 0.75 : 0.55)
          const tilt = Math.min(1, T / 0.3)
          c.char.rotation.x = -tilt * (c.head ? 1.25 : 0.95) - Math.max(0, T - 0.3) * 0.6
          const fl = Math.sin(T * 38)
          pose(c.char, {
            Spine1: [-0.4 * tilt, fl * 0.1, 0],
            Spine2: [-0.3 * tilt, 0, 0],
            Neck1: [-0.9 * tilt + fl * 0.2, fl * 0.4, 0.3],
            ArmL1: [-2.6 + fl * 0.5, 0, 0.5],
            ArmR1: [-2.4 - fl * 0.5, 0, -0.5],
            ForeL: [-0.6 + fl * 0.4],
            ForeR: [-0.6 - fl * 0.4],
            LegL1: [-0.9 + fl * 0.4, 0, 0.2],
            LegR1: [-0.3 - fl * 0.4, 0, -0.2],
            LegL2: [1.1],
            LegR2: [0.6],
          })
          // glitch: jitter, flicker to black / purple
          const g = Math.min(1, T / 0.45)
          c.char.position.set((Math.random() - 0.5) * 0.12 * g, 0, (Math.random() - 0.5) * 0.12 * g)
          body.emissive.set(Math.random() < 0.5 ? '#ff1a4a' : '#8a2aff')
          body.emissiveIntensity = c.flash * 2 + g * (0.4 + Math.random() * 1.4)
          if (c.weird) for (const e of c.weird.eyes) e.scale.set(0.03 + g * 0.03, 0.04 + g * 0.04, 0.01)
          if (T > 0.62) {
            // implode: squeeze thin and tall, spin
            const k = Math.min(1, (T - 0.62) / 0.26)
            const s0 = c.char.userData.s0 ?? (c.char.userData.s0 = c.char.scale.x)
            c.char.scale.set(s0 * (1 - k * 0.97), s0 * (1 + k * 0.8), s0 * (1 - k * 0.97))
            c.char.rotation.y += dt * 40 * k
            body.emissiveIntensity = 3 + k * 6
            if (k >= 1) {
              hooks.onPop?.(c)
              despawn(c)
              continue
            }
          }
        } else if (c.state === 'fall') {
          // knocked out: flies back, slams down flat on its back with a bounce
          c.t += dt
          c.kb.v *= Math.exp(-4 * dt)
          c.x += c.kb.x * c.kb.v * dt
          c.z += c.kb.z * c.kb.v * dt
          const k = Math.min(1, c.t / 0.62)
          const b = easeOutBounce(k)
          c.char.rotation.x = -b * (Math.PI / 2)
          c.lift = 0.12 * b
          c.hop = Math.sin(Math.min(1, c.t / 0.3) * Math.PI) * 0.25 * (1 - k)
          pose(c.char, POSE_DEAD, Math.min(1, dt * 14))
          if (c.t < 0.25) {
            const fl = Math.sin(c.t * 40)
            n.ArmL1.rotation.set(-2.4 + fl * 0.3, 0, 0.6)
            n.ArmR1.rotation.set(-2.2 - fl * 0.3, 0, -0.6)
          }
          if (k >= 1) {
            c.state = 'dead'
            c.t = 0
            hooks.onFallen?.(c)
          }
        } else if (c.state === 'dead') {
          c.t += dt
          pose(c.char, POSE_DEAD)
          c.char.rotation.x = -Math.PI / 2
          c.lift = 0.12
          // a last twitch now and then
          if (Math.sin(c.t * 1.7) > 0.995) n.LegL1.rotation.x = -0.25
        } else if (c.state === 'carried' || c.state === 'mixed') {
          c.t += dt
          pose(c.char, POSE_CARRY)
          const sw = Math.sin(c.t * 5)
          n.ArmL1.rotation.x = -2.9 + sw * 0.2
          n.ArmR1.rotation.x = -3.0 - sw * 0.2
          n.Neck1.rotation.x = 0.5 + sw * 0.08
          n.LegL1.rotation.x = -1.3 - sw * 0.08
          n.LegR1.rotation.x = -1.15 + sw * 0.08
          updateFace(c.char, dt, t)
          continue
        } else if (c.state === 'flee') {
          if (walk(c, dt)) {
            despawn(c)
            continue
          }
        } else if (c.state === 'happy') {
          c.t += dt
          c.hop = Math.abs(Math.sin(c.t * Math.PI * 2.5)) * 0.42 * Math.max(0, 1 - c.t / 1.3)
          if (c.t > 2.2) {
            c.state = 'out'
            c.bubble.visible = false
            c.path = [[st, fz - 1.6], [st, fz + 1.2], [st, walkZ], [st - c.side * 34, walkZ]]
          }
        } else if (c.state === 'out') {
          if (walk(c, dt)) {
            despawn(c)
            continue
          }
        }
        if (c.bubble.visible) {
          const s = c.pop < 1 ? Math.sin(c.pop * Math.PI * 0.5) * (1 + Math.sin(c.pop * Math.PI) * 0.3) : 1
          const base = c.state === 'wait' ? [1.2, 0.45] : [2.4, 0.9]
          c.bubble.scale.set(base[0] * s, base[1] * s, 1)
          c.bubble.position.y = c.tag.position.y + 0.3 + base[1] * 0.5 + Math.sin(t * 3 + i) * 0.04
        }
        c.group.position.set(c.x, c.hop + c.lift, c.z)
        c.group.rotation.y = c.yaw
        updateFace(c.char, dt, t)
        if (c.state === 'shot' || c.state === 'fall' || c.state === 'dead') continue
        c.animator?.update(dt, { grounded: c.hop < 0.01, speed: c.speed, verticalVelocity: c.hop > 0.01 ? 2 : 0, turn: 0 })
        // elbows follow the arm swing (the animator leaves them alone)
        const swing = (k) => Math.max(0, -(n[k]?.rotation.x ?? 0))
        n.ForeL.rotation.set(-0.22 - swing('ArmL1') * 1.4 - (c.speed > 3 ? 0.9 : 0), 0, 0)
        n.ForeR.rotation.set(-0.22 - swing('ArmR1') * 1.4 - (c.speed > 3 ? 0.9 : 0), 0, 0)
        if (c.state === 'happy' || c.state === 'out') {
          // carrying the box in both hands
          n.ArmL1.rotation.set(-0.62, 0, -0.18)
          n.ArmR1.rotation.set(-0.62, 0, 0.18)
          n.ForeL.rotation.set(-0.95, 0, 0)
          n.ForeR.rotation.set(-0.95, 0, 0)
        }
        if (c.state === 'flee') {
          n.ArmL1.rotation.set(-2.7 + Math.sin(t * 20) * 0.4, 0, 0.35)
          n.ArmR1.rotation.set(-2.7 + Math.sin(t * 20 + 3) * 0.4, 0, -0.35)
          n.ForeL.rotation.set(-0.5, 0, 0)
          n.ForeR.rotation.set(-0.5, 0, 0)
        }
        // waiting people glance at you
        if (c.state === 'wait' && !c.weird) {
          const want = Math.atan2(player.x - c.x, player.z - c.z) - c.yaw
          const rel = Math.max(-0.85, Math.min(0.85, Math.atan2(Math.sin(want), Math.cos(want))))
          c.look += (rel - c.look) * Math.min(1, dt * 4)
          n.Neck1.rotation.y += c.look
          // shifting weight while they wait
          n.Spine1.rotation.z += Math.sin(t * 0.8 + i * 2) * 0.03
        }
        // anomalies: tilted head that jerks, arms held out stiff, eyes pulse (faster as patience runs out)
        if (c.weird && c.state !== 'vanish') {
          const urgency = !c.tutorial && c.state === 'wait' ? Math.min(1, c.waitT / K.anomaly.patience) : 0.3
          c.twitch -= dt
          if (c.twitch <= 0) {
            c.twitch = 0.25 + Math.random() * (1.6 - urgency * 1.3)
            c.weird.jerk = (Math.random() - 0.5) * 0.9
          }
          c.weird.jerk = (c.weird.jerk ?? 0) * (1 - Math.min(1, dt * 5))
          c.weird.neck.rotation.z = 0.32 + c.weird.jerk
          c.weird.neck.rotation.y = Math.sin(t * 0.7 + i) * 0.25
          if (c.state === 'wait') {
            n.ArmL1.rotation.z = 0.55 + Math.sin(t * 13) * 0.03 * (1 + urgency * 4)
            n.ArmR1.rotation.z = -0.55 - Math.sin(t * 11) * 0.03 * (1 + urgency * 4)
            n.ForeL.rotation.x = n.ForeR.rotation.x = -0.05
          }
          const s = 1 + Math.sin(t * (4 + urgency * 14)) * 0.15
          for (const e of c.weird.eyes) e.scale.set(0.02, 0.026 * s, 0.01)
        }
        if (c.vip && Math.random() < dt * 6) c.sparkle = true
      }
      // doors swing open while anyone is near
      let near = Math.hypot(player.x - st, player.z - fz) < 3
      for (const c of list) if (Math.hypot(c.x - st, c.z - fz) < 2.6) near = true
      for (const d of room.doors) {
        const want = near ? d.sign * 1.35 : 0
        const before = d.pivot.rotation.y
        d.pivot.rotation.y += (want - d.pivot.rotation.y) * Math.min(1, dt * 6)
        if (Math.abs(before) < 0.05 && Math.abs(d.pivot.rotation.y) >= 0.05 && d.sign > 0) sfx.whoosh(0, 0.25)
      }
    },
  }
  return api
}
