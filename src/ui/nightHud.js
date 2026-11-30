import './nightHud.css'
import { COARSE_POINTER } from '../config.js'

// Night layer of the kitchen HUD (night.js drives it). Two roots inside #hud: `.night-fx` sits under
// every other widget (VHS bands, static, vignette, locker vents, flashes) and `.night-ui` over them
// (the big red cues, the whisper, LEAVE, the sanity meter, the YOU'RE DOWN screen). Colour grading
// is a CSS filter on the WebGL canvas itself (cheap; no extra render pass). Setters only touch the DOM
// when a value changes.

const HEART = `<svg viewBox="0 0 100 90"><path d="M50 86C20 64 4 48 4 28 4 13 16 3 29 3c9 0 16 5 21 12C55 8 62 3 71 3c13 0 25 10 25 25 0 20-16 36-46 58z" fill="#e8202a" stroke="#6a0008" stroke-width="5"/><path d="M22 18c-6 3-9 9-9 15" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none" opacity=".8"/></svg>`
const CHEF = `<svg viewBox="0 0 100 100"><circle cx="50" cy="56" r="40" fill="#f3d2c0" stroke="#6a3a2a" stroke-width="5"/><path d="M24 40c-12-2-14-22 2-24 2-12 20-14 24-4 6-10 24-8 24 4 16 2 14 22 2 24z" fill="#fff" stroke="#6a3a2a" stroke-width="5"/><path d="M50 50l5 10 11 1-8 7 3 11-11-6-11 6 3-11-8-7 11-1z" fill="#f3a52a" stroke="#7a4a00" stroke-width="3"/></svg>`
const EYE = `<svg viewBox="0 0 100 60"><path d="M4 30C24 4 76 4 96 30 76 56 24 56 4 30z" fill="#fff" stroke="#1a0006" stroke-width="5"/><circle cx="50" cy="30" r="15" fill="#1a0006"/><circle cx="45" cy="25" r="4" fill="#fff"/></svg>`

