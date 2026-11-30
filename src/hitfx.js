import { AdditiveBlending, CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three'
import { TRAFFIC } from './config.js'
import { sfx } from './audio.js'
import { paintSoftDot } from './textures.js'

// The "got hit by a car" moment. Nothing here hurts: the player is thrown in a comic arc, tumbles,
// squashes on landing, lies dazed with orbiting stars, then boings back up. Around it: a freeze
// frame and slow-motion ramp, camera shake + FOV punch, a flash, a comic word, impact burst, dust,
// and sounds. main.js applies `apply(group)` to the avatar group each frame and `applyCamera`
// after the camera update, and scales dt by `update()`'s return value.
const WORDS = ['BONK!', 'WHAM!', 'BOING!', 'OOF!', 'POW!', 'SPLAT!', 'ZOINKS!', 'WHOOSH!']
const WORD_COLORS = [['#ffe14a', '#a33a00'], ['#ff7ad9', '#7a0f5e'], ['#7ef0ff', '#07526b'], ['#9dff6a', '#13601a'], ['#ff8a5a', '#7a1a00']]
const easeOutBack = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

export function createHitFx({ scene, fx, player, launch, group, onHit }) {
  // --- Comic word sprite ----------------------------------------------------------------------
  const wc = document.createElement('canvas')
  wc.width = 512
  wc.height = 200
  const wt = new CanvasTexture(wc)
  wt.colorSpace = SRGBColorSpace
  const word = new Sprite(new SpriteMaterial({ map: wt, transparent: true, depthTest: false, depthWrite: false, fog: false }))
  word.visible = false
  word.renderOrder = 20
  scene.add(word)
  const paintWord = (text, [fill, stroke]) => {
    const x = wc.getContext('2d')
    x.clearRect(0, 0, 512, 200)
    x.font = '700 130px Fredoka, "Arial Black", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineJoin = 'round'
    x.lineWidth = 34
    x.strokeStyle = '#1a0a2a'
    x.strokeText(text, 256, 104)
    x.lineWidth = 16
    x.strokeStyle = stroke
    x.strokeText(text, 256, 104)
    x.fillStyle = fill
    x.fillText(text, 256, 104)
    wt.needsUpdate = true
  }
  // --- Impact flash sprite ---------------------------------------------------------------------
  const flashTex = new CanvasTexture(paintSoftDot(128))
  const flash = new Sprite(new SpriteMaterial({ map: flashTex, color: '#fff4c0', transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }))
  flash.visible = false
  flash.renderOrder = 19
  scene.add(flash)
  // --- Screen flash (DOM) -------------------------------------------------------------------------
  const overlay = document.createElement('div')
  overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;background:radial-gradient(ellipse at center, rgba(255,255,255,0.55) 0%, rgba(255,120,80,0.22) 45%, rgba(255,60,40,0.55) 100%)'
  document.body.appendChild(overlay)

  const s = {
    phase: 'none', // none | air | down | rise
    t: 0,
    air: 0,
    spin: 0,
    lieFrom: 0,
    lieTo: -Math.PI / 2,
    squash: 0,
    hitStop: 0,
    slow: 0,
    shake: 0,
    fovKick: 0,
    wordT: 99,
    flashT: 99,
    invuln: TRAFFIC.spawnGrace,
    hits: 0,
    dizzyTick: 0,
    lastTime: 0,
  }

  function trigger(car) {
    if (s.phase !== 'none' || s.invuln > 0) return false
    s.hits++
    s.phase = 'air'
    s.t = 0
    s.air = 0
    s.spin = 0
    s.hitStop = TRAFFIC.hitStop
    s.slow = 0.7
    s.shake = TRAFFIC.shake
    s.fovKick = 14
    player.stunned = true
    const side = Math.sign(player.position.x - car.x) || (Math.random() < 0.5 ? -1 : 1)
    const L = TRAFFIC.launch
    player.facing = car.dir > 0 ? Math.PI : 0 // looks back at the car that hit them
    launch(side * (L.side + Math.random() * 2), L.up, car.dir * (car.speed * L.forward))
    const p = player.position
    fx.burst(p.x, p.y + 1.1, p.z, { n: 34, speed: [3, 10], up: 1.5, life: [0.35, 0.9], size: [0.25, 0.65], colors: ['#ffe14a', '#ffffff', '#ff8a2a', '#ff5a5a'], gravity: -7, drag: 1.1 })
    fx.burst(p.x, p.y + 1.1, p.z, { n: 16, speed: [4, 6], life: [0.25, 0.4], size: [0.5, 0.9], color: '#fff6c8', shape: 0, ring: true, gravity: 0, drag: 3.5 })
    fx.burst(p.x, p.y + 0.2, p.z, { n: 12, speed: [2, 5], life: [0.6, 1.2], size: [1.0, 1.8], color: '#8a90a4', gravity: 0.4, drag: 1.8, shape: 0, layer: 'soft', ring: true, grow: 1.5 })
    const c = WORD_COLORS[s.hits % WORD_COLORS.length]
    paintWord(WORDS[Math.floor(Math.random() * WORDS.length)], c)
    s.wordT = 0
    s.flashT = 0
    flash.position.set(p.x, p.y + 1.1, p.z)
    sfx.hit(1)
    onHit?.(s.hits, car)
    return true
  }

  function landed() {
    s.phase = 'down'
    s.t = 0
    s.lieFrom = group.rotation.x
    s.lieTo = -Math.PI / 2 + Math.PI * 2 * Math.round((s.lieFrom + Math.PI / 2) / (Math.PI * 2))
    s.squash = 1
    s.shake = Math.max(s.shake, 0.3)
    s.dizzyTick = 0
    const p = player.position
    fx.burst(p.x, p.y + 0.15, p.z, { n: 14, speed: [2, 5], life: [0.5, 1], size: [1.0, 1.8], color: '#9aa0b4', gravity: 0.5, drag: 1.8, shape: 0, layer: 'soft', ring: true, grow: 1.6 })
    fx.burst(p.x, p.y + 0.3, p.z, { n: 12, speed: [2, 6], up: 2, colors: ['#ffe14a', '#fff'], life: [0.3, 0.7], size: [0.2, 0.4], gravity: -8 })
    sfx.land()
  }

  function rise() {
    s.phase = 'rise'
    s.t = 0
    sfx.recover()
    const p = player.position
    fx.burst(p.x, p.y + 1, p.z, { n: 14, speed: [2, 5], up: 2, colors: ['#ffe14a', '#7ef0ff', '#fff'], life: [0.4, 0.8], size: [0.25, 0.5], gravity: -4 })
  }

  return {
    trigger,
    get active() {
      return s.phase !== 'none'
    },
    get hits() {
      return s.hits
    },
    grace: () => s.invuln,
    // Real dt in, time scale (for the world) out.
    update(dt) {
      s.invuln = Math.max(0, s.invuln - dt)
      s.shake *= Math.exp(-7 * dt)
      s.fovKick *= Math.exp(-5 * dt)
      let scale = 1
      if (s.hitStop > 0) {
        s.hitStop -= dt
        scale = 0.03
      } else if (s.slow > 0) {
        s.slow = Math.max(0, s.slow - dt)
        scale = 0.35 + 0.65 * (1 - s.slow / 0.7)
      }
      s.t += dt * (s.hitStop > 0 ? 0 : 1)
      if (s.phase === 'air') {
        s.air += dt * scale
        s.spin += 11 * dt * scale
        group.rotation.x = -s.spin
        // landed (the controller reports ground again after a short flight)
        if (s.air > 0.2 && player.grounded) landed()
        if (s.air > 4) landed() // safety
      } else if (s.phase === 'down') {
        const k = Math.min(1, s.t / 0.14)
        group.rotation.x = s.lieFrom + (s.lieTo - s.lieFrom) * (1 - (1 - k) ** 2)
        s.squash = Math.max(0, s.squash - dt * 4)
        s.dizzyTick -= dt
        const p = player.renderPosition
        const a = performance.now() / 1000
        for (let i = 0; i < 2; i++) {
          const an = a * 7 + i * Math.PI
          fx.glow.emit({ pos: [p.x + Math.cos(an) * 0.85, p.y + 0.95 + Math.sin(a * 3 + i) * 0.1, p.z + Math.sin(an) * 0.85], life: 0.32, size: 0.36, color: '#ffe14a', shape: 1 })
        }
        if (s.dizzyTick <= 0) {
          s.dizzyTick = 0.32
          sfx.dizzy(Math.floor(a * 3))
        }
        if (s.t > TRAFFIC.stun) rise()
      } else if (s.phase === 'rise') {
        const k = Math.min(1, s.t / 0.38)
        group.rotation.x = s.lieTo * (1 - easeOutBack(k))
        if (k > 0.55) player.stunned = false // control back just before the pop finishes
        if (k >= 1) {
          s.phase = 'none'
          group.rotation.x = 0
          player.stunned = false
          s.invuln = TRAFFIC.hitCooldown
        }
      }
      // comic word: pop, hang, fade
      if (s.wordT < 1.2) {
        s.wordT += dt
        const t = s.wordT
        const pop = t < 0.25 ? easeOutBack(t / 0.25) : 1
        const p = player.renderPosition
        word.visible = true
        word.position.set(p.x, p.y + 3.3 + t * 0.9, p.z)
        word.scale.set(5.2 * pop, 2.03 * pop, 1)
        word.material.rotation = Math.sin(t * 14) * 0.08 * (1 - t)
        word.material.opacity = t < 0.8 ? 1 : 1 - (t - 0.8) / 0.4
      } else word.visible = false
      if (s.flashT < 0.3) {
        s.flashT += dt
        const k = s.flashT / 0.3
        flash.visible = true
        flash.scale.setScalar(2 + k * 8)
        flash.material.opacity = (1 - k) * 0.9
        overlay.style.opacity = String(Math.max(0, 1 - k * 1.6) * 0.8)
      } else {
        flash.visible = false
        overlay.style.opacity = '0'
      }
      return scale
    },
    // Visual transform on the avatar group (called after its position/yaw are set).
    apply(g) {
      if (s.phase === 'none') {
        g.rotation.x = 0
        g.scale.set(1, 1, 1)
        return
      }
      let sy = 1
      let sxz = 1
      if (s.phase === 'down') {
        sy = 1 - s.squash * 0.35
        sxz = 1 + s.squash * 0.25
        g.position.y += 0.3
      } else if (s.phase === 'rise') {
        const k = Math.min(1, s.t / 0.38)
        const st = Math.sin(k * Math.PI) * 0.22
        sy = 1 + st
        sxz = 1 - st * 0.5
        g.position.y += 0.3 * (1 - k)
      } else if (s.phase === 'air') {
        sy = 1.08
        sxz = 0.95
      }
      g.scale.set(sxz, sy, sxz)
    },
    applyCamera(camera) {
      if (s.shake > 0.004) {
        camera.position.x += (Math.random() - 0.5) * s.shake
        camera.position.y += (Math.random() - 0.5) * s.shake
        camera.position.z += (Math.random() - 0.5) * s.shake
      }
      if (s.fovKick > 0.05) {
        camera.fov += s.fovKick
        camera.updateProjectionMatrix()
      }
    },
  }
}
