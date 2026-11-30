// Procedural sound effects (WebAudio, no asset files). The context is created on the first
// user gesture (browsers block it before that); every call is a no-op until then, and
// nothing here may throw. M mutes.
let ctx = null
let master = null
let noiseBuf = null
let muted = false
let ambient = null
const hooks = []

function make() {
  if (ctx) return
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    master = ctx.createGain()
    master.gain.value = muted ? 0 : 0.85
    // Gentle limiter: the default compressor (-24 dB, 12:1, 30 dB knee) pumped hard on the night
    // drone + stacked stings and sounded like crackling / corrupted audio.
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -8
    comp.knee.value = 6
    comp.ratio.value = 4
    comp.attack.value = 0.004
    comp.release.value = 0.2
    master.connect(comp)
    comp.connect(ctx.destination)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    startAmbient()
    startDread()
    for (const h of hooks) h()
  } catch {
    ctx = null
  }
}

export function installAudio() {
  const unlock = () => {
    make()
    ctx?.resume?.()
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) ctx.suspend?.()
    else ctx.resume?.()
  })
}

export function setMuted(m) {
  muted = m
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.05)
}
export const isMuted = () => muted

// Voice cap: when many one-shots stack (night events, flickers, whispers) new ones are dropped
// instead of piling into a smeared, clipping mess.
const MAX_VOICES = 48
let voices = 0
const ok = () => ctx && ctx.state !== 'closed' && !muted && voices < MAX_VOICES
function track(src) {
  voices++
  src.onended = () => {
    voices = Math.max(0, voices - 1)
  }
}

// A pitched voice with an attack/decay envelope and an optional pitch glide.
function tone({ type = 'sine', f = 440, to = null, dur = 0.3, vol = 0.3, delay = 0, attack = 0.005, pan = 0, vibrato = 0 }) {
  if (!ok()) return
  const t0 = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t0)
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur)
  if (vibrato) {
    const l = ctx.createOscillator()
    const lg = ctx.createGain()
    l.frequency.value = vibrato
    lg.gain.value = f * 0.06
    l.connect(lg)
    lg.connect(o.frequency)
    l.start(t0)
    l.stop(t0 + dur + 0.05)
  }
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.linearRampToValueAtTime(vol, t0 + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g)
  out(g, pan)
  track(o)
  o.start(t0)
  o.stop(t0 + dur + 0.05)
}

function out(node, pan) {
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    node.connect(p)
    p.connect(master)
  } else node.connect(master)
}