export function createNightHud(hud, canvas) {
  const fx = document.createElement('div')
  fx.className = 'night-fx'
  fx.innerHTML = `
    <canvas class="n-noise" width="192" height="108"></canvas>
    <div class="n-bands">${'<i></i>'.repeat(5)}</div>
    <div class="n-vig"></div>
    <div class="n-slats"><div class="n-vtop"></div><div class="n-vbot"></div><div class="n-vl"></div><div class="n-vr"></div><div class="n-vent"></div></div>
    <div class="n-flash"></div>`
  hud.el.prepend(fx)
  const ui = document.createElement('div')
  ui.className = 'night-ui'
  ui.innerHTML = `
    <div class="n-late t"></div>
    <div class="n-cue t"></div>
    <div class="n-whisper"></div>
    <div class="n-meter"><i>${EYE}</i><div class="n-mbar"><div class="n-mfill"></div></div></div>
    <button class="n-leave hit" type="button"><span class="t">LEAVE${COARSE_POINTER ? '' : ' [E]'}</span></button>
    <div class="n-down">
      <div class="n-d1 t">YOU'RE DOWN</div>
      <div class="n-d2 t">20.0</div>
      <div class="n-dbar"><div class="n-dfill"></div></div>
      <div class="n-keep"><i>${CHEF}</i><span class="t">REVIVE TO KEEP</span></div>
      <div class="n-keeprow"><span class="t n-kcash"></span><span class="t n-kmult"></span><span class="t n-kday"></span></div>
      <button class="n-revive hit" type="button"><i>${HEART}</i><span class="t n-rlabel">REVIVE (FREE)</span></button>
      <div class="n-buy"><button class="n-pack hit" type="button"><span class="t n-packl"></span></button><button class="n-pass hit" type="button"><span class="t n-passl"></span></button></div>
      <div class="n-dnote t"></div>
    </div>`
  hud.el.appendChild(ui)
  const q = (r, s) => r.querySelector(s)
  const el = {
    noise: q(fx, '.n-noise'),
    bands: [...fx.querySelectorAll('.n-bands i')],
    vig: q(fx, '.n-vig'),
    slats: q(fx, '.n-slats'),
    flash: q(fx, '.n-flash'),
    late: q(ui, '.n-late'),
    cue: q(ui, '.n-cue'),
    whisper: q(ui, '.n-whisper'),
    meter: q(ui, '.n-meter'),
    mfill: q(ui, '.n-mfill'),
    leave: q(ui, '.n-leave'),
    down: q(ui, '.n-down'),
    d2: q(ui, '.n-d2'),
    dfill: q(ui, '.n-dfill'),
    kcash: q(ui, '.n-kcash'),
    kmult: q(ui, '.n-kmult'),
    kday: q(ui, '.n-kday'),
    revive: q(ui, '.n-revive'),
    rlabel: q(ui, '.n-rlabel'),
    pack: q(ui, '.n-pack'),
    packl: q(ui, '.n-packl'),
    pass: q(ui, '.n-pass'),
    passl: q(ui, '.n-passl'),
    dnote: q(ui, '.n-dnote'),
  }
  const nctx = el.noise.getContext('2d')
  const img = nctx.createImageData(192, 108)
  const last = {}
  const set = (k, v, fn) => {
    if (last[k] === v) return
    last[k] = v
    fn(v)
  }
  const retrigger = (node, cls) => {
    node.classList.remove(cls)
    void node.offsetWidth
    node.classList.add(cls)
  }
  let state = { tint: null, k: 0, vhs: 0, noise: 0, vig: 0, down: 0, shake: 0 }
  let bandT = 0

  return {
    // Per-frame look: { tint: 'red' | 'teal' | null, k 0..1, vhs 0..1, noise 0..1, vig 0..1, down 0..1 }
    setFx(s) {
      state = s
    },
    update(dt) {
      const s = state
      // colour grade on the canvas
      const k = Math.round(s.k * 20) / 20
      const d = Math.round(s.down * 10) / 10
      const filt =
        (k > 0 && s.tint === 'red' ? `sepia(${0.85 * k}) saturate(${1 + 2.4 * k}) hue-rotate(${-38 * k}deg) contrast(${1 + 0.18 * k}) brightness(${1 - 0.12 * k}) ` : '') +
        (k > 0 && s.tint === 'teal' ? `sepia(${Math.min(1, k * 1.6)}) hue-rotate(150deg) saturate(${1 + 0.8 * k}) brightness(${1 - 0.06 * k}) ` : '') +
        (d > 0 ? `grayscale(${0.55 * d}) blur(${(2.2 * d).toFixed(1)}px) brightness(${1 - 0.3 * d}) ` : '')
      set('filter', filt, (v) => (canvas.style.filter = v.trim()))
      // VHS: grey bands that jump around + a horizontal tear of the whole picture
      const vhs = s.vhs
      bandT -= dt
      if (vhs > 0.02 && bandT <= 0) {
        bandT = 0.05 + Math.random() * (0.35 - vhs * 0.25)
        for (const b of el.bands) {
          const on = Math.random() < 0.35 + vhs * 0.6
          b.style.opacity = on ? String(0.25 + vhs * 0.55 * Math.random() + 0.2) : '0'
          b.style.top = `${Math.random() * 98}%`
          b.style.height = `${0.6 + Math.random() * (1.5 + vhs * 3.5)}vh`
        }
        const tear = Math.random() < vhs * 0.5 ? (Math.random() - 0.5) * 14 * vhs : 0
        canvas.style.transform = tear ? `translateX(${tear.toFixed(1)}px) skewX(${(tear * 0.08).toFixed(2)}deg)` : ''
      } else if (vhs <= 0.02 && last.vhsOn) {
        for (const b of el.bands) b.style.opacity = '0'
        canvas.style.transform = ''
      }
      last.vhsOn = vhs > 0.02
      // static grain
      const n = Math.max(s.noise, vhs * 0.35)
      set('noise', Math.round(n * 30), (v) => (el.noise.style.opacity = String((v / 30) * 0.42)))
      if (n > 0.01) {
        const px = img.data
        for (let i = 0; i < px.length; i += 4) {
          const v = (Math.random() * 255) | 0
          px[i] = px[i + 1] = px[i + 2] = v
          px[i + 3] = 255
        }
        nctx.putImageData(img, 0, 0)
      }
      set('vig', Math.round(s.vig * 20), (v) => (el.vig.style.opacity = String(v / 20)))
    },
    flash(color = '#fff', strength = 1) {
      el.flash.style.background = color
      el.flash.style.setProperty('--fa', String(strength))
      retrigger(el.flash, 'on')
    },
    // Big red line in the upper middle ("IT'S LATE, NAME.").
    late(text) {
      set('late', text || '', (v) => {
        el.late.textContent = v
        if (v) retrigger(el.late, 'on')
        else el.late.classList.remove('on')
      })
    },
    // Big red cue near the bottom ("HIDE! 9", "STAND STILL!"). bump re-plays the pop.
    cue(text, bump = false) {
      if (bump && text) {
        last.cue = text
        el.cue.textContent = text
        return retrigger(el.cue, 'on')
      }
      set('cue', text || '', (v) => {
        el.cue.textContent = v
        if (v) retrigger(el.cue, 'on')
        else el.cue.classList.remove('on')
      })
    },
    whisper(text) {
      set('whisper', text || '', (v) => {
        el.whisper.textContent = v
        el.whisper.classList.toggle('on', !!v)
      })
    },
    // Inside a locker: vents over the view + the LEAVE button.
    hidden(on) {
      set('hidden', on, (v) => {
        el.slats.classList.toggle('on', v)
        el.leave.classList.toggle('on', v)
        document.body.classList.toggle('night-hidden', v)
      })
    },
    // Breath of the vents (the view through the slats darkens when something stands outside).
    ventShade(k) {
      set('vent', Math.round(k * 20), (v) => el.slats.style.setProperty('--shade', String(v / 20)))
    },
    meter(v) {
      set('meterOn', v != null, (on) => el.meter.classList.toggle('on', on))
      if (v == null) return
      set('meter', Math.round(v * 200), (x) => {
        el.mfill.style.width = `${x / 2}%`
        el.meter.classList.toggle('low', x < 70)
      })
    },
    // The YOU'RE DOWN screen: d = { left, total, cash, mult, day, revive: label|null, pack, packOk, pass, passOk, note } or null.
    down(d) {
      set('downOn', !!d, (on) => {
        el.down.classList.toggle('on', on)
        document.body.classList.toggle('night-down', on)
      })
      if (!d) return
      set('dsecs', Math.ceil(d.left * 10), () => {
        el.d2.textContent = d.left.toFixed(1)
        el.dfill.style.width = `${(d.left / d.total) * 100}%`
      })
      set('dinfo', `${d.cash}|${d.mult}|${d.day}|${d.revive}|${d.pack}|${d.packOk}|${d.pass}|${d.passOk}|${d.note}`, () => {
        el.kcash.textContent = `$${d.cash.toLocaleString()}`
        el.kmult.textContent = `x${d.mult} CASH`
        el.kday.textContent = `DAY ${d.day}`
        el.rlabel.textContent = d.revive ?? 'NO FREE REVIVE'
        el.revive.disabled = !d.revive
        el.packl.textContent = d.pack
        el.pack.disabled = !d.packOk
        el.passl.textContent = d.pass
        el.pass.disabled = !d.passOk
        el.dnote.textContent = d.note || ''
      })
    },
    onLeave(fn) {
      el.leave.addEventListener('click', fn)
    },
    onRevive(fn) {
      el.revive.addEventListener('click', fn)
    },
    onPack(fn) {
      el.pack.addEventListener('click', fn)
    },
    onPass(fn) {
      el.pass.addEventListener('click', fn)
    },
    reset() {
      state = { tint: null, k: 0, vhs: 0, noise: 0, vig: 0, down: 0 }
      this.update(0)
      this.late(null)
      this.cue(null)
      this.whisper(null)
      this.hidden(false)
      this.meter(null)
      this.down(null)
      canvas.style.filter = ''
      canvas.style.transform = ''
      last.filter = ''
    },
  }
}
