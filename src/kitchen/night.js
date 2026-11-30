import { CanvasTexture, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import { KITCHEN } from '../config.js'
import { setDread, setStatic, sfx } from '../audio.js'
import { segmentClear } from '../physics.js'
import { getPitch, getYaw, nudgeView, syncYawToPlayer } from '../camera.js'
import { resetPlayer } from '../player.js'
import { displayName } from '../bloxity.js'
import { lockers as lockerModel, materials } from './models.js'
import { roomOf } from './guide.js'
import { buildFaceless, buildShadow, buildWatcher } from './monsters.js'
import { createNightHud } from '../ui/nightHud.js'

// Night in the pizzeria. From KITCHEN.night.start (6 PM) until 2 AM (clock.end) it is night; the shop stays lit except while a monster is in (monsters only from night.monstersFrom, midnight), the HUD clock
// glitches and, every so often, something comes in (one at a time):
// - THE SHADOW (night 1+): crawls out of the dark. "STAND STILL!" Move and it lunges. It hates light:
//   a shotgun blast (the muzzle flash) drives it off.
// - THE FACELESS (night 2+): knocks, the door bursts open. "IT'S LATE, <NAME>." "HIDE! 10". Hide in a
//   locker before it comes in; it searches them ("I can see you..."). Leave while it is close and it
//   gets you. Caught in the open, it chases.
// - THE WATCHER (night 3+): a giant eye opens in the wall. "DON'T LOOK AT IT!" Looking drains the meter
//   (top right) and drags your gaze in; empty = it gets you.
// Getting got = a jumpscare, then YOU'RE DOWN: revive (free once a night, revive packs or the pass,
// all bought with $ only) or bleed out and lose your cash, cash multiplier and day.
//
// Everything here is in the kitchen's local space (root sits at KITCHEN.origin); camera work happens in
// afterCamera (after camera.js / prep.js placed the camera for the frame).

const N = () => KITCHEN.night
const CHAIN = ['outside', 'front', 'kitchen', 'dough']
// Door waypoints between neighbouring rooms (a point either side of each opening).
const DOORS = {
  'outside|front': [[12, 16.2], [12, 12.4]],
  'front|kitchen': [[14, 7.6], [13.1, 4.3]],
  'kitchen|dough': [[-11, -0.6], [-11, -3.4]],
}
const BOUNDS = {
  dough: [-16, -6, -14, -2],
  kitchen: [-16, 16, -14, 6],
  front: [-16, 16, 6, 14],
  outside: [-16, 16, 14, 20],
}
const STREET = [12, 17.6]
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const rnd = (a, b) => a + Math.random() * (b - a)
const easeOut = (k) => 1 - (1 - k) ** 3
const fmt = (n) => n.toLocaleString()

function route(fx, fz, tx, tz) {
  const a = CHAIN.indexOf(roomOf(fx, fz))
  const b = CHAIN.indexOf(roomOf(tx, tz))
  const pts = []
  if (a >= 0 && b >= 0 && a !== b) {
    const step = b > a ? 1 : -1
    for (let i = a; i !== b; i += step) {
      const d = step > 0 ? DOORS[`${CHAIN[i]}|${CHAIN[i + 1]}`] : [...DOORS[`${CHAIN[i - 1]}|${CHAIN[i]}`]].reverse()
      pts.push(...d)
    }
  }
  pts.push([tx, tz])
  return pts
}

export function createNight({ root, room, camera, canvas, hud, ui, fx, lighting, customers, player, api }) {
  const O = KITCHEN.origin
  const S = api.S
  const nui = createNightHud(hud, canvas)

  // --- Hiding spots: the two lockers by the dough room + two more by the oven ---------------------------
  {
    const east = lockerModel(2)
    east.rotation.y = -Math.PI / 2
    east.position.set(15.5, 0, -7.6)
    root.add(east)
    room.solid(0.3, 1.05, 0.65, 15.5, 1.05, -7.6)
  }
  const spots = [
    ...[-14.72, -14.08].map((x) => ({ x, z: -1.5, nx: 0, nz: 1 })),
    ...[-7.92, -7.28].map((z) => ({ x: 15.5, z, nx: -1, nz: 0 })),
  ].map((s, i) => ({ ...s, i, fx: s.x + s.nx * 1.45, fz: s.z + s.nz * 1.45, yaw: Math.atan2(-s.nx, -s.nz), facing: Math.atan2(s.nx, s.nz) }))
  const neighbour = (i) => (i % 2 === 0 ? i + 1 : i - 1)
  // The warning poster by the oven lockers.
  {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 320
    const draw = () => {
      const x = c.getContext('2d')
      x.fillStyle = '#efe9dc'
      x.fillRect(0, 0, 256, 320)
      x.fillStyle = 'rgba(120,90,50,0.15)'
      for (let i = 0; i < 30; i++) x.fillRect(Math.random() * 256, Math.random() * 320, 20 + Math.random() * 40, 2)
      x.fillStyle = '#2a2420'
      x.textAlign = 'left'
      const lines = [['700 26px', 'WATCH OUT FOR:', 40], ['700 24px', 'THE SHADOW', 76], ['500 15px', "doesn't like the light", 98], ['700 22px', 'NEW! THE FACELESS', 136], ['500 15px', 'has nothing to show you', 158], ['700 22px', 'THE WATCHER', 196], ['500 15px', "don't look at it", 218], ['700 26px', 'NIGHT 4: ???', 272]]
      for (const [f, s, y] of lines) {
        x.font = `${f} "Comic Sans MS", Fredoka, sans-serif`
        x.save()
        x.translate(18, y)
        x.rotate((Math.random() - 0.5) * 0.05)
        x.fillText(s, 0, 0)
        x.restore()
      }
      x.fillStyle = 'rgba(140,10,10,0.6)'
      x.beginPath()
      x.arc(210, 290, 14, 0, 6.3)
      x.fill()
      tex.needsUpdate = true
    }
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    draw()
    document.fonts?.ready?.then(draw).catch(() => {})
    const poster = new Mesh(new PlaneGeometry(0.9, 1.12), new MeshStandardMaterial({ map: tex, roughness: 0.9 }))
    poster.position.set(15.74, 1.75, -9.15)
    poster.rotation.set(0, -Math.PI / 2, 0.06)
    root.add(poster)
  }

  // --- Monsters (built once, hidden until needed) -----------------------------------------------------------------
  const faceless = buildFaceless()
  const shadow = buildShadow()
  const watcher = buildWatcher()
  for (const m of [faceless, shadow, watcher]) {
    m.group.visible = false
    root.add(m.group)
  }

  // --- Lights ----------------------------------------------------------------------------------------------------
  const panel = materials().lightPanel
  const panelBase = panel.color.clone()
  const bulbBase = room.bulbLight.intensity
  let flick = 1 // momentary flicker multiplier
  let flickT = 0
  let power = 1 // event power level (0.1 = nearly out)
  let powerWant = 1

  // --- State -----------------------------------------------------------------------------------------------------
  let active = false // it is night
  let nightNo = 0
  let nextT = 0 // s until the next event
  let lastKind = null
  let facelessDone = false // at most once a night
  let midnightWarned = false // the "they are coming" banner at monstersFrom, once a night
  let freeUsed = 0 // free revives used tonight (api.freeRevives() a night)
  let bloodMoon = false // every N().bloodMoon.every-th night
  let caughtTonight = false // for the "clean night" achievement
  let lost = false // bled out tonight (no dawn bonus)
  let ev = null // the current event
  let me = 'free' // 'free' | 'hidden' | 'scare' | 'down' | 'getup'
  let hideAt = -1
  let safeT = 0
  let scare = null // { kind, t }
  let downLeft = 0
  let getupT = 0
  let glitchT = 4
  let glitchOn = 0
  let heartT = 0
  let fear = 0
  let shake = 0
  let fovAdd = 0
  let fovWant = 0
  let roll = 0
  const look = { tint: null, k: 0, vhs: 0, noise: 0, vig: 0, down: 0 }
  const want = { tint: null, k: 0, vhs: 0, noise: 0, vig: 0, down: 0 }

  // camera override (hiding, jumpscare, down)
  const view = { k: 0, want: 0, rate: 8, pos: new Vector3(), q: new Quaternion(), tPos: new Vector3(), tQ: new Quaternion(), follow: 30 }
  const mtx = new Matrix4()
  const UP = new Vector3(0, 1, 0)
  const vA = new Vector3()
  const vB = new Vector3()
  const camPos = new Vector3()
  const camDir = new Vector3()
  const qRoll = new Quaternion()
  const zAxis = new Vector3(0, 0, 1)
  function aim(px, py, pz, tx, ty, tz, rollAngle = 0) {
    view.tPos.set(px, py, pz)
    vA.set(tx, ty, tz)
    mtx.lookAt(view.tPos, vA, UP)
    view.tQ.setFromRotationMatrix(mtx)
    if (rollAngle) view.tQ.multiply(qRoll.setFromAxisAngle(zAxis, rollAngle))
  }

  const feet = { x: 0, z: 0 }
  const name = () => (displayName?.() || 'Player').toUpperCase()
  const panTo = (x, z) => {
    camera.getWorldDirection(camDir)
    const dx = x + O.x - camPos.x
    const dz = z + O.z - camPos.z
    const d = Math.hypot(dx, dz) || 1
    return clamp((dx * -camDir.z + dz * camDir.x) / d, -1, 1) // right-of-view = +
  }
  const distTo = (x, z) => Math.hypot(x - feet.x, z - feet.z)
  const losTo = (x, y, z) => segmentClear(camPos.x, camPos.y, camPos.z, x + O.x, y, z + O.z) > 0.97

  // --- Night begins / ends --------------------------------------------------------------------------------------
  function startNight(day, quiet = false) {
    active = true
    nightNo = day
    nextT = N().firstEvent
    midnightWarned = quiet // rejoining mid-night: no second warning
    facelessDone = false
    freeUsed = 0
    lost = false
    lastKind = null
    bloodMoon = day % N().bloodMoon.every === 0
    caughtTonight = false
    lighting.blendNight(true)
    if (quiet) return
    sfx.nightFall()
    const U = N().unlock
    const sub = day === U.faceless ? 'NEW: The Faceless. When it knocks, HIDE in a locker!' : day === U.watcher ? "NEW: The Watcher. DON'T LOOK AT IT!" : day === U.shadow ? 'Something lives in the dark. If it comes: STAND STILL.' : 'Monsters come at midnight. Survive until 2 AM...'
    if (bloodMoon) ui.banner(`BLOOD MOON · NIGHT ${day}`, `Everything comes faster tonight. Survive for ${N().bloodMoon.reward}x the dawn bonus!`, 'red')
    else ui.banner(`NIGHT ${day}`, sub, 'red')
    flickerBurst(bloodMoon ? 2.4 : 1.4)
  }
  // seconds until the next event (a Blood Moon brings them faster)
  const gapRnd = () => rnd(...N().gap) * (bloodMoon ? N().bloodMoon.gap : 1)
  // how long the Shadow takes to notice you (the Flashlight doubles it)
  const grace = () => N().shadow.grace * (api.gear().flashlight ? N().gear.flashlightGrace : 1)
  // Midnight: the day rolled over (index.js). Returns true if this module showed the dawn banner.
  function dawn() {
    if (!active) return false
    const survived = !lost
    const n = nightNo
    endEvent(true)
    active = false
    powerWant = 1
    lighting.blendNight(false)
    ui.glitchClock(null)
    if (survived) {
      const bonus = Math.round(N().nightBonus * n * api.mult() * (bloodMoon ? N().bloodMoon.reward : 1))
      api.addCash(bonus)
      const wins = api.nightSurvived(n, { bloodMoon, clean: !caughtTonight })
      sfx.dawn()
      setTimeout(() => ui.banner(`${bloodMoon ? 'BLOOD MOON' : `NIGHT ${n}`} SURVIVED!`, `+$${fmt(bonus)}  ·  ${wins}  ·  Day ${S.day}: ${api.goalText()}`, 'green'), 200)
      return true
    }
    return false
  }

  // --- Events ---------------------------------------------------------------------------------------------------------
  function pickKind() {
    const U = N().unlock
    const pool = []
    if (nightNo >= U.shadow) pool.push('shadow')
    if (nightNo >= U.faceless && !facelessDone) pool.push('faceless', 'faceless')
    if (nightNo >= U.watcher) pool.push('watcher')
    const fresh = pool.filter((k) => k !== lastKind)
    const from = fresh.length ? fresh : pool
    return from[Math.floor(Math.random() * from.length)] ?? null
  }
  function startEvent(kind) {
    if (ev || me !== 'free') return false
    const where = roomOf(feet.x, feet.z)
    if (kind !== 'faceless' && where === 'outside') return false
    if (kind === 'faceless') startFaceless()
    else if (kind === 'shadow') {
      if (!startShadow()) return false
    } else if (kind === 'watcher') {
      if (!startWatcher()) return false
    }
    lastKind = kind
    return true
  }
  function endEvent(silent = false) {
    if (!ev) return
    const kind = ev.kind
    ev = null
    for (const m of [faceless, shadow, watcher]) m.group.visible = false
    shadow.bang.visible = false
    nui.cue(null)
    nui.late(null)
    nui.whisper(null)
    nui.meter(null)
    nui.ventShade(0)
    powerWant = 1
    if (!silent) nextT = gapRnd()
    void kind
  }
  function survived(kind, extra = '') {
    if (!ev || ev.kind !== kind) return
    endEvent()
    const money = Math.round(N().surviveReward * api.mult())
    api.addCash(money)
    api.popMoney(money)
    api.eventSurvived?.(kind)
    sfx.survive()
    ui.banner(extra || 'YOU SURVIVED!', `+$${fmt(money)}`, 'green')
    flickerBurst(0.4)
  }
  function flickerBurst(dur) {
    flickT = dur
  }

  // --- The Faceless ------------------------------------------------------------------------------------------------------
  function startFaceless() {
    facelessDone = true
    const g = faceless.group
    g.position.set(STREET[0], 0, 15.2)
    g.rotation.y = Math.PI
    g.visible = true
    ev = { kind: 'faceless', stage: 'warn', t: 0, count: N().faceless.warn + 1 + (api.gear().lock ? N().gear.lockWarn : 0), path: [], speed: 0, mode: 'stand', stepT: 0, repath: 0, queue: [], peekT: 0, target: -1, seen: false, slam: false }
    sfx.knock()
    api.exitPrep()
    for (const c of customers.list) if (c.spot && (c.state === 'wait' || c.state === 'in')) customers.scare(c)
    nui.late(`IT'S LATE, ${name()}.`)
    flickerBurst(1.8)
  }
  function goTo(e, x, z) {
    const g = faceless.group
    e.path = route(g.position.x, g.position.z, x, z)
  }
  function walkPath(e, dt, speed) {
    const g = faceless.group
    const p = e.path[0]
    if (!p) {
      e.speed = 0
      return true
    }
    const dx = p[0] - g.position.x
    const dz = p[1] - g.position.z
    const d = Math.hypot(dx, dz)
    if (d < 0.15) {
      e.path.shift()
      return e.path.length === 0
    }
    const step = Math.min(d, speed * dt)
    g.position.x += (dx / d) * step
    g.position.z += (dz / d) * step
    const yaw = Math.atan2(dx, dz)
    g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 8)
    e.speed = speed
    return false
  }
  function faceTo(x, z, dt) {
    const g = faceless.group
    const yaw = Math.atan2(x - g.position.x, z - g.position.z)
    g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 6)
  }
  function searchFor(e) {
    e.stage = 'search'
    e.queue = me === 'hidden' ? [neighbour(hideAt), hideAt] : [Math.floor(Math.random() * spots.length)]
    nextLocker(e)
  }
  function nextLocker(e) {
    const i = e.queue.shift()
    if (i == null) {
      e.stage = 'leave'
      goTo(e, ...STREET)
      return
    }
    e.target = i
    e.peekT = 0
    goTo(e, spots[i].fx, spots[i].fz)
  }
  function updateFaceless(dt, t) {
    const e = ev
    const K = N().faceless
    const g = faceless.group
    e.t += dt
    const gx = g.position.x
    const gz = g.position.z
    const d = distTo(gx, gz)
    // doors burst open for it
    if (Math.hypot(gx - STREET[0], gz - 14) < 4 || e.stage === 'warn') for (const dr of room.doors) dr.pivot.rotation.y += (dr.sign * (e.slam ? 1.5 : 0.08) - dr.pivot.rotation.y) * Math.min(1, dt * (e.slam ? 14 : 4))
    // footsteps
    if (e.speed > 0.2) {
      e.stepT -= dt
      if (e.stepT <= 0) {
        e.stepT = e.speed > 4 ? 0.34 : 0.62
        sfx.step(panTo(gx, gz), clamp(1.15 - d / 20, 0.08, 1))
      }
    }
    if (e.stage === 'warn') {
      const left = K.warn - e.t
      e.mode = 'stand'
      if (!e.slam && e.t > 1.7) {
        e.slam = true
        sfx.doorSlam()
        sfx.powerDown()
        powerWant = 0.15
        shake = Math.max(shake, 0.35)
      }
      const n = Math.ceil(left)
      if (n !== e.count && n >= 0) {
        e.count = n
        if (n > 0) {
          nui.cue(`HIDE! ${n}`, true)
          sfx.tick(n <= 3)
        }
      }
      faceTo(feet.x, feet.z, dt)
      if (left <= 0) {
        e.stage = 'hunt'
        e.t = 0
        nui.late(null)
        nui.cue("IT'S HERE!", true)
        sfx.reveal()
        nui.flash('#ff1020', 0.55)
        shake = Math.max(shake, 0.6)
        powerWant = 0.18
        if (me === 'hidden') searchFor(e)
        else e.stage = 'chase'
      }
    } else {
      if (e.t > 2.6 && e.stage !== 'chase') nui.cue(null)
      if (e.t > K.maxT && e.stage !== 'leave') {
        e.stage = 'leave'
        goTo(e, ...STREET)
      }
    }
    if (e.stage === 'chase') {
      e.mode = d < 3.2 ? 'reach' : 'walk'
      if (me === 'hidden') {
        if (d < K.seeR) {
          e.stage = 'rip'
          e.target = hideAt
          goTo(e, spots[hideAt].fx, spots[hideAt].fz)
        } else searchFor(e)
      } else {
        e.repath -= dt
        if (e.repath <= 0) {
          e.repath = 0.4
          goTo(e, feet.x, feet.z)
        }
        walkPath(e, dt, K.chase)
        if (d < K.catchR && me === 'free' && safeT <= 0) caught('faceless')
      }
    } else if (e.stage === 'rip') {
      e.mode = 'reach'
      if (walkPath(e, dt, K.chase)) {
        faceTo(spots[e.target].x, spots[e.target].z, dt)
        if (me === 'hidden') caught('faceless')
        else e.stage = 'chase'
      }
    } else if (e.stage === 'search') {
      const sp = spots[e.target]
      if (e.path.length) {
        e.mode = 'walk'
        walkPath(e, dt, K.walk)
      } else {
        e.speed = 0
        e.mode = 'peek'
        faceTo(sp.x, sp.z, dt)
        e.peekT += dt
        const mine = me === 'hidden' && hideAt === e.target
        if (mine) {
          if (e.peekT > 0.6) nui.whisper('I can see you...')
          if (e.peekT > 0.6 && Math.random() < dt * 0.9) sfx.whisper(0)
          nui.ventShade(Math.min(1, e.peekT / 1.2))
        }
        if (e.peekT > (mine ? K.peek : K.peek * 0.5)) {
          nui.whisper(null)
          nui.ventShade(0)
          nextLocker(e)
        }
      }
      // caught in the open?
      if (me === 'free' && safeT <= 0 && d < K.sight && losTo(feet.x, 1.4, feet.z)) {
        e.stage = 'chase'
        nui.whisper(null)
        nui.ventShade(0)
        nui.cue('IT SEES YOU!', true)
        sfx.reveal()
      }
    } else if (e.stage === 'leave') {
      e.mode = 'walk'
      if (me === 'free' && safeT <= 0 && d < K.sight * 0.6 && roomOf(gx, gz) !== 'outside' && losTo(feet.x, 1.4, feet.z)) {
        e.stage = 'chase'
        nui.cue('IT SEES YOU!', true)
      } else if (walkPath(e, dt, K.walk)) {
        nui.cue(null)
        survived('faceless', 'IT LEFT...')
        return
      }
    }
    faceless.animate(dt, t, e.speed, e.mode)
    // its eyes cut through the dark: flicker the light around it
    if (Math.random() < dt * 0.6) flickerBurst(0.25)
  }

  // --- The Shadow ---------------------------------------------------------------------------------------------------------
  function roomBox() {
    const r = roomOf(feet.x, feet.z)
    return BOUNDS[r] ?? BOUNDS.kitchen
  }
  function startShadow() {
    const b = roomBox()
    camera.getWorldDirection(camDir)
    const base = Math.atan2(camDir.x, camDir.z)
    let best = null
    for (let i = 0; i < 14; i++) {
      const a = base + rnd(-1.1, 1.1)
      const r = rnd(5.5, 8.5)
      const x = clamp(feet.x + Math.sin(a) * r, b[0] + 1, b[1] - 1)
      const z = clamp(feet.z + Math.cos(a) * r, b[2] + 1, b[3] - 1)
      if (distTo(x, z) < 3.5 || roomOf(x, z) !== roomOf(feet.x, feet.z)) continue
      if (losTo(x, 0.6, z)) {
        best = [x, z]
        break
      }
      best ??= [x, z]
    }
    if (!best) return false
    const g = shadow.group
    g.position.set(best[0], 0, best[1])
    g.rotation.y = Math.atan2(feet.x - best[0], feet.z - best[1])
    g.scale.set(1, 0.01, 1)
    g.visible = true
    ev = { kind: 'shadow', stage: 'emerge', t: 0, alert: 0, open: 0, growled: false, skT: 0, orbitA: Math.atan2(best[0] - feet.x, best[1] - feet.z) }
    sfx.growl(1, panTo(best[0], best[1]))
    nui.cue('STAND STILL!', true)
    nui.flash('#000', 0.6)
    powerWant = 0.35
    flickerBurst(1)
    fx.burst(best[0] + O.x, 0.2, best[1] + O.z, { n: 40, speed: [0.5, 2], up: 1.5, colors: ['#000000', '#120818', '#2a1030'], layer: 'soft', size: [0.3, 0.7], life: [0.8, 1.6], gravity: 0.3, shape: fx.DOT })
    return true
  }
  function updateShadow(dt, t) {
    const e = ev
    const K = N().shadow
    const g = shadow.group
    e.t += dt
    const d = distTo(g.position.x, g.position.z)
    const moving = Math.hypot(player.velocity.x, player.velocity.z) > K.moving || !player.grounded
    let speed = 0
    if (Math.random() < dt * 14) fx.soft.emit({ pos: [g.position.x + O.x + fx.rnd(-0.4, 0.4), 0.4, g.position.z + O.z + fx.rnd(-0.4, 0.4)], vel: [0, 0.35, 0], life: 1.2, size: 0.35, grow: 1.5, color: '#07040a', alpha: 0.55 })
    if (e.stage === 'emerge') {
      const k = Math.min(1, e.t / K.emerge)
      g.scale.set(1 + (1 - k) * 0.6, Math.max(0.01, easeOut(k)), 1 + (1 - k) * 0.6)
      if (k >= 1) {
        e.stage = 'hunt'
        e.t = 0
      }
    } else if (e.stage === 'hunt') {
      // creep in and circle you, sniffing
      e.orbitA += dt * 0.35
      const tx = feet.x + Math.sin(e.orbitA) * K.orbit
      const tz = feet.z + Math.cos(e.orbitA) * K.orbit
      const dx = tx - g.position.x
      const dz = tz - g.position.z
      const dd = Math.hypot(dx, dz)
      if (dd > 0.05) {
        const s = Math.min(dd, K.crawl * dt)
        g.position.x += (dx / dd) * s
        g.position.z += (dz / dd) * s
        speed = K.crawl
      }
      g.rotation.y = Math.atan2(feet.x - g.position.x, feet.z - g.position.z)
      e.skT -= dt
      if (e.skT <= 0) {
        e.skT = rnd(0.4, 0.9)
        sfx.skitter(clamp(1.2 - d / 10, 0.2, 1), panTo(g.position.x, g.position.z))
      }
      if (moving && me === 'free' && safeT <= 0) {
        e.alert += dt
        if (!e.growled) {
          e.growled = true
          sfx.growl(1.3, panTo(g.position.x, g.position.z))
          nui.cue('STAND STILL!', true)
        }
        if (e.alert > grace()) {
          e.stage = 'lunge'
          e.t = 0
          sfx.shriek()
        }
      } else {
        e.alert = Math.max(0, e.alert - dt * 0.8)
        if (e.alert === 0) e.growled = false
      }
      if (e.t > K.dur) {
        e.stage = 'fade'
        e.t = 0
      }
    } else if (e.stage === 'lunge') {
      const dx = feet.x - g.position.x
      const dz = feet.z - g.position.z
      const dd = Math.hypot(dx, dz) || 1
      const s = Math.min(dd, K.lunge * dt)
      g.position.x += (dx / dd) * s
      g.position.z += (dz / dd) * s
      g.rotation.y = Math.atan2(dx, dz)
      speed = K.lunge
      e.open = Math.min(1, e.open + dt * 5)
      if (dd < K.catchR) caught('shadow')
    } else if (e.stage === 'fade') {
      const k = Math.min(1, e.t / 1.2)
      g.scale.set(1 + k * 0.5, Math.max(0.01, 1 - easeOut(k)), 1 + k * 0.5)
      if (k >= 1) {
        survived('shadow')
        return
      }
    }
    shadow.bang.visible = e.alert > 0.02 || e.stage === 'lunge'
    shadow.bang.scale.setScalar(0.5 + Math.sin(t * 18) * 0.06 + e.alert)
    shadow.animate(dt, t, speed, e.stage === 'lunge' ? e.open : Math.max(0, Math.sin(t * 1.3)) * 0.25, Math.min(1, e.alert / grace()))
  }
  // The shotgun's muzzle flash: light. Returns true if it hit the shadow.
  function shoot(o, d) {
    if (!ev || ev.kind !== 'shadow' || ev.stage === 'fade') return false
    const g = shadow.group
    vA.set(g.position.x + O.x, 0.5, g.position.z + O.z).sub(o)
    const along = vA.dot(d)
    if (along < 0 || along > 40) return false
    const miss = vA.addScaledVector(d, -along).length()
    if (miss > N().shadow.hitR) return false
    sfx.shriek()
    fx.burst(g.position.x + O.x, 0.6, g.position.z + O.z, { n: 50, speed: [2, 5], up: 2, colors: ['#000000', '#1a0820', '#ffffff'], layer: 'soft', size: [0.25, 0.6], life: [0.6, 1.2], gravity: 0.5, shape: fx.DOT })
    ev.stage = 'fade'
    ev.t = 0
    ev.alert = 0
    nui.cue('IT HATES THE LIGHT!', true)
    return true
  }

  // --- The Watcher --------------------------------------------------------------------------------------------------------
  function startWatcher() {
    const b = roomBox()
    camera.getWorldDirection(camDir)
    let dx = camDir.x
    let dz = camDir.z
    const l = Math.hypot(dx, dz) || 1
    dx /= l
    dz /= l
    // distance from you to the wall you are facing
    let tWall = Infinity
    if (dx > 1e-3) tWall = Math.min(tWall, (b[1] - feet.x) / dx)
    if (dx < -1e-3) tWall = Math.min(tWall, (b[0] - feet.x) / dx)
    if (dz > 1e-3) tWall = Math.min(tWall, (b[3] - feet.z) / dz)
    if (dz < -1e-3) tWall = Math.min(tWall, (b[2] - feet.z) / dz)
    if (!isFinite(tWall) || tWall < 3) {
      dx = -dx
      dz = -dz
      tWall = 8
      if (dx > 1e-3) tWall = Math.min(tWall, (b[1] - feet.x) / dx)
      if (dx < -1e-3) tWall = Math.min(tWall, (b[0] - feet.x) / dx)
      if (dz > 1e-3) tWall = Math.min(tWall, (b[3] - feet.z) / dz)
      if (dz < -1e-3) tWall = Math.min(tWall, (b[2] - feet.z) / dz)
    }
    const td = Math.min(tWall - 0.45, 12)
    if (td < 2.5) return false
    const g = watcher.group
    g.position.set(feet.x + dx * td, 2.35, feet.z + dz * td)
    g.lookAt(feet.x + O.x, 2.0, feet.z + O.z)
    g.visible = true
    ev = { kind: 'watcher', stage: 'open', t: 0, sanity: 1, open: 0, looking: false }
    sfx.eyeOpen()
    nui.cue("DON'T LOOK AT IT!", true)
    nui.flash('#2a0006', 0.5)
    powerWant = 0.55
    flickerBurst(0.8)
    return true
  }
  function updateWatcher(dt, t) {
    const e = ev
    const K = N().watcher
    const g = watcher.group
    e.t += dt
    vA.set(g.position.x + O.x, g.position.y, g.position.z + O.z)
    const toEye = vB.copy(vA).sub(camPos)
    const dist = toEye.length()
    toEye.divideScalar(dist || 1)
    camera.getWorldDirection(camDir)
    const c = camDir.dot(toEye)
    const visible = me === 'free' && losTo(g.position.x, g.position.y, g.position.z)
    e.looking = visible && c > K.cone && e.stage === 'stare'
    if (e.stage === 'open') {
      e.open = easeOut(Math.min(1, e.t / K.open))
      if (e.t >= K.open) {
        e.stage = 'stare'
        e.t = 0
      }
    } else if (e.stage === 'stare') {
      if (me === 'free') {
        if (e.looking) e.sanity -= K.drain * (api.gear().generator ? N().gear.watcherDrain : 1) * dt * (0.6 + (c - K.cone) / (1 - K.cone))
        else e.sanity = Math.min(1, e.sanity + K.refill * dt)
      }
      // it pulls your gaze in
      if (me === 'free' && visible && c > 0) {
        const cross = camDir.x * toEye.z - camDir.z * toEye.x
        nudgeView(clamp(-cross * 3, -1, 1) * K.pull * dt * (0.4 + (1 - e.sanity)), 0)
      }
      if (e.looking && Math.random() < dt * 1.5) sfx.whisper(panTo(g.position.x, g.position.z))
      nui.meter(Math.max(0, e.sanity))
      if (e.sanity <= 0 && me === 'free' && safeT <= 0) {
        caught('watcher')
        return
      }
      if (e.t > K.dur) {
        e.stage = 'close'
        e.t = 0
        sfx.eyeClose()
        nui.meter(null)
      }
    } else if (e.stage === 'close') {
      e.open = 1 - easeOut(Math.min(1, e.t / 1.0))
      if (e.t >= 1.0) {
        survived('watcher', 'IT CLOSED ITS EYE...')
        return
      }
    }
    g.scale.setScalar(0.6 + e.open * 0.4)
    watcher.animate(dt, t, e.open, camPos, e.looking ? 1 : 1 - e.sanity)
  }

  // --- Caught: jumpscare -> down -> revive / bleed out ---------------------------------------------------------------
  function caught(kind) {
    if (me === 'scare' || me === 'down') return
    if (me === 'hidden') {
      nui.hidden(false)
      sfx.lockerOpen()
      const sp = spots[hideAt]
      resetPlayer({ x: sp.fx + O.x, y: 0.05, z: sp.fz + O.z }, sp.facing)
      feet.x = sp.fx
      feet.z = sp.fz
    }
    caughtTonight = true
    // Jumpscares setting (Bloxity settings menu): Full / Mild / Off
    const level = api.scareLevel?.() ?? 'Full'
    me = 'scare'
    scare = { kind, t: 0, level }
    api.setStunned(true)
    api.setGunOut(false)
    api.exitPrep()
    nui.cue(null)
    nui.late(null)
    nui.whisper(null)
    if (level === 'Off') {
      nui.flash('#000000', 0.6)
      if (kind === 'faceless' && ev) ev.mode = 'scare'
      goDown()
      return
    }
    if (level === 'Full') sfx.screech()
    else sfx.heartbeat(0.6)
    nui.flash('#ff0a14', level === 'Full' ? 0.9 : 0.4)
    shake = level === 'Full' ? 1.4 : 0.35
    fovWant = level === 'Full' ? (kind === 'shadow' ? -8 : -18) : -4
    view.want = 1
    view.rate = 60
    view.follow = 40
    if (kind === 'faceless') ev.mode = 'scare'
  }
  function updateScare(dt, t) {
    scare.t += dt
    const s = scare
    camera.getWorldPosition(camPos)
    const ex = feet.x + O.x
    const ez = feet.z + O.z
    const ey = player.position.y + player.dims.height * 0.92
    if (s.kind === 'faceless' && ev?.kind === 'faceless') {
      // it is right in your face, bent down to you
      const g = faceless.group
      g.position.set(feet.x + Math.sin(s.yaw ?? (s.yaw = Math.atan2(g.position.x - feet.x, g.position.z - feet.z))) * 1.15, -0.55, feet.z + Math.cos(s.yaw) * 1.15)
      g.rotation.y = s.yaw + Math.PI
      faceless.animate(dt, t, 0, 'scare')
      aim(ex, ey, ez, g.position.x + O.x, ey + 0.2, g.position.z + O.z)
    } else if (s.kind === 'shadow' && ev?.kind === 'shadow') {
      const g = shadow.group
      s.yaw ??= Math.atan2(g.position.x - feet.x, g.position.z - feet.z)
      const k = Math.min(1, s.t / 0.25)
      const dd = 1.45
      g.position.set(feet.x + Math.sin(s.yaw) * dd, ey - 0.55 - (1 - k) * 0.9, feet.z + Math.cos(s.yaw) * dd)
      g.rotation.y = s.yaw + Math.PI
      g.scale.setScalar(1.25)
      shadow.bang.visible = false
      shadow.animate(dt, t, 4, 1, 1)
      aim(ex, ey, ez, g.position.x + O.x, g.position.y + 0.62, g.position.z + O.z)
    } else if (s.kind === 'watcher' && ev?.kind === 'watcher') {
      const g = watcher.group
      s.from ??= g.position.clone()
      const k = easeOut(Math.min(1, s.t / 0.35))
      const d = vB.set(s.from.x - feet.x, s.from.y - ey, s.from.z - feet.z)
      const len = d.length()
      d.normalize()
      g.position.set(s.from.x - d.x * (len - 2.2) * k, s.from.y - d.y * (len - 2.2) * k, s.from.z - d.z * (len - 2.2) * k)
      g.lookAt(feet.x + O.x, ey, feet.z + O.z)
      watcher.animate(dt, t, 1, camPos, 1)
      aim(ex, ey, ez, g.position.x + O.x, g.position.y, g.position.z + O.z)
    } else aim(ex, ey, ez, ex, ey, ez - 1)
    want.tint = 'red'
    want.k = 1
    want.vhs = 0.55
    want.noise = 0.35
    want.vig = 1
    setStatic(0.9 - s.t * 0.4)
    if (s.t > (s.level === 'Mild' ? 0.6 : 1.25)) goDown()
  }
  function goDown() {
    me = 'down'
    downLeft = N().down
    scare = null
    endEvent(true)
    sfx.down()
    setStatic(0)
    nui.flash('#000', 1)
    shake = 0.2
    fovWant = 0
    view.follow = 3.2
    document.exitPointerLock?.()
  }
  function reviveLabel() {
    const free = api.freeRevives() - freeUsed
    if (free > 0) return `REVIVE (${free} FREE)`
    if ((S.revives ?? 0) > 0) return `REVIVE (${S.revives} LEFT)`
    return null
  }
  function revive(how) {
    if (me !== 'down') return
    const R = N().revive
    if (how === 'pack') {
      if (S.cash < R.packPrice) return sfx.error()
      api.addCash(-R.packPrice)
      S.revives = (S.revives ?? 0) + R.packCount
      sfx.cash()
    } else if (how === 'pass') {
      if (S.revivePass) return
      if (S.cash < R.passPrice) return sfx.error()
      api.addCash(-R.passPrice)
      S.revivePass = true
      sfx.cash()
    }
    if (freeUsed < api.freeRevives()) freeUsed++
    else if ((S.revives ?? 0) > 0) S.revives--
    else return sfx.error()
    api.save()
    sfx.revive()
    nui.flash('#9bff6a', 0.6)
    ui.banner('REVIVED!', 'Back on your feet. Be careful...', 'green')
    getUp()
  }
  function bleedOut() {
    lost = true
    const lostCash = api.loseRun()
    ui.banner("YOU DIDN'T MAKE IT...", `You lost $${fmt(lostCash)}, your multiplier and the day. You wake up in the morning.`, 'red')
    getUp()
  }
  function getUp() {
    me = 'getup'
    getupT = 0
    nui.down(null)
    safeT = N().safe
    nextT = Math.max(nextT, gapRnd())
  }
  nui.onRevive(() => revive('free'))
  nui.onPack(() => revive('pack'))
  nui.onPass(() => revive('pass'))

  // --- Hiding ------------------------------------------------------------------------------------------------------------
  function hide(i) {
    if (me !== 'free' || !active) return
    const sp = spots[i]
    me = 'hidden'
    hideAt = i
    api.setStunned(true)
    api.setGunOut(false)
    sfx.lockerOpen()
    setTimeout(() => sfx.lockerClose(), 320)
    view.want = 1
    view.rate = 7
    view.follow = 30
    s0.yaw = getYaw()
    s0.pitch = getPitch()
    nui.hidden(true)
    feet.x = sp.fx
    feet.z = sp.fz
  }
  const s0 = { yaw: 0, pitch: 0 }
  function leave() {
    if (me !== 'hidden') return
    const sp = spots[hideAt]
    // it is right outside: it gets you
    if (ev?.kind === 'faceless' && ev.stage !== 'warn' && ev.stage !== 'leave' && Math.hypot(faceless.group.position.x - sp.fx, faceless.group.position.z - sp.fz) < 3.2) return caught('faceless')
    me = 'free'
    nui.hidden(false)
    sfx.lockerOpen()
    resetPlayer({ x: sp.fx + O.x, y: 0.05, z: sp.fz + O.z }, sp.facing)
    syncYawToPlayer()
    api.setStunned(false)
    view.want = 0
    view.k = 0
  }
  nui.onLeave(leave)

  // --- Per frame ----------------------------------------------------------------------------------------------------------
  // The shop stays lit at night (business as usual); the lights only drop while a monster is in
  // (or you are caught / down), easing in and out over ~0.5 s.
  let darkK = 0
  function updateLights(dt, monsters) {
    power += (powerWant - power) * Math.min(1, dt * (powerWant < power ? 6 : 1.5))
    const dark = active && (!!ev || me === 'scare' || me === 'down')
    darkK += ((dark ? 1 : 0) - darkK) * Math.min(1, dt * (dark ? 4 : 1.5))
    flickT = Math.max(0, flickT - dt)
    // a random flicker now and then, only in the monster hours (10 PM on)
    if (active && monsters && !ev && Math.random() < dt * 0.05) {
      flickT = rnd(0.15, 0.4)
      sfx.flicker()
    }
    if (flickT > 0) {
      // calm flickers are a brief dip; during an event they black the room out
      const low = darkK > 0.5 ? rnd(0.02, 0.3) : rnd(0.45, 0.75)
      flick = Math.random() < 0.45 ? low : 1
      if (Math.random() < dt * 6) sfx.flicker()
    } else flick += (1 - flick) * Math.min(1, dt * 10)
    const eventL = api.gear().generator ? N().gear.generatorLights : N().lights
    const base = N().calmLights + (eventL - N().calmLights) * darkK
    const level = active ? base * (1 + (power - 1) * darkK) * flick : 1
    panel.color.copy(panelBase).multiplyScalar(level)
    room.bulbLight.intensity = bulbBase * level
    // warm room lights: on all night, out with the power
    const roomL = active ? N().roomLights * level : 0
    for (const l of room.nightLights) l.intensity = roomL
    const calmDim = N().calmDimmer * (0.3 + 0.7 * flick)
    const eventDim = 0.15 + 0.85 * power * (0.3 + 0.7 * flick) * eventL
    lighting.setDimmer(active ? calmDim + (eventDim - calmDim) * darkK : 1)
  }
  function updateGlitch(dt) {
    if (!active) return
    glitchT -= dt
    if (glitchOn > 0) {
      glitchOn -= dt
      if (glitchOn <= 0) ui.glitchClock(null)
    } else if (glitchT <= 0) {
      glitchT = rnd(3, 9) * (ev ? 0.4 : 1)
      glitchOn = rnd(0.25, 1.2)
      const times = ['?:?? PM', '--:--', 'HELP', '?:?? AM', '0:00 AM', 'RUN', '3:33 AM']
      const days = [`NIGHT ${nightNo}`, 'DAY ?', `D4Y ${nightNo}`, 'N1GHT ?', 'NIGHT ?']
      ui.glitchClock(times[Math.floor(Math.random() * times.length)], days[Math.floor(Math.random() * days.length)])
      sfx.glitch()
    }
  }
  function updateFear(dt) {
    let f = active ? 0.15 : 0
    if (ev?.kind === 'faceless') f = ev.stage === 'warn' ? 0.6 + (1 - Math.max(0, N().faceless.warn - ev.t) / N().faceless.warn) * 0.3 : 0.85
    if (ev?.kind === 'shadow') f = 0.55 + ev.alert * 1.2
    if (ev?.kind === 'watcher') f = 0.45 + (1 - ev.sanity) * 0.55
    if (me === 'hidden' && ev?.kind === 'faceless' && ev.stage === 'search' && ev.target === hideAt && !ev.path.length) f = 1
    if (me === 'scare') f = 1
    if (me === 'down') f = 0.35
    fear += (Math.min(1, f) - fear) * Math.min(1, dt * 2)
    setDread(active || me !== 'free' ? 0.25 + fear * 0.75 : 0)
    if (fear > 0.3 && me !== 'scare') {
      heartT -= dt
      if (heartT <= 0) {
        heartT = 60 / (55 + fear * 95)
        sfx.heartbeat(0.12 + fear * 0.5)
      }
    }
  }

  const night = {
    nui,
    spots,
    get active() {
      return active
    },
    // the player can't act (hidden / jumpscare / down / getting up)
    get busy() {
      return me !== 'free'
    },
    // the camera is someone else's right now (hands + gun hidden)
    get viewBusy() {
      return me === 'hidden' || me === 'scare' || me === 'down'
    },
    get freezeClock() {
      return me === 'scare' || me === 'down'
    },
    // midnight to 2 AM: monsters come, the shop is closed to customers
    get monsterHours() {
      return active && S.minutes >= N().monstersFrom
    },
    get event() {
      return ev?.kind ?? null
    },
    // dev: the raw event state
    get debug() {
      return ev
    },
    get state() {
      return me
    },
    startNight,
    dawn,
    hide,
    leave,
    shoot,
    // dev: __game.kitchen.night.trigger('faceless')
    trigger(kind) {
      if (S.minutes < N().start) S.minutes = N().start + 10
      if (!active) startNight(Math.max(S.day, 3), true)
      if (ev) endEvent(true)
      if (kind === 'faceless') facelessDone = false
      return startEvent(kind)
    },
    // E: leave the locker / take the revive
    interact() {
      if (me === 'hidden') {
        leave()
        return true
      }
      if (me === 'down') {
        if (reviveLabel()) revive('free')
        return true
      }
      return me !== 'free'
    },
    // Adds "Hide" prompts on the lockers at night.
    candidates(cand) {
      if (!active || me !== 'free') return
      for (const s of spots) cand({ kind: 'hide', i: s.i, name: 'Locker', action: 'Hide', at: [s.x, 1.5, s.z], reach: 2.4, green: ev?.kind === 'faceless' })
    },
    // Objective override while something is here (or null).
    objective() {
      if (me === 'hidden') return { text: ev?.kind === 'faceless' ? "Stay hidden... Don't make a sound" : 'Hiding in a locker', icon: 'locker', target: null }
      if (!ev || me !== 'free') return null
      if (ev.kind === 'faceless' && ev.stage !== 'leave') {
        let best = spots[0]
        for (const s of spots) if (distTo(s.fx, s.fz) < distTo(best.fx, best.fz)) best = s
        return { text: 'HIDE in a locker!', icon: 'locker', target: { at: [best.x, 2.6, best.z], floor: [best.fx, best.fz] } }
      }
      if (ev.kind === 'shadow' && ev.stage !== 'fade') return { text: "Don't move! Or shoot it with light", icon: 'shadow', target: null }
      if (ev.kind === 'watcher' && ev.stage !== 'close') return { text: 'Look away from the eye!', icon: 'eye', target: null }
      return null
    },
    // Kitchen enter / leave (from the lobby).
    onEnter(minutes, day) {
      const isNight = minutes >= N().start
      lighting.setNight(isNight)
      if (isNight && !active) startNight(day, true)
      if (!isNight) active = false
    },
    onLeave() {
      if (me === 'hidden') leave()
      if (me === 'scare' || me === 'down' || me === 'getup') {
        me = 'free'
        api.setStunned(false)
      }
      endEvent(true)
      view.k = view.want = 0
      active = false
      nui.reset()
      document.body.classList.remove('night-event')
      ui.glitchClock(null)
      setDread(0)
      setStatic(0)
      lighting.setDimmer(1)
      panel.color.copy(panelBase)
      room.bulbLight.intensity = bulbBase
      for (const l of room.nightLights) l.intensity = 0
      darkK = 0
    },
    update(dt, t, minutes, day, feetL) {
      camera.getWorldPosition(camPos)
      if (me === 'free' || me === 'getup') {
        feet.x = feetL.x
        feet.z = feetL.z
      }
      const isNight = minutes >= N().start
      if (isNight && !active) startNight(day)
      else if (!isNight && active && me !== 'down') dawn() // woke up in the morning after bleeding out
      safeT = Math.max(0, safeT - dt)
      // schedule: monsters only come from N().monstersFrom (10 PM) until midnight
      const monsters = minutes >= N().monstersFrom
      if (active && monsters && !midnightWarned) {
        midnightWarned = true
        sfx.nightFall()
        ui.banner(`IT'S LATE · NIGHT ${day}`, 'The shop is closed. They are coming... Survive until 2 AM!', 'red')
        // the customers still inside run off; nobody else comes in until morning
        customers.panic()
        flickerBurst(1.4)
      }
      if (active && monsters && !ev && me === 'free') {
        nextT -= dt
        if (nextT <= 0) {
          const kind = pickKind()
          if (!kind || !startEvent(kind)) nextT = 3
        }
      }
      // targets for the look this frame (events raise them)
      want.tint = null
      want.k = 0
      // calm night: only a light touch of the horror look (the lights are on)
      want.vhs = active ? 0.02 : 0
      want.noise = active ? 0.02 : 0
      want.vig = active ? 0.15 : 0
      want.down = 0
      fovWant = 0
      roll = 0
      if (ev && me !== 'scare') {
        if (ev.kind === 'faceless') {
          if (ev.stage === 'warn') Object.assign(want, { tint: 'teal', k: 0.55, vhs: 0.45, noise: 0.25, vig: 0.7 })
          else Object.assign(want, { tint: 'red', k: ev.t < 2.6 ? 0.95 : 0.6, vhs: ev.t < 2.6 ? 0.8 : 0.4, noise: 0.3, vig: 0.8 })
          updateFaceless(dt, t)
        } else if (ev.kind === 'shadow') {
          const a = ev.alert / grace()
          Object.assign(want, { tint: 'red', k: 0.25 + a * 0.6, vhs: 0.15 + a * 0.6, noise: 0.15 + a * 0.4, vig: 0.75 })
          if (ev.stage !== 'lunge' && ev.stage !== 'fade') fovWant = -a * 8
          updateShadow(dt, t)
        } else if (ev?.kind === 'watcher') {
          const e = 1 - ev.sanity
          Object.assign(want, { tint: 'red', k: 0.2 + e * 0.8, vhs: 0.1 + e * 0.8 + (ev.looking ? 0.15 : 0), noise: 0.1 + e * 0.6, vig: 0.6 + e * 0.4 })
          fovWant = ev.looking ? -6 - e * 16 : 0
          setStatic(ev.looking ? 0.25 + e * 0.6 : e * 0.25)
          updateWatcher(dt, t)
        }
      } else if (me !== 'scare') setStatic(0)
      if (me === 'scare') updateScare(dt, t)
      if (me === 'down') {
        downLeft -= dt
        Object.assign(want, { tint: 'red', k: 0.5, vhs: 0.1, noise: 0.1, vig: 1, down: 1 })
        const R = N().revive
        nui.down({
          left: Math.max(0, downLeft),
          total: N().down,
          cash: S.cash,
          mult: api.mult(),
          day: S.day,
          revive: reviveLabel(),
          pack: `${R.packCount} REVIVES  $${fmt(R.packPrice)}`,
          packOk: S.cash >= R.packPrice,
          pass: S.revivePass ? 'PASS OWNED' : `REVIVE PASS  $${fmt(R.passPrice)}`,
          passOk: !S.revivePass && S.cash >= R.passPrice,
          note: `${api.freeRevives()} free revive${api.freeRevives() > 1 ? 's' : ''} a night${S.revivePass ? ' (Revive Pass)' : ''}  ·  ${Math.max(0, api.freeRevives() - freeUsed)} left tonight`,
        })
        if (downLeft <= 0) bleedOut()
      }
      if (me === 'getup') {
        getupT += dt
        if (getupT > 0.9) {
          me = 'free'
          view.want = 0
          api.setStunned(false)
          syncYawToPlayer()
        }
      }
      document.body.classList.toggle('night-event', !!ev || me !== 'free')
      updateLights(dt, monsters)
      updateGlitch(dt)
      updateFear(dt)
      // ease the look
      const ek = Math.min(1, dt * (me === 'scare' ? 20 : 4))
      look.tint = want.tint ?? look.tint
      for (const k of ['k', 'vhs', 'noise', 'vig', 'down']) look[k] += (want[k] - look[k]) * ek
      if (!want.tint && look.k < 0.02) look.tint = null
      nui.setFx(look)
      nui.update(dt)
    },
    // Camera work after camera.js / prep.js placed the camera.
    afterCamera(dt) {
      const t = performance.now() / 1000
      if (me === 'hidden') {
        const sp = spots[hideAt]
        const yaw = sp.yaw + clamp(getYaw() - s0.yaw, -0.55, 0.55)
        const pitch = clamp(getPitch() - s0.pitch, -0.3, 0.3)
        const cx = sp.x + O.x + sp.nx * 0.02
        const cz = sp.z + O.z + sp.nz * 0.02
        const cy = 1.62 + Math.sin(t * 1.6) * 0.008
        aim(cx, cy, cz, cx - Math.sin(yaw) * Math.cos(pitch), cy - Math.sin(pitch), cz - Math.cos(yaw) * Math.cos(pitch))
      } else if (me === 'down') {
        const px = feet.x + O.x
        const pz = feet.z + O.z
        const y = 0.32 + Math.sin(t * 1.3) * 0.02
        const f = player.facing
        aim(px, y, pz, px + Math.sin(f) * 2, 0.15, pz + Math.cos(f) * 2, 1.25 + Math.sin(t * 0.7) * 0.04)
      } else if (me === 'getup') {
        view.want = 0
        view.rate = 3.5
      }
      view.k += (view.want - view.k) * Math.min(1, dt * view.rate)
      if (view.k < 0.01 && view.want > 0) {
        view.pos.copy(view.tPos)
        view.q.copy(view.tQ)
      } else {
        const f = Math.min(1, dt * view.follow)
        view.pos.lerp(view.tPos, f)
        view.q.slerp(view.tQ, f)
      }
      if (view.k > 0.001) {
        camera.position.lerp(view.pos, view.k)
        camera.quaternion.slerp(view.q, view.k)
      }
      // shake / roll / fov punch
      shake = Math.max(0, shake - dt * 1.6)
      const amp = shake * shake * 0.12 + (ev?.kind === 'faceless' && ev.speed > 4 ? 0.006 : 0)
      if (amp > 0.0005) {
        camera.position.x += (Math.random() - 0.5) * amp
        camera.position.y += (Math.random() - 0.5) * amp
        camera.position.z += (Math.random() - 0.5) * amp
        camera.rotateZ((Math.random() - 0.5) * amp * 0.8)
      }
      if (roll) camera.rotateZ(roll)
      fovAdd += (fovWant - fovAdd) * Math.min(1, dt * (me === 'scare' ? 14 : 3))
      if (Math.abs(fovAdd) > 0.05) {
        camera.fov += fovAdd
        camera.updateProjectionMatrix()
      }
    },
  }
  return night
}