// Filtered noise burst, optionally sweeping the filter.
function noise({ dur = 0.2, vol = 0.3, type = 'lowpass', f = 1200, to = null, q = 0.7, delay = 0, pan = 0, attack = 0.004 }) {
  if (!ok()) return
  const t0 = ctx.currentTime + delay
  const s = ctx.createBufferSource()
  s.buffer = noiseBuf
  s.loop = true
  const fl = ctx.createBiquadFilter()
  fl.type = type
  fl.Q.value = q
  fl.frequency.setValueAtTime(f, t0)
  if (to) fl.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.linearRampToValueAtTime(vol, t0 + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  s.connect(fl)
  fl.connect(g)
  out(g, pan)
  track(s)
  s.start(t0, Math.random())
  s.stop(t0 + dur + 0.05)
}

function startAmbient() {
  // Low night wind + traffic rumble (quiet, loops forever).
  const wind = ctx.createBufferSource()
  wind.buffer = noiseBuf
  wind.loop = true
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 420
  const wg = ctx.createGain()
  wg.gain.value = 0.05
  wind.connect(lp)
  lp.connect(wg)
  wg.connect(master)
  wind.start()
  // traffic rumble: gain follows the nearest car
  const rumble = ctx.createBufferSource()
  rumble.buffer = noiseBuf
  rumble.loop = true
  const rl = ctx.createBiquadFilter()
  rl.type = 'lowpass'
  rl.frequency.value = 180
  const rg = ctx.createGain()
  rg.gain.value = 0
  rumble.connect(rl)
  rl.connect(rg)
  rg.connect(master)
  rumble.start()
  // (The old 4.3 kHz cricket oscillator was removed: it was a constant, piercing high-pitched whine.)
  ambient = { rg, rl }
}

// Night loops: a detuned low drone (dread) and a bed of radio static, both silent until set.
let dread = null
function startDread() {
  const g = ctx.createGain()
  g.gain.value = 0
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 260
  lp.Q.value = 1.2
  for (const [f, type] of [[49, 'sawtooth'], [49.6, 'sawtooth'], [73.4, 'triangle'], [98.9, 'sine']]) {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = f
    o.connect(lp)
    o.start()
  }
  const wob = ctx.createOscillator()
  wob.frequency.value = 0.13
  const wg = ctx.createGain()
  wg.gain.value = 120
  wob.connect(wg)
  wg.connect(lp.frequency)
  wob.start()
  lp.connect(g)
  g.connect(master)
  const st = ctx.createBufferSource()
  st.buffer = noiseBuf
  st.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 2600
  bp.Q.value = 0.6
  const sg = ctx.createGain()
  sg.gain.value = 0
  st.connect(bp)
  bp.connect(sg)
  sg.connect(master)
  st.start()
  dread = { g, lp, sg, bp }
}
// 0..1: how heavy the night drone is.
let dreadV = -1
export function setDread(v) {
  if (!ctx || !dread) return
  // called every frame: only touch the params when the value really moves
  if (Math.abs(v - dreadV) < 0.01) return
  dreadV = v
  dread.g.gain.setTargetAtTime(Math.max(0, v) * 0.22, ctx.currentTime, 0.4)
  dread.lp.frequency.setTargetAtTime(180 + v * 420, ctx.currentTime, 0.4)
}
// 0..1: static hiss (glitches, the watcher, being looked at).
// Called every frame. It used to jump the filter to a random frequency every frame, which
// sounded like broken / corrupted audio; now the hiss wanders slowly and only while audible.
let staticV = -1
let staticHopAt = 0
export function setStatic(v) {
  if (!ctx || !dread) return
  const now = ctx.currentTime
  if (Math.abs(v - staticV) >= 0.01) {
    staticV = v
    dread.sg.gain.setTargetAtTime(Math.max(0, v) * 0.16, now, 0.08)
  }
  if (v > 0.01 && now >= staticHopAt) {
    staticHopAt = now + 0.35 + Math.random() * 0.4
    dread.bp.frequency.setTargetAtTime(1800 + Math.random() * 2400, now, 0.25)
  }
}

// Nearest car distance (m) drives the engine rumble.
export function setTraffic(distance, speed = 15) {
  if (!ctx || !ambient) return
  const v = muted ? 0 : Math.max(0, 1 - distance / 40) * 0.16
  ambient.rg.gain.setTargetAtTime(v, ctx.currentTime, 0.1)
  ambient.rl.frequency.setTargetAtTime(120 + speed * 8, ctx.currentTime, 0.2)
}

const sounds = {
  // Car hits the player: thump + crunch + cartoon whistle + boing + star chime. All harmless.
  hit(power = 1) {
    tone({ type: 'sine', f: 170, to: 38, dur: 0.32, vol: 0.9 * power })
    noise({ dur: 0.22, vol: 0.55 * power, f: 2600, to: 300 })
    tone({ type: 'square', f: 700, to: 180, dur: 0.12, vol: 0.12, delay: 0.01 })
    tone({ type: 'sine', f: 520, to: 1500, dur: 0.18, vol: 0.28, delay: 0.1 }) // "wheeee" up...
    tone({ type: 'sine', f: 1500, to: 380, dur: 0.9, vol: 0.22, delay: 0.28, vibrato: 7 }) // ...and down
    for (let i = 0; i < 3; i++) tone({ type: 'triangle', f: 880 * 2 ** (i / 3), dur: 0.14, vol: 0.12, delay: 0.05 + i * 0.045 })
  },
  land() {
    tone({ type: 'sine', f: 120, to: 36, dur: 0.28, vol: 0.85 })
    noise({ dur: 0.18, vol: 0.4, f: 900, to: 120 })
    tone({ type: 'triangle', f: 260, to: 120, dur: 0.18, vol: 0.2, delay: 0.04 })
  },
  // Pop back up: springy boing and a couple of stars.
  recover() {
    tone({ type: 'sine', f: 200, to: 640, dur: 0.22, vol: 0.4, vibrato: 14 })
    tone({ type: 'triangle', f: 640, to: 330, dur: 0.3, vol: 0.2, delay: 0.2, vibrato: 12 })
    for (let i = 0; i < 4; i++) tone({ type: 'sine', f: 1000 + i * 260, dur: 0.1, vol: 0.1, delay: 0.1 + i * 0.05 })
  },
  // Dizzy star ting, one per star.
  dizzy(i = 0) {
    tone({ type: 'sine', f: 1318 + (i % 3) * 220, dur: 0.18, vol: 0.12 })
  },
  // Car horn from a world position: pan -1..1, vol 0..1.
  honk(pan = 0, vol = 1, pitch = 1) {
    for (const f of [392 * pitch, 494 * pitch]) tone({ type: 'sawtooth', f, dur: 0.42, vol: 0.09 * vol, attack: 0.02, pan })
    for (const f of [392 * pitch, 494 * pitch]) tone({ type: 'square', f: f * 1.003, dur: 0.42, vol: 0.05 * vol, attack: 0.02, pan, delay: 0.5 })
    for (const f of [392 * pitch, 494 * pitch]) tone({ type: 'sawtooth', f, dur: 0.3, vol: 0.09 * vol, attack: 0.02, pan, delay: 0.5 })
  },
  whoosh(pan = 0, vol = 1) {
    noise({ type: 'bandpass', f: 250, to: 1400, q: 1.2, dur: 0.55, vol: 0.4 * vol, pan, attack: 0.18 })
  },
  chime() {
    for (let i = 0; i < 4; i++) tone({ type: 'sine', f: 784 * 2 ** ([0, 4, 7, 12][i] / 12), dur: 0.5, vol: 0.18, delay: i * 0.07 })
  },
  openChest() {
    noise({ type: 'bandpass', f: 400, to: 5000, q: 0.8, dur: 0.5, vol: 0.3 })
    for (let i = 0; i < 7; i++) tone({ type: 'sine', f: 660 * 2 ** ([0, 4, 7, 12, 16, 19, 24][i] / 12), dur: 0.45, vol: 0.16, delay: 0.1 + i * 0.07 })
    tone({ type: 'triangle', f: 130, to: 65, dur: 0.4, vol: 0.5 })
  },
  pad(on) {
    tone({ type: 'triangle', f: on ? 520 : 400, to: on ? 780 : 260, dur: 0.16, vol: 0.2 })
  },
  start() {
    for (let i = 0; i < 3; i++) tone({ type: 'square', f: 440 * 2 ** ([0, 4, 7][i] / 12), dur: 0.18, vol: 0.08, delay: i * 0.1 })
  },
  click() {
    tone({ type: 'triangle', f: 640, to: 900, dur: 0.07, vol: 0.18 })
  },
  open() {
    tone({ type: 'sine', f: 420, to: 760, dur: 0.14, vol: 0.2 })
  },
  coin() {
    tone({ type: 'square', f: 988, dur: 0.07, vol: 0.1 })
    tone({ type: 'square', f: 1319, dur: 0.2, vol: 0.1, delay: 0.07 })
  },
  jump() {
    tone({ type: 'sine', f: 280, to: 560, dur: 0.14, vol: 0.12 })
  },

  // --- Kitchen ---------------------------------------------------------------------------------
  // Soft doughy squish (rolling): low thump + muffled noise, pitch varies per stroke.
  squish(p = 1) {
    tone({ type: 'sine', f: 140 * p, to: 70 * p, dur: 0.12, vol: 0.22 })
    noise({ type: 'lowpass', f: 700 * p, to: 200, dur: 0.12, vol: 0.18, attack: 0.01 })
  },
  // Grab a dough ball: squelchy pop.
  grab(golden = false) {
    tone({ type: 'sine', f: 220, to: 480, dur: 0.12, vol: 0.25 })
    noise({ type: 'bandpass', f: 900, to: 300, q: 2, dur: 0.12, vol: 0.2 })
    if (golden) for (let i = 0; i < 4; i++) tone({ type: 'triangle', f: 1046 * 2 ** ([0, 4, 7, 12][i] / 12), dur: 0.2, vol: 0.1, delay: 0.05 + i * 0.05 })
  },
  // Sauce bottle squeeze: wet, bubbly squirt.
  squirt() {
    noise({ type: 'bandpass', f: 500 + Math.random() * 300, to: 250, q: 3, dur: 0.14, vol: 0.22, attack: 0.01 })
    tone({ type: 'sine', f: 180 + Math.random() * 60, to: 110, dur: 0.1, vol: 0.12, vibrato: 30 })
  },
  // Cheese shreds landing: tiny ticks.
  patter() {
    noise({ type: 'highpass', f: 3000 + Math.random() * 2000, dur: 0.03, vol: 0.06 + Math.random() * 0.04 })
  },
  pop() {
    tone({ type: 'sine', f: 520 + Math.random() * 120, to: 900, dur: 0.08, vol: 0.2 })
  },
  // Step complete: bright little fanfare.
  perfect() {
    for (let i = 0; i < 5; i++) tone({ type: 'triangle', f: 659 * 2 ** ([0, 4, 7, 12, 16][i] / 12), dur: 0.28, vol: 0.14, delay: i * 0.06 })
    noise({ type: 'highpass', f: 6000, dur: 0.4, vol: 0.05, delay: 0.1 })
  },
  // Oven: whoosh of the peel + flame roar.
  ovenIn() {
    noise({ type: 'bandpass', f: 300, to: 1200, q: 0.9, dur: 0.6, vol: 0.4, attack: 0.1 })
    tone({ type: 'sine', f: 90, to: 60, dur: 0.6, vol: 0.3, attack: 0.1 })
  },
  crackle() {
    noise({ type: 'highpass', f: 1800 + Math.random() * 2500, dur: 0.02 + Math.random() * 0.03, vol: 0.08 + Math.random() * 0.08 })
  },
  // Kitchen timer ding.
  ding() {
    tone({ type: 'sine', f: 1568, dur: 1.1, vol: 0.25 })
    tone({ type: 'sine', f: 3136, dur: 0.6, vol: 0.07 })
    tone({ type: 'sine', f: 1568, dur: 1.0, vol: 0.18, delay: 0.32 })
  },
  // A small crowd cheering (VIP served, team goal): voice-band noise swells + a whistle.
  cheer() {
    for (let i = 0; i < 6; i++) noise({ type: 'bandpass', f: 600 + Math.random() * 900, q: 1.4, dur: 0.9 + Math.random() * 0.6, vol: 0.12, attack: 0.15, delay: i * 0.05 })
    tone({ type: 'sine', f: 1800, to: 2600, dur: 0.35, vol: 0.08, delay: 0.25 })
    tone({ type: 'sine', f: 2200, to: 1500, dur: 0.3, vol: 0.07, delay: 0.62 })
  },
  // High five: a crisp slap.
  slap() {
    noise({ type: 'highpass', f: 1500, dur: 0.08, vol: 0.4 })
    tone({ type: 'triangle', f: 880, to: 1320, dur: 0.15, vol: 0.12, delay: 0.04 })
  },
  // Cash register cha-ching.
  cash() {
    noise({ type: 'bandpass', f: 2500, q: 4, dur: 0.06, vol: 0.25 })
    tone({ type: 'square', f: 1318, dur: 0.08, vol: 0.08, delay: 0.06 })
    tone({ type: 'square', f: 1760, dur: 0.3, vol: 0.08, delay: 0.13 })
    for (let i = 0; i < 4; i++) tone({ type: 'sine', f: 2637 + i * 200, dur: 0.12, vol: 0.06, delay: 0.16 + i * 0.04 })
  },
  // Counter bell.
  bell() {
    for (const d of [0, 0.18]) {
      tone({ type: 'sine', f: 2093, dur: 0.9, vol: 0.2, delay: d })
      tone({ type: 'sine', f: 5274, dur: 0.4, vol: 0.05, delay: d })
    }
  },
  // Something lands on the floor.
  thud() {
    tone({ type: 'sine', f: 110, to: 50, dur: 0.18, vol: 0.35 })
    noise({ type: 'lowpass', f: 500, dur: 0.1, vol: 0.2 })
  },
  // Conveyor pieces popping in.
  build() {
    tone({ type: 'square', f: 300 + Math.random() * 400, to: 900, dur: 0.07, vol: 0.06 })
  },
  // Conveyor machines ------------------------------------------------------------------------
  // Dough press slamming into a ball of dough: deep thump + doughy splat + metal clank.
  press() {
    tone({ type: 'sine', f: 85, to: 38, dur: 0.38, vol: 0.5 })
    noise({ type: 'lowpass', f: 700, to: 150, dur: 0.22, vol: 0.32 })
    noise({ type: 'bandpass', f: 520, to: 180, q: 2.2, dur: 0.26, vol: 0.26, delay: 0.02 })
    tone({ type: 'triangle', f: 1240, to: 1100, dur: 0.12, vol: 0.05 })
    tone({ type: 'sine', f: 2480, dur: 0.18, vol: 0.025, delay: 0.01 })
  },
  // Hydraulic / steam hiss.
  hiss(vol = 0.12, dur = 0.5) {
    noise({ type: 'highpass', f: 2600, to: 4200, q: 0.6, dur, vol, attack: 0.04 })
    noise({ type: 'bandpass', f: 1500, q: 0.9, dur: dur * 0.7, vol: vol * 0.4, attack: 0.03 })
  },
  // Electric motor spinning up (sauce spinner).
  whirr(dur = 1.4) {
    tone({ type: 'sawtooth', f: 90, to: 260, dur, vol: 0.045, attack: 0.15 })
    tone({ type: 'sine', f: 180, to: 520, dur, vol: 0.05, attack: 0.15 })
  },
  // Rattling hopper (cheese dropper).
  rattle() {
    for (let i = 0; i < 6; i++) noise({ type: 'bandpass', f: 900 + Math.random() * 900, q: 3, dur: 0.04, vol: 0.07, delay: i * 0.05 + Math.random() * 0.02 })
  },
  // Something sliding off the belt into the crate.
  slide() {
    noise({ type: 'bandpass', f: 1400, to: 500, q: 1.2, dur: 0.22, vol: 0.1 })
    tone({ type: 'sine', f: 160, to: 90, dur: 0.12, vol: 0.18, delay: 0.2 })
    noise({ type: 'lowpass', f: 600, dur: 0.08, vol: 0.12, delay: 0.2 })
  },
  // Day complete / goal reached.
  fanfare() {
    const n = [0, 4, 7, 12, 7, 12, 16]
    n.forEach((k, i) => tone({ type: 'triangle', f: 523 * 2 ** (k / 12), dur: 0.3, vol: 0.14, delay: i * 0.09 }))
  },
  // --- Anomalies -------------------------------------------------------------------------------
  // Layered: a sharp crack, a chesty boom, a sub thump and a long room tail.
  shotgun() {
    noise({ type: 'highpass', f: 5200, dur: 0.05, vol: 0.6 })
    noise({ type: 'bandpass', f: 1800, to: 500, q: 0.8, dur: 0.16, vol: 0.8 })
    noise({ type: 'lowpass', f: 3600, to: 140, dur: 0.5, vol: 1.0 })
    tone({ type: 'sine', f: 150, to: 34, dur: 0.38, vol: 1.0 })
    tone({ type: 'triangle', f: 72, to: 30, dur: 0.5, vol: 0.5, delay: 0.01 })
    noise({ type: 'lowpass', f: 900, to: 200, dur: 1.2, vol: 0.12, delay: 0.08, attack: 0.05 }) // room tail
    noise({ type: 'bandpass', f: 600, to: 300, q: 2, dur: 0.5, vol: 0.06, delay: 0.22, attack: 0.04 }) // echo
  },
  // A spent shell hitting the floor (tink, smaller each bounce).
  shell(n = 1) {
    const v = 0.12 / n
    tone({ type: 'sine', f: 2600 + Math.random() * 500, dur: 0.12, vol: v })
    tone({ type: 'sine', f: 4100 + Math.random() * 600, dur: 0.08, vol: v * 0.6 })
    noise({ type: 'bandpass', f: 3000, q: 6, dur: 0.04, vol: v * 0.8 })
  },
  // Pellets hitting a wall / counter.
  impact(pan = 0) {
    noise({ type: 'bandpass', f: 2200 + Math.random() * 1500, q: 2, dur: 0.07, vol: 0.18, pan })
    noise({ type: 'lowpass', f: 700, dur: 0.12, vol: 0.12, pan })
  },
  // Buckshot slamming into an anomaly: wet punch + crunch.
  fleshHit() {
    tone({ type: 'sine', f: 120, to: 45, dur: 0.22, vol: 0.9 })
    noise({ type: 'lowpass', f: 1400, to: 300, dur: 0.18, vol: 0.7 })
    noise({ type: 'bandpass', f: 3200, q: 3, dur: 0.06, vol: 0.35, delay: 0.01 })
  },
  // Head shot: a bright metallic ping on top.
  headshot() {
    tone({ type: 'sine', f: 1760, dur: 0.35, vol: 0.22 })
    tone({ type: 'sine', f: 2640, dur: 0.28, vol: 0.12, delay: 0.02 })
    tone({ type: 'triangle', f: 880, to: 1320, dur: 0.12, vol: 0.12 })
  },
  // The kill confirm: deep "thoom" + rising sparkle.
  killConfirm() {
    tone({ type: 'sine', f: 90, to: 40, dur: 0.6, vol: 0.7 })
    for (let i = 0; i < 5; i++) tone({ type: 'triangle', f: 660 * 2 ** ([0, 4, 7, 12, 16][i] / 12), dur: 0.25, vol: 0.09, delay: 0.05 + i * 0.05 })
  },
  // The anomaly's death: a glitchy, pitch-dropping shriek.
  anomalyDeath() {
    for (const f of [880, 1170, 1390]) tone({ type: 'sawtooth', f, to: f * 0.25, dur: 0.75, vol: 0.07, vibrato: 30 })
    for (let i = 0; i < 6; i++) noise({ type: 'bandpass', f: 800 + Math.random() * 3000, q: 8, dur: 0.05, vol: 0.25, delay: i * 0.07 })
    tone({ type: 'square', f: 220, to: 55, dur: 0.6, vol: 0.06, delay: 0.1 })
  },
  // It collapses in on itself, then pops.
  implode() {
    noise({ type: 'bandpass', f: 300, to: 4000, q: 1.2, dur: 0.35, vol: 0.35, attack: 0.3 })
    tone({ type: 'sine', f: 60, to: 400, dur: 0.32, vol: 0.25, attack: 0.28 })
    tone({ type: 'sine', f: 110, to: 28, dur: 0.7, vol: 1.0, delay: 0.33 })
    noise({ type: 'lowpass', f: 2400, to: 120, dur: 0.8, vol: 0.8, delay: 0.33 })
    noise({ type: 'highpass', f: 6000, dur: 0.4, vol: 0.12, delay: 0.36, attack: 0.02 })
  },
  // Coins raining into the till.
  coinCascade(n = 7) {
    for (let i = 0; i < n; i++) {
      const d = 0.08 + i * 0.055 + Math.random() * 0.03
      tone({ type: 'square', f: 1568 + Math.random() * 400, dur: 0.07, vol: 0.05, delay: d })
      tone({ type: 'sine', f: 2637 + Math.random() * 300, dur: 0.12, vol: 0.06, delay: d + 0.02 })
    }
  },
  // Slow-motion swell.
  slowmo() {
    noise({ type: 'lowpass', f: 300, to: 1600, dur: 0.5, vol: 0.18, attack: 0.3 })
    tone({ type: 'sine', f: 50, to: 90, dur: 0.6, vol: 0.3, attack: 0.2 })
  },
  // A real customer gets knocked out: thump, "oof", sad trombone.
  knockout() {
    tone({ type: 'sine', f: 140, to: 50, dur: 0.3, vol: 0.9 })
    noise({ type: 'lowpass', f: 1000, to: 200, dur: 0.25, vol: 0.5 })
    tone({ type: 'sawtooth', f: 260, to: 170, dur: 0.22, vol: 0.12, vibrato: 6, delay: 0.05 })
    for (let i = 0; i < 4; i++) tone({ type: 'sawtooth', f: [392, 370, 349, 330][i], to: i === 3 ? 260 : null, dur: i === 3 ? 0.9 : 0.32, vol: 0.07, vibrato: i === 3 ? 6 : 0, delay: 0.55 + i * 0.32, attack: 0.03 })
  },
  // A body hitting the floor.
  bodyFall() {
    tone({ type: 'sine', f: 90, to: 40, dur: 0.3, vol: 0.8 })
    noise({ type: 'lowpass', f: 600, to: 150, dur: 0.3, vol: 0.5 })
    noise({ type: 'lowpass', f: 500, dur: 0.12, vol: 0.25, delay: 0.16 })
  },
  // Everyone else screams and runs.
  panic() {
    for (let i = 0; i < 3; i++) tone({ type: 'triangle', f: 700 + i * 180, to: 1300 + i * 200, dur: 0.35, vol: 0.12, vibrato: 16, delay: i * 0.12 })
    noise({ type: 'bandpass', f: 1500, q: 0.8, dur: 0.6, vol: 0.15 })
  },
  // Heaving a body over your shoulder / dropping it.
  heave() {
    tone({ type: 'sine', f: 180, to: 120, dur: 0.25, vol: 0.25 })
    noise({ type: 'bandpass', f: 900, q: 1, dur: 0.3, vol: 0.18 })
  },
  // The Golden Mixer churns: motor spin-up, grinding, clanks.
  mixerGrind(dur = 1.8) {
    tone({ type: 'sawtooth', f: 50, to: 120, dur: 0.6, vol: 0.12, attack: 0.3 })
    tone({ type: 'sawtooth', f: 120, dur, vol: 0.08, vibrato: 14, delay: 0.5 })
    noise({ type: 'bandpass', f: 400, q: 1.5, dur: dur + 0.4, vol: 0.3, delay: 0.3, attack: 0.2 })
    for (let i = 0; i < 9; i++) noise({ type: 'bandpass', f: 1200 + Math.random() * 1800, q: 4, dur: 0.06, vol: 0.22, delay: 0.5 + i * (dur / 9) })
    tone({ type: 'sawtooth', f: 120, to: 40, dur: 0.6, vol: 0.1, delay: dur + 0.4 })
  },
  // Done: a golden fanfare chime.
  mixerDone() {
    for (let i = 0; i < 4; i++) tone({ type: 'triangle', f: 784 * 2 ** ([0, 4, 7, 12][i] / 12), dur: 0.5, vol: 0.1, delay: i * 0.09 })
    tone({ type: 'sine', f: 3136, dur: 0.6, vol: 0.06, delay: 0.36, vibrato: 8 })
  },
  pump() {
    noise({ type: 'bandpass', f: 1900, q: 5, dur: 0.05, vol: 0.32 })
    tone({ type: 'square', f: 260, to: 180, dur: 0.04, vol: 0.06 })
    noise({ type: 'bandpass', f: 1300, q: 5, dur: 0.06, vol: 0.32, delay: 0.15 })
    tone({ type: 'square', f: 320, to: 200, dur: 0.04, vol: 0.06, delay: 0.15 })
  },
  equip() {
    noise({ type: 'bandpass', f: 2400, q: 3, dur: 0.08, vol: 0.25 })
    tone({ type: 'triangle', f: 480, to: 820, dur: 0.08, vol: 0.1, delay: 0.05 })
  },
  // Anomaly spotted: dissonant sting.
  sting() {
    for (const f of [220, 233, 311]) tone({ type: 'sawtooth', f, dur: 1.1, vol: 0.07, attack: 0.02 })
    tone({ type: 'sine', f: 1760, to: 440, dur: 0.9, vol: 0.12, vibrato: 9 })
    noise({ type: 'bandpass', f: 300, to: 1800, q: 1, dur: 0.6, vol: 0.2 })
  },
  // Anomaly dissolves.
  vanish() {
    noise({ type: 'bandpass', f: 700, to: 3500, q: 1.4, dur: 0.55, vol: 0.35 })
    tone({ type: 'sine', f: 620, to: 70, dur: 0.7, vol: 0.3, vibrato: 18 })
  },
  caught() {
    for (let i = 0; i < 4; i++) tone({ type: 'square', f: 523 * 2 ** ([0, 4, 7, 12][i] / 12), dur: 0.22, vol: 0.08, delay: 0.25 + i * 0.08 })
  },
  scream() {
    for (const f of [640, 760, 905]) tone({ type: 'sawtooth', f, to: f * 0.45, dur: 1.0, vol: 0.12, vibrato: 24 })
    noise({ type: 'bandpass', f: 2200, to: 600, q: 0.8, dur: 0.9, vol: 0.6 })
    tone({ type: 'sine', f: 80, to: 30, dur: 0.6, vol: 0.8 })
  },
  // --- Night ------------------------------------------------------------------------------------
  // Night falls: a clock tower toll with a sinking undertone.
  nightFall() {
    for (const d of [0, 1.6, 3.2]) {
      tone({ type: 'sine', f: 196, dur: 2.4, vol: 0.3, delay: d })
      tone({ type: 'sine', f: 392 * 1.007, dur: 1.6, vol: 0.09, delay: d })
      tone({ type: 'triangle', f: 98, dur: 2.6, vol: 0.18, delay: d })
    }
    tone({ type: 'sawtooth', f: 110, to: 55, dur: 4.5, vol: 0.06, attack: 1 })
  },
  // Morning: relief chord + birds.
  dawn() {
    for (const [k, d] of [[0, 0], [4, 0.1], [7, 0.2], [12, 0.3]]) tone({ type: 'triangle', f: 392 * 2 ** (k / 12), dur: 1.6, vol: 0.11, delay: d })
    for (let i = 0; i < 6; i++) tone({ type: 'sine', f: 2600 + Math.random() * 1400, to: 3400 + Math.random() * 800, dur: 0.09, vol: 0.05, delay: 0.6 + i * 0.13 })
  },
  heartbeat(vol = 0.5) {
    tone({ type: 'sine', f: 62, to: 38, dur: 0.16, vol: vol * 0.9 })
    noise({ type: 'lowpass', f: 140, dur: 0.1, vol: vol * 0.5 })
    tone({ type: 'sine', f: 55, to: 34, dur: 0.18, vol: vol * 0.7, delay: 0.19 })
  },
  // Countdown tick (a clock in an empty room).
  tick(hi = false) {
    noise({ type: 'bandpass', f: hi ? 3800 : 2600, q: 6, dur: 0.035, vol: 0.32 })
    tone({ type: 'sine', f: hi ? 1400 : 900, dur: 0.05, vol: 0.06 })
  },
  // Three slow, heavy knocks on the glass door.
  knock() {
    for (const d of [0, 0.55, 1.1]) {
      tone({ type: 'sine', f: 95, to: 55, dur: 0.22, vol: 0.7, delay: d })
      noise({ type: 'lowpass', f: 900, to: 200, dur: 0.12, vol: 0.45, delay: d })
      noise({ type: 'bandpass', f: 2400, q: 8, dur: 0.18, vol: 0.06, delay: d + 0.01 })
    }
  },
  // Door bursts open: creak then slam.
  doorSlam() {
    tone({ type: 'sawtooth', f: 180, to: 90, dur: 0.7, vol: 0.05, vibrato: 33 })
    noise({ type: 'bandpass', f: 600, to: 1600, q: 8, dur: 0.6, vol: 0.12 })
    tone({ type: 'sine', f: 70, to: 30, dur: 0.5, vol: 0.9, delay: 0.62 })
    noise({ type: 'lowpass', f: 2400, to: 140, dur: 0.45, vol: 0.6, delay: 0.62 })
    noise({ type: 'highpass', f: 5000, dur: 0.5, vol: 0.12, delay: 0.64 })
  },
  // Fluorescent tube buzz + zap (lights flicker).
  flicker() {
    tone({ type: 'sawtooth', f: 120, dur: 0.12 + Math.random() * 0.15, vol: 0.05 })
    noise({ type: 'highpass', f: 3500, dur: 0.05, vol: 0.12, delay: Math.random() * 0.05 })
  },
  // Power cut: everything winds down with a thunk.
  powerDown() {
    tone({ type: 'sawtooth', f: 240, to: 30, dur: 1.2, vol: 0.12 })
    tone({ type: 'sine', f: 80, to: 25, dur: 0.6, vol: 0.6, delay: 0.1 })
    noise({ type: 'lowpass', f: 600, to: 60, dur: 0.6, vol: 0.3 })
  },
  // Breathy whisper: noise through shifting formants.
  whisper(pan = 0) {
    for (let i = 0; i < 5; i++) {
      const f = 900 + Math.random() * 2200
      noise({ type: 'bandpass', f, to: f * (0.7 + Math.random() * 0.6), q: 9, dur: 0.18 + Math.random() * 0.2, vol: 0.16, delay: i * 0.17, pan, attack: 0.05 })
    }
  },
  // The arrival sting: a huge low hit with a dissonant cluster.
  reveal() {
    tone({ type: 'sine', f: 55, to: 28, dur: 1.6, vol: 1 })
    noise({ type: 'lowpass', f: 1800, to: 80, dur: 1.2, vol: 0.6 })
    for (const f of [233, 247, 349, 370, 466]) tone({ type: 'sawtooth', f, dur: 2.2, vol: 0.05, attack: 0.01, vibrato: 4 })
    tone({ type: 'sine', f: 2200, to: 900, dur: 1.8, vol: 0.06, vibrato: 11 })
  },
  // The jumpscare: loud, harsh, everything at once.
  screech() {
    for (const f of [820, 1090, 1460, 615]) tone({ type: 'sawtooth', f, to: f * 0.62, dur: 1.15, vol: 0.13, vibrato: 37 })
    noise({ type: 'bandpass', f: 3000, to: 700, q: 0.7, dur: 1.1, vol: 0.9 })
    noise({ type: 'highpass', f: 6000, dur: 0.5, vol: 0.3 })
    tone({ type: 'sine', f: 90, to: 25, dur: 0.9, vol: 1 })
    tone({ type: 'square', f: 47, dur: 0.6, vol: 0.18 })
  },
  // Collapsing: body thud then tinnitus.
  down() {
    tone({ type: 'sine', f: 110, to: 40, dur: 0.35, vol: 0.8 })
    noise({ type: 'lowpass', f: 700, to: 100, dur: 0.3, vol: 0.4 })
    tone({ type: 'sine', f: 5200, dur: 4.5, vol: 0.05, delay: 0.3, attack: 0.3 })
  },
  revive() {
    tone({ type: 'sine', f: 220, to: 660, dur: 0.6, vol: 0.3 })
    for (let i = 0; i < 6; i++) tone({ type: 'triangle', f: 523 * 2 ** ([0, 4, 7, 12, 16, 19][i] / 12), dur: 0.5, vol: 0.12, delay: 0.15 + i * 0.07 })
    noise({ type: 'highpass', f: 5000, dur: 0.8, vol: 0.06, delay: 0.2, attack: 0.2 })
  },
  // A survived event: a shaky exhale + a soft chime.
  survive() {
    noise({ type: 'bandpass', f: 900, to: 400, q: 1.5, dur: 0.9, vol: 0.15, attack: 0.1 })
    for (let i = 0; i < 3; i++) tone({ type: 'sine', f: 659 * 2 ** ([0, 5, 12][i] / 12), dur: 0.7, vol: 0.12, delay: 0.3 + i * 0.12 })
  },
  // A heavy, dragging footstep from somewhere (pan, vol 0..1).
  step(pan = 0, vol = 1) {
    tone({ type: 'sine', f: 70 + Math.random() * 15, to: 40, dur: 0.18, vol: 0.55 * vol, pan })
    noise({ type: 'lowpass', f: 500, to: 120, dur: 0.14, vol: 0.3 * vol, pan })
    noise({ type: 'bandpass', f: 1800, q: 2, dur: 0.25, vol: 0.05 * vol, pan, delay: 0.05, attack: 0.08 })
  },
  // Shadow: wet growl and skittering legs.
  growl(vol = 1, pan = 0) {
    tone({ type: 'sawtooth', f: 62, to: 48, dur: 0.9, vol: 0.12 * vol, vibrato: 21, pan, attack: 0.08 })
    noise({ type: 'lowpass', f: 320, dur: 0.8, vol: 0.32 * vol, pan, attack: 0.1 })
  },
  skitter(vol = 1, pan = 0) {
    for (let i = 0; i < 5; i++) noise({ type: 'bandpass', f: 2800 + Math.random() * 2500, q: 7, dur: 0.02, vol: 0.12 * vol, delay: i * 0.045 + Math.random() * 0.02, pan })
  },
  // The shadow, hit by the muzzle flash: a hissing shriek.
  shriek() {
    tone({ type: 'sawtooth', f: 1400, to: 300, dur: 0.8, vol: 0.12, vibrato: 30 })
    noise({ type: 'highpass', f: 2500, to: 6000, dur: 0.7, vol: 0.35 })
  },
  // Watcher: a wet opening squelch and a rising whine.
  eyeOpen() {
    noise({ type: 'lowpass', f: 400, to: 1400, dur: 0.6, vol: 0.4, attack: 0.1 })
    tone({ type: 'sine', f: 120, to: 60, dur: 1.2, vol: 0.4 })
    tone({ type: 'sine', f: 3000, to: 4200, dur: 2, vol: 0.04, attack: 0.6 })
  },
  eyeClose() {
    noise({ type: 'lowpass', f: 1200, to: 200, dur: 0.6, vol: 0.35 })
    tone({ type: 'sine', f: 90, to: 40, dur: 0.6, vol: 0.4 })
  },
  // Clock/HUD glitch blip.
  glitch() {
    tone({ type: 'square', f: 200 + Math.random() * 1600, dur: 0.04, vol: 0.05 })
    noise({ type: 'highpass', f: 4000, dur: 0.06, vol: 0.08 })
  },
  lockerOpen() {
    noise({ type: 'bandpass', f: 1600, to: 900, q: 6, dur: 0.25, vol: 0.18 })
    tone({ type: 'square', f: 180, to: 120, dur: 0.06, vol: 0.06 })
  },
  lockerClose() {
    tone({ type: 'sine', f: 140, to: 70, dur: 0.15, vol: 0.4 })
    noise({ type: 'bandpass', f: 2200, q: 9, dur: 0.3, vol: 0.12 })
  },
  // Customer runs off scared.
  yelp() {
    tone({ type: 'triangle', f: 700, to: 1300, dur: 0.18, vol: 0.18, vibrato: 18 })
  },
  error() {
    tone({ type: 'square', f: 200, to: 150, dur: 0.16, vol: 0.08 })
  },
}

// Minimum gap (s) between two plays of the same sound. These are fired from per-frame random
// rolls / timers at night and used to stack on top of each other.
const GAP = { flicker: 0.3, whisper: 1.1, heartbeat: 0.3, glitch: 0.15, step: 0.12, skitter: 0.25, growl: 0.7, shriek: 0.5, screech: 1, reveal: 1, crackle: 0.03, patter: 0.03 }
const lastAt = {}
export const sfx = {}
for (const [k, fn] of Object.entries(sounds)) {
  const gap = GAP[k]
  sfx[k] = gap
    ? (...a) => {
        if (!ctx) return
        const now = ctx.currentTime
        if (now - (lastAt[k] ?? -1e9) < gap) return
        lastAt[k] = now
        fn(...a)
      }
    : fn
}
