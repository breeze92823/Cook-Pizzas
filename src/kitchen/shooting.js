import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Object3D, Quaternion, RingGeometry, Vector3 } from 'three'
import { COARSE_POINTER, KITCHEN } from '../config.js'
import { segmentClear } from '../physics.js'
import { nudgeView } from '../camera.js'
import { sfx } from '../audio.js'

// Everything that makes the shotgun feel good, plus the "you shot a real customer" body loop.
//  - fire: 8 buckshot pellets (tracers + sparks + dust where they hit the room), muzzle flash +
//    shell + smoke (anomaly.js), recoil that kicks the view up and settles, camera shake, FOV punch.
//  - anomaly hit: hit-stop freeze, slow-motion ramp, punch-in, hit marker (HEADSHOT above the
//    neck), it is blasted back, flails, glitches, implodes and POPS (shockwave rings, purple/red
//    sparks, black smoke, rising red wisps, a scorch mark), coins rain in, kill combos.
//  - real customer hit: knocked out cold (X eyes), everyone panics, -$, and no customer comes in
//    until you carry the body (fireman's carry) to the Golden Mixer, which churns it away.
// index.js wires it in: `fire`, `candidates`, `interact`, `objective`, `update`, `afterCamera`,
// `timeScale` (main.js multiplies dt by it).
export function createShooting(ctx) {
  const { scene, root, O, camera, fx, ui, customers, gun, room, playerGroup, S } = ctx
  const K = KITCHEN
  const A = K.anomaly
  const mixer = room.mixer

  // --- Camera juice --------------------------------------------------------------------------------
  let trauma = 0
  let fovKick = 0
  let recoilQ = 0 // pitch still to kick up
  let recoilBack = 0 // pitch to settle back down
  let yawQ = 0
  let hitStop = 0
  let slow = 0
  let slowDur = 1
  let realDt = 1 / 60
  const shakeSeed = Math.random() * 100
  let clock = 0
  function punch(tr, fov) {
    trauma = Math.min(1, trauma + tr)
    fovKick += fov
  }

  // --- Tracers (one line per pellet, flash-fade) ------------------------------------------------------
  const PELLETS = K.shoot.pellets
  const tracerPos = new Float32Array(PELLETS * 6)
  const tracerGeo = new BufferGeometry()
  tracerGeo.setAttribute('position', new BufferAttribute(tracerPos, 3))
  const tracerMat = new LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })
  const tracers = new LineSegments(tracerGeo, tracerMat)
  tracers.frustumCulled = false
  tracers.renderOrder = 7
  scene.add(tracers)
  let tracerT = 0

  // --- Shockwave rings (camera-facing + floor) + scorch marks ----------------------------------------------
  const ringMat = () => new MeshBasicMaterial({ color: '#ff3a6a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false, fog: false })
  const ringGeo = new RingGeometry(0.82, 1, 48)
  const airRing = new Mesh(ringGeo, ringMat())
  const floorRing = new Mesh(ringGeo, ringMat())
  floorRing.rotation.x = -Math.PI / 2
  airRing.visible = floorRing.visible = false
  scene.add(airRing, floorRing)
  let ringT = -1
  const scorches = []
  for (let i = 0; i < 4; i++) {
    const m = new Mesh(new CircleGeometry(0.7, 28), new MeshBasicMaterial({ color: '#1a0614', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
    m.rotation.x = -Math.PI / 2
    m.visible = false
    root.add(m)
    scorches.push({ m, t: 0 })
  }
  let scorchI = 0

  // --- Kill bookkeeping ----------------------------------------------------------------------------------
  let combo = 0
  let comboT = 0
  const COMBO = ['', 'DOUBLE KILL!', 'TRIPLE KILL!', 'MEGA KILL!', 'UNSTOPPABLE!']

  // --- Firing ------------------------------------------------------------------------------------------------
  const o = new Vector3()
  const d = new Vector3()
  const pd = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const wp = new Vector3()
  function fire(nightShoot) {
    if (!gun.fire()) return false
    sfx.shotgun()
    gun.muzzle.getWorldPosition(wp)
    fx.burst(wp.x, wp.y, wp.z, { n: 18, speed: [2, 7], colors: ['#fff3a0', '#ffb030', '#ff6a10'], size: [0.05, 0.12], life: [0.05, 0.16], gravity: 0, drag: 7 })
    camera.getWorldPosition(o)
    camera.getWorldDirection(d)
    // recoil + shake + FOV punch
    recoilQ += K.shoot.recoil
    yawQ += (Math.random() - 0.5) * K.shoot.recoil * 0.5
    punch(0.38, 4)
    ui.crossKick?.()
    if (nightShoot?.(o, d)) return true
    const hit = customers.rayHit(o.x - O.x, o.y, o.z - O.z, d.x, d.y, d.z, A.range)
    // pellets: a cone around the aim; they stop at the customer that was hit, or the room
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    let wallHits = 0
    for (let i = 0; i < PELLETS; i++) {
      const a = (i / PELLETS) * Math.PI * 2 + Math.random()
      const r = K.shoot.spread * (i === 0 ? 0 : 0.4 + Math.random() * 0.6)
      pd.copy(d).addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize()
      let dist = A.range
      if (hit) dist = hit.d + (Math.random() - 0.5) * 0.2
      else {
        const f = segmentClear(o.x, o.y, o.z, o.x + pd.x * A.range, o.y + pd.y * A.range, o.z + pd.z * A.range)
        dist = f * A.range
        if (f < 1) {
          wallHits++
          const hx = o.x + pd.x * dist
          const hy = o.y + pd.y * dist
          const hz = o.z + pd.z * dist
          fx.burst(hx - pd.x * 0.05, hy - pd.y * 0.05, hz - pd.z * 0.05, { n: 5, speed: [1.5, 4], up: 0.8, colors: ['#ffe9a0', '#ffb040'], size: [0.03, 0.06], life: [0.15, 0.35], gravity: -9, drag: 2 })
          fx.soft.emit({ pos: [hx - pd.x * 0.08, hy - pd.y * 0.08, hz - pd.z * 0.08], vel: [-pd.x * 0.5, 0.25, -pd.z * 0.5], life: 0.9, size: 0.08, grow: 3, color: '#cfc6b8', alpha: 0.4 })
        }
      }
      // the line starts a little in front of the muzzle
      tracerPos.set([wp.x + pd.x * 0.3, wp.y + pd.y * 0.3, wp.z + pd.z * 0.3, o.x + pd.x * dist, o.y + pd.y * dist, o.z + pd.z * dist], i * 6)
      // a fast glowing slug down each pellet path
      const v = 70
      fx.glow.emit({ pos: [wp.x, wp.y, wp.z], vel: [pd.x * v, pd.y * v, pd.z * v], life: Math.min(0.5, dist / v), size: 0.09, color: '#ffd27a' })
    }
    tracerGeo.attributes.position.needsUpdate = true
    tracerMat.opacity = 0.9
    tracerT = 0.07
    if (wallHits) sfx.impact((Math.random() - 0.5) * 0.4)
    if (!hit) return true
    const c = hit.c
    const hx = o.x + d.x * hit.d
    const hy = o.y + d.y * hit.d
    const hz = o.z + d.z * hit.d
    const head = hit.y > 1.5
    if (c.anomaly) killAnomaly(c, hx, hy, hz, head)
    else knockOut(c, hx, hy, hz)
    return true
  }

  function killAnomaly(c, hx, hy, hz, head) {
    customers.shoot(c, d.x, d.z, head)
    hitStop = K.shoot.hitStop * (head ? 1.6 : 1)
    slow = slowDur = K.shoot.slowmo
    punch(0.75, -9)
    recoilQ += 0.02
    ui.hitMarker?.(head ? 'head' : 'kill')
    ui.flash?.(head ? 'head' : 'kill')
    sfx.fleshHit()
    sfx.anomalyDeath()
    sfx.slowmo()
    if (head) sfx.headshot()
    // the impact itself: dark goo + hot sparks blown through along the shot
    fx.burst(hx, hy, hz, { n: 40, speed: [2, 6], up: 1, colors: ['#2a0a3a', '#6a1a8a', '#0a0008', '#ff2a4a'], layer: 'soft', size: [0.12, 0.32], life: [0.5, 1.1], gravity: -6, shape: fx.DOT })
    fx.burst(hx, hy, hz, { n: 36, speed: [4, 11], colors: ['#ff4a6a', '#ffd27a', '#b04aff', '#ffffff'], size: [0.05, 0.12], life: [0.2, 0.55], gravity: -10, drag: 2.5 })
    for (let i = 0; i < 14; i++) {
      const s = 3 + Math.random() * 6
      fx.glow.emit({ pos: [hx, hy, hz], vel: [d.x * s + fx.rnd(-1.5, 1.5), d.y * s + fx.rnd(0, 2), d.z * s + fx.rnd(-1.5, 1.5)], life: fx.rnd(0.3, 0.7), size: fx.rnd(0.05, 0.1), color: '#ff2a5a', gravity: -9 })
    }
    if (head) fx.burst(hx, hy + 0.1, hz, { n: 24, speed: [2, 5], up: 2, colors: ['#ffffff', '#ffe066'], size: [0.06, 0.12], life: [0.3, 0.6], gravity: -6, ring: true })
    combo = comboT > 0 ? combo + 1 : 0
    comboT = 4.5
    const wasTut = c.tutorial
    if (wasTut) {
      S.anomalyTut = true
      ctx.save()
    }
    c.payout = Math.round(A.reward * ctx.mult() * (head ? A.headshotMult : 1) * (1 + combo * 0.5))
    ctx.onAnomalyKill?.(head) // index.js: achievements / book / quests
    ui.alert(null)
    const sub = [head ? 'HEADSHOT!' : '', COMBO[Math.min(combo, COMBO.length - 1)], wasTut ? (COARSE_POINTER ? 'Tap slot 2 to put the shotgun away' : 'Press 2 to put the shotgun away') : ''].filter(Boolean).join('  ')
    ui.banner('ANOMALY ELIMINATED!', sub, 'green')
  }

  // The anomaly's final pop (customers.js calls this as it implodes to nothing).
  ctx.hooks.onPop = (c) => {
    const x = c.x + O.x
    const z = c.z + O.z
    const y = 1.0 + c.hop
    punch(0.55, -4)
    fx.burst(x, y, z, { n: 70, speed: [4, 10], up: 1, colors: ['#ff2a5a', '#b04aff', '#ffd27a', '#ffffff'], size: [0.06, 0.16], life: [0.4, 0.9], gravity: -6, drag: 2 })
    fx.burst(x, y, z, { n: 26, speed: [1, 3.5], up: 1, colors: ['#120010', '#2a0a2a', '#000000'], layer: 'soft', size: [0.35, 0.7], life: [0.8, 1.6], gravity: 0.6, shape: fx.DOT, grow: 1.2 })
    fx.burst(x, 0.15, z, { n: 40, speed: [3, 6], up: 0.2, colors: ['#ff3a6a', '#ffffff'], size: [0.05, 0.1], life: [0.3, 0.6], gravity: -2, ring: true })
    for (let i = 0; i < 10; i++) fx.glow.emit({ pos: [x + fx.rnd(-0.3, 0.3), y, z + fx.rnd(-0.3, 0.3)], vel: [fx.rnd(-0.3, 0.3), fx.rnd(1.2, 2.6), fx.rnd(-0.3, 0.3)], life: fx.rnd(1.2, 2), size: fx.rnd(0.1, 0.18), color: '#ff1a3a', wander: 4, twinkle: 12 })
    // coins
    fx.burst(x, y + 0.3, z, { n: 22, speed: [2, 4], up: 4, colors: ['#ffd23a', '#fff2a0'], size: [0.08, 0.14], life: [0.8, 1.3], gravity: -12, shape: fx.SPARK })
    ringT = 0
    airRing.position.set(x, y, z)
    floorRing.position.set(x, 0.06, z)
    airRing.visible = floorRing.visible = true
    const sc = scorches[scorchI++ % scorches.length]
    sc.m.position.set(c.x, 0.055, c.z)
    sc.m.rotation.z = Math.random() * 6
    sc.m.visible = true
    sc.t = 9
    const money = c.payout ?? A.reward
    ctx.earn(money, 'catch') // index.js: cash, stats, Wins share, the "catch" daily goal
    ui.popMoney(money)
    sfx.killConfirm()
    sfx.coinCascade()
    sfx.cash()
  }

  function knockOut(c, hx, hy, hz) {
    customers.kill(c, d.x, d.z)
    customers.panic()
    hitStop = K.shoot.hitStop
    punch(0.6, -3)
    ui.hitMarker?.('hit')
    ui.flash?.('red')
    sfx.knockout()
    sfx.panic()
    // comic stars + a puff of dust (no gore)
    fx.burst(hx, hy, hz, { n: 18, speed: [2, 4], up: 1, colors: ['#ffffff', '#ffe066', '#7ad7ff'], size: [0.08, 0.14], life: [0.4, 0.8], gravity: -5, shape: fx.SPARK })
    fx.burst(hx, hy, hz, { n: 12, speed: [0.5, 1.5], colors: ['#e8e0d0'], layer: 'soft', size: [0.2, 0.4], life: [0.6, 1], gravity: 0.3, shape: fx.DOT })
    const lost = Math.min(S.cash, A.wrongPenalty)
    S.cash -= lost
    ctx.markDirty()
    ui.setCash(S.cash, true)
    ui.banner('YOU SHOT A REAL CUSTOMER!', `${lost > 0 ? `-$${lost}. ` : ''}Take the body to the Golden Mixer - no customers until you do!`, 'red')
  }
  ctx.hooks.onFallen = (c) => {
    sfx.bodyFall()
    fx.burst(c.x + O.x - c.kb.x * 0.6, 0.15, c.z + O.z - c.kb.z * 0.6, { n: 16, speed: [1, 2.4], up: 0.3, colors: ['#e8e0d0', '#cfc6b8'], layer: 'soft', size: [0.18, 0.36], life: [0.6, 1.1], gravity: 0.2, shape: fx.DOT, ring: true })
    punch(0.2, 0)
  }

  // --- Carrying a body ------------------------------------------------------------------------------------
  const anchorFP = new Object3D()
  // slung over the right shoulder: hips + legs in the lower right of the view, torso hanging down
  anchorFP.position.set(0.62, -0.6, -1.78)
  anchorFP.rotation.set(Math.PI / 2, 0, 0.35)
  camera.add(anchorFP)
  const anchorTP = new Object3D()
  anchorTP.position.set(0.24, 1.64, 0.92)
  anchorTP.rotation.set(-Math.PI / 2, Math.PI, 0)
  playerGroup.add(anchorTP)
  let carried = null
  let carryT = 0
  const fromP = new Vector3()
  const fromQ = new Quaternion()
  const idQ = new Quaternion()
  function anchor() {
    return ctx.firstPerson() ? anchorFP : anchorTP
  }
  function pickUp(c) {
    carried = c
    customers.carry(c)
    const a = anchor()
    a.attach(c.group)
    fromP.copy(c.group.position)
    fromQ.copy(c.group.quaternion)
    carryT = 0
    sfx.heave()
    ui.banner('Got it!', 'Now throw it in the Golden Mixer', '')
  }
  function dropBody() {
    if (!carried) return false
    const c = carried
    carried = null
    const p = ctx.feet()
    const yaw = ctx.facing()
    customers.dropBody(c, p.x + Math.sin(yaw) * 1.1, p.z + Math.cos(yaw) * 1.1, yaw + Math.PI)
    sfx.heave()
    return true
  }

  // --- The Golden Mixer --------------------------------------------------------------------------------------
  let mixing = null // { c, t, from }
  let churn = 0
  function toMixer() {
    const c = carried
    carried = null
    c.state = 'mixed'
    root.attach(c.group)
    mixing = { c, t: 0, from: c.group.position.clone(), fromQ: c.group.quaternion.clone(), sc: c.group.scale.x }
    sfx.heave()
    sfx.whoosh(0, 0.6)
  }
  const spin = new Quaternion()
  const yAxis = new Vector3(0, 1, 0)
  function updateMixer(dt, t) {
    churn = Math.max(0, churn - dt * 0.6)
    if (mixing) {
      const m = mixing
      m.t += dt
      const g = m.c.group
      const top = new Vector3(mixer.x, mixer.hopperY + 0.9, mixer.z)
      if (m.t < 0.55) {
        // arc up and over into the hopper
        const k = m.t / 0.55
        const e = k * k * (3 - 2 * k)
        g.position.lerpVectors(m.from, top, e)
        g.position.y += Math.sin(k * Math.PI) * 1.1
        g.quaternion.copy(m.fromQ).slerp(idQ, e)
      } else {
        // sucked in head-first: sinks, spins, shrinks; gold sparks and puffs
        const k = Math.min(1, (m.t - 0.55) / 1.6)
        if (!m.started) {
          m.started = true
          sfx.mixerGrind(1.8)
          sfx.bodyFall()
        }
        churn = 1
        g.position.set(mixer.x + (Math.random() - 0.5) * 0.05, top.y - k * 1.2, mixer.z + (Math.random() - 0.5) * 0.05)
        spin.setFromAxisAngle(yAxis, dt * (4 + k * 16))
        g.quaternion.premultiply(spin)
        g.scale.setScalar(m.sc * (1 - k * 0.92))
        if (Math.random() < dt * 30) {
          const wx = mixer.x + O.x
          const wz = mixer.z + O.z
          fx.glow.emit({ pos: [wx + fx.rnd(-0.4, 0.4), mixer.hopperY + 0.1, wz + fx.rnd(-0.4, 0.4)], vel: [fx.rnd(-1.5, 1.5), fx.rnd(2, 4), fx.rnd(-1.5, 1.5)], life: 0.8, size: fx.rnd(0.06, 0.12), color: Math.random() < 0.7 ? '#ffd23a' : '#ffffff', gravity: -6, shape: fx.SPARK })
        }
        if (Math.random() < dt * 8) fx.soft.emit({ pos: [mixer.x + O.x, mixer.hopperY, mixer.z + O.z], vel: [fx.rnd(-0.3, 0.3), 1.2, fx.rnd(-0.3, 0.3)], life: 1.2, size: 0.3, grow: 2, color: '#e8c86a', alpha: 0.35 })
        if (Math.random() < dt * 6) punch(0.08, 0)
        if (k >= 1) {
          customers.remove(m.c)
          mixing = null
          const wx = mixer.x + O.x
          const wz = mixer.z + O.z
          fx.burst(wx, mixer.hopperY + 0.3, wz, { n: 60, speed: [2, 6], up: 3, colors: ['#ffd23a', '#fff2a0', '#ffffff'], size: [0.08, 0.16], life: [0.6, 1.2], gravity: -8, shape: fx.SPARK })
          fx.burst(wx, mixer.hopperY + 0.2, wz, { n: 30, speed: [2, 3], colors: ['#ffd23a'], size: [0.06, 0.1], life: [0.5, 0.8], gravity: -1, ring: true })
          sfx.mixerDone()
          ui.flash?.('gold')
          ui.banner('All clean!', customers.blocked ? 'There is still a body lying around...' : 'Customers are coming back', 'green')
        }
      }
    }
    mixer.update(dt, t, churn)
  }

  // --- Per frame ---------------------------------------------------------------------------------------------------
  const tv = new Vector3()
  return {
    get carrying() {
      return carried
    },
    get busy() {
      return !!mixing
    },
    fire,
    dropBody,
    // Interaction targets (index.js `cand`). `empty` = nothing in your hands.
    candidates(cand, empty, feet) {
      if (carried) {
        cand({ kind: 'mixer', name: 'Golden Mixer', action: 'Throw Body In', at: [mixer.x - 0.7, 1.6, mixer.z], reach: 3.4, gold: true })
        return
      }
      if (!empty || mixing) return
      for (const c of customers.bodies()) cand({ kind: 'body', c, name: c.name, action: 'Pick Up Body', at: [c.x, 0.6, c.z], reach: 2.6 })
      void feet
    },
    interact(tg) {
      if (tg.kind === 'body') pickUp(tg.c)
      else if (tg.kind === 'mixer' && carried) toMixer()
      else return false
      return true
    },
    // The objective while a body is around (null when there is none).
    objective(gunOut, holding) {
      const mx = [mixer.x - 1.1, 1.9, mixer.z]
      if (carried) return { i: 0, text: 'Throw the body in the Golden Mixer!', icon: 'pizza', target: { at: mx, floor: [mixer.x - 1.6, mixer.z] } }
      if (mixing) return { i: 0, text: 'The Golden Mixer is churning...', icon: 'pizza', target: null }
      const b = customers.bodies()[0]
      if (!b) return null
      const text = gunOut ? 'Put the shotgun away (2), then pick up the body' : holding ? 'Drop what you hold (Q) and pick up the body' : 'Pick up the body! No customers until it is gone'
      return { i: 0, text, icon: 'pizza', target: { at: [b.x, 1.0, b.z], floor: [b.x, b.z + 1.2] } }
    },
    onLeave() {
      dropBody()
    },
    // main.js scales the world's dt by this (hit-stop freeze + slow motion), in real seconds.
    timeScale(dt) {
      realDt = dt
      if (hitStop > 0) {
        hitStop -= dt
        return 0.03
      }
      if (slow > 0) {
        slow = Math.max(0, slow - dt)
        const k = 1 - slow / slowDur
        return K.shoot.slowScale + (1 - K.shoot.slowScale) * k * k
      }
      return 1
    },
    update(dt, t) {
      comboT = Math.max(0, comboT - dt)
      // carried body settles into the carry pose
      if (carried) {
        carryT = Math.min(1, carryT + dt * 4)
        const e = carryT * carryT * (3 - 2 * carryT)
        const g = carried.group
        if (g.parent !== anchor()) {
          anchor().attach(g)
          fromP.copy(g.position)
          fromQ.copy(g.quaternion)
        }
        g.position.lerpVectors(fromP, tv.set(0, 0, 0), e)
        g.position.y += Math.sin(t * 9) * 0.015 * Math.min(1, ctx.speed() / 4)
        g.quaternion.copy(fromQ).slerp(idQ, e)
        g.scale.setScalar(1)
      }
      updateMixer(dt, t)
      // tracers fade
      if (tracerT > 0) {
        tracerT -= realDt
        tracerMat.opacity = Math.max(0, tracerT / 0.07) * 0.9
      } else tracerMat.opacity = 0
      // shockwave rings
      if (ringT >= 0) {
        ringT += realDt
        const k = Math.min(1, ringT / 0.45)
        const e = 1 - (1 - k) ** 3
        airRing.scale.setScalar(0.2 + e * 3.2)
        floorRing.scale.setScalar(0.2 + e * 4.5)
        airRing.material.opacity = (1 - k) * 0.9
        floorRing.material.opacity = (1 - k) * 0.8
        camera.getWorldPosition(wp)
        airRing.lookAt(wp)
        if (k >= 1) {
          ringT = -1
          airRing.visible = floorRing.visible = false
        }
      }
      for (const s of scorches) {
        if (!s.m.visible) continue
        s.t -= dt
        s.m.material.opacity = Math.min(0.75, s.t * 0.3)
        if (s.t <= 0) s.m.visible = false
      }
      // a shot anomaly starting to implode
      for (const c of customers.list) {
        if (c.state === 'shot' && c.t > 0.45 && !c.imploding) {
          c.imploding = true
          sfx.implode()
        }
      }
      // knocked-out bodies: little dizzy sparkles
      for (const c of customers.bodies()) {
        if (Math.random() < dt * 3) fx.glow.emit({ pos: [c.x + O.x - Math.sin(c.yaw) * 1.5 + fx.rnd(-0.15, 0.15), 0.45, c.z + O.z - Math.cos(c.yaw) * 1.5 + fx.rnd(-0.15, 0.15)], vel: [0, 0.4, 0], life: 0.8, size: 0.08, color: '#ffe066', shape: fx.SPARK, twinkle: 14 })
      }
    },
    // Camera shake, FOV punch and recoil, after the camera has been placed (real time).
    afterCamera() {
      const dt = realDt
      clock += dt
      if (recoilQ > 0) {
        const step = Math.min(recoilQ, recoilQ * Math.min(1, dt * 28) + 0.002)
        recoilQ -= step
        nudgeView(0, -step)
        recoilBack += step * 0.7
      } else if (recoilBack > 0) {
        const step = Math.min(recoilBack, recoilBack * Math.min(1, dt * 7))
        recoilBack -= step
        nudgeView(0, step)
      }
      if (yawQ !== 0) {
        const s = yawQ * Math.min(1, dt * 20)
        yawQ -= s
        nudgeView(s, 0)
      }
      trauma = Math.max(0, trauma - dt * 1.7)
      fovKick *= Math.exp(-dt * 9)
      if (trauma > 0.001) {
        const s = trauma * trauma
        const n = (f, p) => Math.sin(clock * f + shakeSeed + p) * 0.6 + Math.sin(clock * f * 2.3 + p * 3) * 0.4
        camera.position.x += n(47, 0) * 0.05 * s
        camera.position.y += n(53, 1) * 0.05 * s
        camera.rotateX(n(41, 2) * 0.03 * s)
        camera.rotateY(n(37, 3) * 0.03 * s)
        camera.rotateZ(n(31, 4) * 0.05 * s)
      }
      if (Math.abs(fovKick) > 0.02) {
        camera.fov += fovKick
        camera.updateProjectionMatrix()
      }
    },
  }
}
