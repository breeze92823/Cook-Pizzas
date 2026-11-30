import './kitchenHud.css'
import { COARSE_POINTER, KITCHEN, PROGRESS } from '../config.js'
const KITCHEN_FRIEND = PROGRESS.friendBonus

// Kitchen HUD layer, added into the lobby HUD root (#hud) so it shares its outlined-text styles and
// 1u scaling. body.in-kitchen hides the lobby-only widgets; body.prep-mode switches to the prep
// layout (task bar top-right, hint bar + Exit at the bottom). Setters only touch the DOM on change.

export const ICON = {
  dough: `<svg viewBox="0 0 100 100"><defs><radialGradient id="kd" cx=".38" cy=".32" r=".7"><stop offset="0" stop-color="#fffaf0"/><stop offset=".6" stop-color="#f1dfb8"/><stop offset="1" stop-color="#cfb27c"/></radialGradient></defs><ellipse cx="50" cy="54" rx="42" ry="38" fill="url(#kd)" stroke="#7a5a2a" stroke-width="4"/><path d="M28 40c6-8 16-12 26-12" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".8"/></svg>`,
  golden: `<svg viewBox="0 0 100 100"><defs><radialGradient id="kg" cx=".38" cy=".32" r=".7"><stop offset="0" stop-color="#fff6b0"/><stop offset=".6" stop-color="#ffc21a"/><stop offset="1" stop-color="#c98a00"/></radialGradient></defs><ellipse cx="50" cy="54" rx="42" ry="38" fill="url(#kg)" stroke="#7a4a00" stroke-width="4"/><path d="M76 16l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fff"/></svg>`,
  pin: `<svg viewBox="0 0 100 100"><g transform="rotate(-40 50 50)"><rect x="6" y="44" width="16" height="12" rx="5" fill="#8a4a22" stroke="#4a2208" stroke-width="3"/><rect x="78" y="44" width="16" height="12" rx="5" fill="#8a4a22" stroke="#4a2208" stroke-width="3"/><rect x="20" y="36" width="60" height="28" rx="12" fill="#f0b36a" stroke="#6a3a10" stroke-width="4"/><rect x="26" y="40" width="48" height="7" rx="3" fill="#ffe0b0"/></g></svg>`,
  sauce: `<svg viewBox="0 0 100 100"><path d="M46 6h8l3 14h-14z" fill="#f4f4f4" stroke="#555" stroke-width="3"/><rect x="38" y="20" width="24" height="10" rx="3" fill="#f4f4f4" stroke="#555" stroke-width="3"/><path d="M32 34c0-6 36-6 36 0v52c0 8-36 8-36 0z" fill="#e0262b" stroke="#6a0a10" stroke-width="4"/><circle cx="50" cy="60" r="10" fill="#fff"/><circle cx="50" cy="60" r="6" fill="#e0262b"/><path d="M38 40v30" stroke="#fff" stroke-width="4" opacity=".5" stroke-linecap="round"/></svg>`,
  cheese: `<svg viewBox="0 0 100 100"><path d="M8 64 62 26l30 18v28L8 82z" fill="#ffd23a" stroke="#8a5a06" stroke-width="4" stroke-linejoin="round"/><path d="M8 64l84-20" stroke="#8a5a06" stroke-width="3"/><circle cx="34" cy="72" r="5" fill="#e0a010"/><circle cx="62" cy="64" r="6" fill="#e0a010"/><circle cx="80" cy="58" r="4" fill="#e0a010"/><circle cx="58" cy="40" r="4" fill="#e0a010"/></svg>`,
  oven: `<svg viewBox="0 0 100 100"><path d="M12 84c0-44 18-68 38-68s38 24 38 68z" fill="#c8513a" stroke="#5a1a0a" stroke-width="4"/><path d="M34 84V66c0-10 7-16 16-16s16 6 16 16v18z" fill="#2a1008" stroke="#5a1a0a" stroke-width="3"/><path d="M42 82c0-8 4-12 8-18 4 6 8 10 8 18z" fill="#ff8a1a"/><path d="M47 82c0-4 2-6 3-9 1 3 3 5 3 9z" fill="#ffe066"/><path d="M6 84h88" stroke="#5a1a0a" stroke-width="6" stroke-linecap="round"/></svg>`,
  pizza: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#d9913f" stroke="#6a2f05" stroke-width="5"/><circle cx="50" cy="50" r="35" fill="#ffd36a"/><g fill="#d63a1f" stroke="#7a1a08" stroke-width="2.5"><circle cx="36" cy="36" r="8"/><circle cx="64" cy="40" r="8"/><circle cx="50" cy="66" r="8"/><circle cx="30" cy="62" r="6"/><circle cx="70" cy="64" r="6"/></g></svg>`,
  raw: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#f0d9a8" stroke="#8a6a3a" stroke-width="5"/><circle cx="50" cy="50" r="35" fill="#c8301a"/><g fill="#fff0b0"><rect x="30" y="34" width="14" height="4" rx="2" transform="rotate(20 37 36)"/><rect x="56" y="30" width="14" height="4" rx="2" transform="rotate(-30 63 32)"/><rect x="44" y="56" width="14" height="4" rx="2"/><rect x="62" y="60" width="12" height="4" rx="2" transform="rotate(50 68 62)"/></g></svg>`,
  sun: `<svg viewBox="0 0 100 100"><g fill="#ffb300" stroke="#a85a00" stroke-width="2">${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 50 50)" d="M50 2l7 18H43z"/>`).join('')}</g><circle cx="50" cy="50" r="30" fill="#ffc21a" stroke="#a85a00" stroke-width="4"/><circle cx="50" cy="50" r="22" fill="#ffd84a"/></svg>`,
  moon: `<svg viewBox="0 0 100 100"><path d="M64 10a40 40 0 1 0 26 54A32 32 0 0 1 64 10z" fill="#ffe9a0" stroke="#8a6a20" stroke-width="4"/></svg>`,
  gun: `<svg viewBox="0 0 100 100"><g transform="rotate(-28 50 50)"><path d="M4 52h22l8-6h10v14H30l-14 10H6z" fill="#b0622c" stroke="#3a1a06" stroke-width="3" stroke-linejoin="round"/><rect x="40" y="42" width="22" height="14" rx="2" fill="#4a4d55" stroke="#15161a" stroke-width="3"/><rect x="60" y="43" width="36" height="6" rx="2" fill="#2c2e33" stroke="#15161a" stroke-width="2.5"/><rect x="62" y="50" width="22" height="7" rx="3" fill="#b0622c" stroke="#3a1a06" stroke-width="2.5"/><path d="M46 56l-3 8h6l2-8" fill="#2c2e33" stroke="#15161a" stroke-width="2"/></g></svg>`,
  bell: `<svg viewBox="0 0 100 100"><rect x="8" y="74" width="84" height="10" rx="4" fill="#c88a10" stroke="#5a3a00" stroke-width="4"/><path d="M16 74c0-26 15-42 34-42s34 16 34 42z" fill="#ffd23a" stroke="#5a3a00" stroke-width="4"/><circle cx="50" cy="26" r="7" fill="#ffd23a" stroke="#5a3a00" stroke-width="4"/><path d="M30 60c2-10 8-16 16-18" stroke="#fff6c0" stroke-width="6" stroke-linecap="round" fill="none"/></svg>`,
  scare: `<svg viewBox="0 0 200 200"><defs><radialGradient id="ksf" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#ffb347"/><stop offset=".55" stop-color="#d0560e"/><stop offset="1" stop-color="#3a0c02"/></radialGradient><radialGradient id="kse" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff2a0"/><stop offset=".35" stop-color="#ff3a1a"/><stop offset="1" stop-color="#1a0000"/></radialGradient></defs><ellipse cx="100" cy="104" rx="92" ry="90" fill="url(#ksf)"/><path d="M30 78q22-22 50 0q-24 18-50 0z" fill="#120200"/><path d="M120 78q28-22 50 0q-26 18-50 0z" fill="#120200"/><circle cx="55" cy="78" r="9" fill="url(#kse)"/><circle cx="145" cy="78" r="9" fill="url(#kse)"/><path d="M28 118q72 70 144 0q-10 52-72 60q-62-8-72-60z" fill="#120200"/><path d="M34 122l10 18 10-14 10 18 10-16 10 18 8-16 8 16 10-18 10 16 10-18 10 14 10-18" fill="none" stroke="#fff4d6" stroke-width="7" stroke-linejoin="round"/><path d="M52 170l10-16 10 14 10-16 10 16 10-16 10 16 10-14 10 16" fill="none" stroke="#fff4d6" stroke-width="6" stroke-linejoin="round"/></svg>`,
  moonRed: `<svg viewBox="0 0 100 100"><path d="M64 8a42 42 0 1 0 28 58A33 33 0 0 1 64 8z" fill="#e8323a" stroke="#5a0008" stroke-width="5"/><path d="M60 30l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z" fill="#ffb0b0"/><path d="M30 40c-4 8-4 18 2 26" stroke="#ff8a8a" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`,
  locker: `<svg viewBox="0 0 100 100"><rect x="22" y="6" width="56" height="88" rx="5" fill="#5a6a8a" stroke="#1b2236" stroke-width="5"/><g stroke="#1b2236" stroke-width="4" stroke-linecap="round"><path d="M34 20h32M34 28h32M34 36h32"/></g><rect x="62" y="50" width="6" height="16" rx="2" fill="#d8dce6"/><circle cx="44" cy="62" r="5" fill="#7ccaff"/><circle cx="56" cy="62" r="5" fill="#7ccaff"/></svg>`,
  eye: `<svg viewBox="0 0 100 100"><path d="M6 50C26 18 74 18 94 50 74 82 26 82 6 50z" fill="#f2ece2" stroke="#3a0006" stroke-width="5"/><circle cx="50" cy="50" r="20" fill="#3a2a1e"/><circle cx="50" cy="50" r="10" fill="#000"/><circle cx="44" cy="44" r="4" fill="#fff"/><path d="M20 40l-8-8M30 30l-4-10M80 40l8-8M70 30l4-10" stroke="#c81e2a" stroke-width="3" stroke-linecap="round"/></svg>`,
  shadow: `<svg viewBox="0 0 100 100"><ellipse cx="50" cy="58" rx="40" ry="28" fill="#0a0810" stroke="#000" stroke-width="4"/><path d="M14 62l-8 12M24 70l-6 14M76 70l6 14M86 62l8 12" stroke="#0a0810" stroke-width="5" stroke-linecap="round"/><path d="M26 58q24 22 48 0" fill="#3a0410"/><path d="M28 58l5 7 5-6 5 7 5-7 5 7 5-7 5 6 5-7" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/><circle cx="40" cy="44" r="3" fill="#fff"/><circle cx="60" cy="44" r="3" fill="#fff"/></svg>`,
  dollar: `<svg viewBox="0 0 60 100"><text x="30" y="82" text-anchor="middle" font-family="Fredoka, Arial Black" font-weight="700" font-size="96" fill="#3ee04a" stroke="#0f4a0a" stroke-width="8" paint-order="stroke">$</text></svg>`,
}
const STEPS = ['dough', 'pin', 'sauce', 'cheese', 'oven', 'pizza']
const fmtTime = (min) => {
  const h = Math.floor(min / 60) % 24 // the clock runs past midnight (24:00+ = AM)
  const mm = String(Math.floor(min % 60)).padStart(2, '0')
  return `${((h + 11) % 12) + 1}:${mm} ${h >= 12 ? 'PM' : 'AM'}`
}
const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function createKitchenHud(hud) {
  const root = document.createElement('div')
  root.className = 'kitchen-ui'
  root.innerHTML = `
    <div class="k-clock"><div class="k-sun">${ICON.sun}</div><div class="k-clockbox"><span class="t k-time">8:00 AM</span><span class="t k-day">DAY 1</span></div><span class="t k-rating"></span></div>
    <div class="k-goal"><span class="t k-goaltitle">TODAY: Sell 2 pizzas</span><div class="k-goalbar"><div class="k-goalfill"></div><span class="t k-goaltext">0/2 (+$300)</span></div>
      <div class="k-next"><span class="t k-nexttext"></span><div class="k-nextbar"><div class="k-nextfill"></div></div></div></div>
    <button class="k-recipe hit" type="button"><span class="t"></span><span class="k-key">T</span></button>
    <div class="k-task"><div class="k-taskicon"></div><div class="k-taskbox"><span class="t k-tasktext"></span><div class="k-steps">${STEPS.map((s) => `<i class="k-step">${ICON[s]}</i>`).join('')}<div class="k-stepline"><div class="k-stepfill"></div></div><span class="t k-stepn">1/6</span></div></div></div>
    <div class="k-dough"><i>${ICON.dough}</i><span class="t k-doughn">1,503 dough left</span></div>
    <button class="k-bag hit" type="button" title="Dough bag: tap (or E) to take the next dough"><i>${ICON.dough}</i><span class="t k-bagn">x0</span><span class="k-key">E</span></button>
    <div class="k-cash">
      <div class="k-multrow"><span class="t k-mult">CASH x1</span><span class="t k-streak"></span></div>
      <div class="k-multbar"><div class="k-multfill"></div></div><span class="t k-multnext">x1.25 in 2:30</span>
      <div class="k-pizzas"><i>${ICON.pizza}</i><span class="t k-pizzan">x0</span></div>
      <div class="k-money"><i>${ICON.dollar}</i><span class="t k-moneyn">75</span></div>
      <div class="k-econ"><span class="t k-wins"></span><span class="t k-extras"></span></div>
    </div>
    <div class="k-bar"><button class="k-gslot hit" type="button"><span class="t k-slotn">1</span><div class="k-sloticon">${ICON.gun}</div></button>${[2, 3, 4, 5].map((n) => `<button class="k-slot hit" type="button" data-i="${n - 2}"><span class="t k-slotn">${n}</span><div class="k-sloticon"></div></button>`).join('')}</div>
    <button class="k-fire hit" type="button"><span class="t">FIRE</span></button>
    <div class="k-alert"><span class="t k-a1"></span><span class="t k-a2"></span></div>
    <div class="k-notify"><i>${ICON.bell}</i><span class="t k-notifyt"></span></div>
    <div class="k-scare">${ICON.scare}</div>
    <button class="k-drop hit"><span class="k-key">Q</span><span class="t">Drop</span></button>
    <button class="k-lobby hit"><span class="t">LOBBY</span></button>
    <div class="k-cross"></div>
    <div class="k-hit"><i></i><i></i><i></i><i></i><span class="t k-hitt"></span></div>
    <div class="k-flash"></div>
    <div class="k-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="rgba(20,16,40,.75)" stroke="#2a2040" stroke-width="10"/><circle class="k-ringfill" cx="50" cy="50" r="40" fill="none" stroke="#ff9a2a" stroke-width="10" stroke-linecap="round" stroke-dasharray="251" stroke-dashoffset="251" transform="rotate(-90 50 50)"/></svg><i>${ICON.oven}</i></div>
    <div class="k-hint"><span class="t">${COARSE_POINTER ? 'Hold &amp; drag to use it' : 'Hold Left Click to use it · Right drag to look · Wheel to zoom'}</span></div>
    <button class="k-exit hit"><span class="t">Exit</span></button>
    <div class="k-banner"><span class="t k-b1"></span><span class="t k-b2"></span></div>`
  hud.el.appendChild(root)
  const $ = (s) => root.querySelector(s)
  const el = {
    time: $('.k-time'),
    clock: $('.k-clock'),
    day: $('.k-day'),
    sun: $('.k-sun'),
    goalTitle: $('.k-goaltitle'),
    goalFill: $('.k-goalfill'),
    goalText: $('.k-goaltext'),
    goalBar: $('.k-goalbar'),
    taskIcon: $('.k-taskicon'),
    taskText: $('.k-tasktext'),
    steps: [...root.querySelectorAll('.k-step')],
    stepFill: $('.k-stepfill'),
    stepN: $('.k-stepn'),
    dough: $('.k-doughn'),
    bag: $('.k-bag'),
    bagN: $('.k-bagn'),
    mult: $('.k-mult'),
    streak: $('.k-streak'),
    multFill: $('.k-multfill'),
    multNext: $('.k-multnext'),
    pizzaN: $('.k-pizzan'),
    money: $('.k-moneyn'),
    moneyBox: $('.k-money'),
    wins: $('.k-wins'),
    extras: $('.k-extras'),
    recipe: $('.k-recipe'),
    rating: $('.k-rating'),
    next: $('.k-next'),
    nextText: $('.k-nexttext'),
    nextFill: $('.k-nextfill'),
    gslot: $('.k-gslot'),
    fire: $('.k-fire'),
    alert: $('.k-alert'),
    a1: $('.k-a1'),
    a2: $('.k-a2'),
    notify: $('.k-notify'),
    notifyT: $('.k-notifyt'),
    scare: $('.k-scare'),
    slots: [...root.querySelectorAll('.k-slot')],
    drop: $('.k-drop'),
    lobby: $('.k-lobby'),
    ring: $('.k-ring'),
    ringFill: $('.k-ringfill'),
    banner: $('.k-banner'),
    b1: $('.k-b1'),
    b2: $('.k-b2'),
    exit: $('.k-exit'),
  }
  const last = {}
  const set = (key, v, fn) => {
    if (last[key] === v) return
    last[key] = v
    fn(v)
  }
  let bannerTimer = 0
  let glitching = false
  let clockNow = null
  let notifyTimer = 0
  let scareTimer = 0
  let prepK = 0

  return {
    show(on) {
      document.body.classList.toggle('in-kitchen', on)
    },
    setClock(min, day) {
      clockNow = [min, day]
      if (glitching) return
      const night = min >= KITCHEN.night.start
      set('time', min, (v) => (el.time.textContent = fmtTime(v)))
      set('day', `${day}|${night}`, () => (el.day.textContent = `${night ? 'NIGHT' : 'DAY'} ${day}`))
      set('night', night, (n) => {
        el.sun.innerHTML = n ? ICON.moonRed : ICON.sun
        el.clock.classList.toggle('night', n)
      })
    },
    // Night glitches: shows fake text on the clock for a moment; null puts the real time back.
    glitchClock(time, dayText) {
      glitching = !!time
      el.clock.classList.toggle('glitch', glitching)
      if (glitching) {
        el.time.textContent = time
        el.day.textContent = dayText
        return
      }
      delete last.time
      delete last.day
      if (clockNow) this.setClock(...clockNow)
    },
    // text: the goal ("Sell 6 pizzas", "Earn $1,800", ...); money: show progress as $ amounts
    setGoal(done, count, reward, claimed, text = `Sell ${count} pizzas`, money = false) {
      set('goal', `${done}/${count}/${reward}/${claimed}/${text}`, () => {
        const f = (n) => (money ? `$${n.toLocaleString()}` : n.toLocaleString())
        el.goalTitle.textContent = `TODAY: ${text}`
        el.goalText.textContent = claimed ? 'DONE! ✔' : `${f(done)}/${f(count)}  (+$${reward.toLocaleString()})`
        el.goalFill.style.width = `${(done / count) * 100}%`
        el.goalBar.classList.toggle('done', claimed)
      })
    },
    setTask(i, text, icon, progress) {
      set('task', `${i}|${text}|${icon}`, () => {
        el.taskText.textContent = text
        el.taskIcon.innerHTML = ICON[icon] ?? ICON.dough
        el.stepN.textContent = `${i + 1}/6`
        el.steps.forEach((s, k) => s.classList.toggle('on', k <= i))
        el.taskIcon.classList.remove('bump')
        void el.taskIcon.offsetWidth
        el.taskIcon.classList.add('bump')
      })
      const k = progress == null ? 0 : progress
      const w = Math.round(((i + Math.min(1, k)) / 5) * 1000) / 10
      set('stepw', w, (v) => (el.stepFill.style.width = `${Math.min(100, v)}%`))
    },
    setPrepProgress(k) {
      prepK = k
    },
    setDough(n) {
      set('dough', n, (v) => (el.dough.textContent = `${v.toLocaleString()} dough left`))
    },
    // Spare dough from the Scoop / Magnet / Vacuum (gold = how many of them are golden).
    setBag(n, gold) {
      set('bag', `${n}|${gold}`, () => {
        el.bagN.textContent = `x${n} dough`
        el.bag.classList.toggle('on', n > 0)
        el.bag.classList.toggle('gold', gold > 0)
      })
    },
    onBag(fn) {
      el.bag.addEventListener('click', fn)
    },
    setCash(n, bump) {
      set('cash', n, (v) => (el.money.textContent = v.toLocaleString()))
      if (bump) {
        el.moneyBox.classList.remove('bump')
        void el.moneyBox.offsetWidth
        el.moneyBox.classList.add('bump')
      }
    },
    setMult(mult, frac, secsLeft, next) {
      set('mult', mult, (v) => (el.mult.textContent = `CASH x${v}`))
      set('multf', Math.round(frac * 200), (v) => (el.multFill.style.width = `${v / 2}%`))
      set('multn', `${next}|${Math.ceil(secsLeft)}`, () => (el.multNext.textContent = secsLeft > 0 ? `x${next} in ${fmtSecs(Math.ceil(secsLeft))}` : 'MAX!'))
    },
    // The line under the cash: Wins, the 2x boost countdown, the team bonus and the rebirth bonus.
    setExtras({ wins, boost, team, bonus, rebirth, friend = false, goal = null }) {
      set('wins', wins, (v) => (el.wins.textContent = `${v.toLocaleString()} Wins`))
      const parts = []
      if (boost > 0) parts.push(`2x BOOST ${fmtSecs(Math.ceil(boost))}`)
      if (team > 0) parts.push(`TEAM +${Math.round(team * bonus * 100)}%`)
      if (friend) parts.push(`FRIEND +${Math.round(KITCHEN_FRIEND * 100)}%`)
      if (goal) parts.push(goal.done >= goal.count ? 'TEAM GOAL ✔' : `TEAM GOAL ${goal.done}/${goal.count}`)
      if (rebirth) parts.push(`REBIRTH x${rebirth.toFixed(2)}`)
      set('extras', parts.join('  ·  '), (v) => (el.extras.textContent = v))
    },
    setStreak(x) {
      set('streak', x, (v) => {
        el.streak.textContent = v ? `STREAK x${v.toFixed(1)}` : ''
      })
    },
    // The hotbar's item slots (keys 2-5): kinds = icon per slot (null = empty), its length = slots
    // you own; sel = the one in your hands (-1 = the shotgun is out); pizzas = finished ones carried.
    setSlots(kinds, sel, pizzas) {
      set('slots', `${kinds.join(',')}|${sel}|${pizzas}`, () => {
        el.slots.forEach((b, i) => {
          const k = kinds[i]
          b.style.display = i < kinds.length ? '' : 'none'
          b.querySelector('.k-sloticon').innerHTML = k ? ICON[k] : ''
          b.classList.toggle('has', !!k)
          b.classList.toggle('sel', i === sel)
        })
        document.body.classList.toggle('hb-many', kinds.length >= 3)
        el.drop.classList.toggle('on', sel >= 0 && !!kinds[sel])
        el.pizzaN.textContent = `x${pizzas}`
      })
    },
    // a pizza just went into slot i
    slotPop(i) {
      const b = el.slots[i]
      if (!b) return
      b.classList.remove('pop')
      void b.offsetWidth
      b.classList.add('pop')
    },
    // sub: a second line (stars, order / customer bonuses)
    popMoney(amount, vip, sub = '') {
      const p = document.createElement('div')
      p.className = `k-pop t${vip ? ' vip' : ''}`
      p.textContent = `+$${amount.toLocaleString()}`
      if (sub) {
        const s = document.createElement('div')
        s.className = 'k-popsub'
        s.textContent = sub
        p.appendChild(s)
      }
      root.appendChild(p)
      setTimeout(() => p.remove(), 1900)
    },
    // The recipe picker chip ("🍄 Mushroom ▸"): hidden while you only make cheese pizzas.
    setRecipe(text, show) {
      set('recipe', `${text}|${show}`, () => {
        el.recipe.querySelector('.t').textContent = text
        el.recipe.classList.toggle('on', show)
      })
    },
    onRecipe(fn) {
      el.recipe.addEventListener('click', fn)
    },
    // Pizzeria rating next to the day, and the "next unlock" bar under the goal.
    setRating(r) {
      set('rating', Math.round(r * 10), () => (el.rating.textContent = `${r.toFixed(1)}★`))
    },
    setNext(text, frac) {
      set('next', `${text}|${Math.round(frac * 100)}`, () => {
        el.next.classList.toggle('on', !!text)
        el.nextText.textContent = text
        el.nextFill.style.width = `${Math.round(Math.min(1, frac) * 100)}%`
      })
    },
    // kind: '' (yellow), 'green' (big, e.g. ANOMALY CAUGHT!) or 'red'
    banner(title, sub = '', kind = '') {
      el.b1.textContent = title
      el.b2.textContent = sub
      el.banner.classList.toggle('green', kind === 'green')
      el.banner.classList.toggle('red', kind === 'red')
      el.banner.classList.remove('on')
      void el.banner.offsetWidth
      el.banner.classList.add('on')
      clearTimeout(bannerTimer)
      bannerTimer = setTimeout(() => el.banner.classList.remove('on'), 2400)
    },
    // Sticky red header ("THAT'S AN ANOMALY!") until cleared with alert(null).
    alert(title, sub = '') {
      set('alert', title ? `${title}|${sub}` : '', () => {
        if (!title) return el.alert.classList.remove('on')
        if (el.a1.textContent !== title || !el.alert.classList.contains('on')) {
          el.alert.classList.remove('on')
          void el.alert.offsetWidth
        }
        el.a1.textContent = title
        el.a2.textContent = sub
        el.alert.classList.add('on')
      })
    },
    // Left-side card ("New customer arrived!").
    notify(text) {
      el.notifyT.textContent = text
      el.notify.classList.remove('on')
      void el.notify.offsetWidth
      el.notify.classList.add('on')
      clearTimeout(notifyTimer)
      notifyTimer = setTimeout(() => el.notify.classList.remove('on'), 2800)
    },
    // Shotgun feedback: hit marker around the crosshair ('hit' | 'kill' | 'head'), a screen flash
    // ('kill' | 'head' | 'red' | 'gold') and a crosshair kick on every shot.
    hitMarker(kind) {
      const h = root.querySelector('.k-hit')
      h.className = `k-hit ${kind}`
      void h.offsetWidth
      h.classList.add('on')
      root.querySelector('.k-hitt').textContent = kind === 'head' ? 'HEADSHOT' : ''
    },
    flash(kind) {
      const f = root.querySelector('.k-flash')
      f.className = `k-flash ${kind}`
      void f.offsetWidth
      f.classList.add('on')
    },
    crossKick() {
      const c = root.querySelector('.k-cross')
      c.classList.remove('kick')
      void c.offsetWidth
      c.classList.add('kick')
    },
    scare() {
      el.scare.classList.remove('on')
      void el.scare.offsetWidth
      el.scare.classList.add('on')
      clearTimeout(scareTimer)
      scareTimer = setTimeout(() => el.scare.classList.remove('on'), 1300)
    },
    // unlocked: the shotgun slot shows; out: it is in your hands; pulse: the tutorial wants you to take it out
    setGun(unlocked, out, pulse = false) {
      set('gun', `${unlocked}|${out}|${pulse}`, () => {
        el.gslot.classList.toggle('show', unlocked)
        el.gslot.classList.toggle('on', out)
        el.gslot.classList.toggle('pulse', pulse && !out)
        document.body.classList.toggle('gun-out', out)
      })
    },
    onGunSlot(fn) {
      el.gslot.addEventListener('click', fn)
    },
    onItemSlot(fn) {
      el.slots.forEach((b) => b.addEventListener('click', () => fn(+b.dataset.i)))
    },
    onFire(fn) {
      el.fire.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        fn()
      })
    },
    // mode: '' (baking), 'perfect' (pull now: green) or 'burning' (red)
    setOvenRing(x, y, k, mode = '') {
      if (k == null) {
        set('ring', false, () => el.ring.classList.remove('on'))
        return
      }
      set('ring', true, () => el.ring.classList.add('on'))
      set('ringMode', mode, (v) => {
        el.ring.classList.toggle('perfect', v === 'perfect')
        el.ring.classList.toggle('burning', v === 'burning')
      })
      el.ring.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`
      el.ringFill.style.strokeDashoffset = String(251 * (1 - Math.min(1, k)))
    },
    setPrepMode(on) {
      document.body.classList.toggle('prep-mode', on)
      void prepK
    },
    onExitPrep(fn) {
      el.exit.addEventListener('click', fn)
    },
    onDrop(fn) {
      el.drop.addEventListener('click', fn)
    },
    onLobby(fn) {
      el.lobby.addEventListener('click', fn)
    },
  }
}
