import './hud.css'
import { sfx } from '../audio.js'

// The lobby HUD (DOM over the canvas), built from the reference screenshots. Every currency price
// in a panel is in Wins: gems are shown but nothing is ever sold for them (see CLAUDE.md).

const SVG = {
  gem: `<svg viewBox="0 0 100 100"><defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6c9ff"/><stop offset=".5" stop-color="#b45cf5"/><stop offset="1" stop-color="#6a22c9"/></linearGradient></defs><path d="M50 4 86 30 74 90H26L14 30Z" fill="url(#gg)" stroke="#2c0f66" stroke-width="5" stroke-linejoin="round"/><path d="M50 4 38 30h24ZM14 30h72M38 30 26 90M62 30l12 60M38 30l12 60 12-60" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/><path d="M26 22 44 10 38 30Z" fill="#fff" opacity=".7"/></svg>`,
  cap: `<svg viewBox="0 0 100 80"><path d="M12 56C10 26 30 10 52 10s36 16 36 40Z" fill="#e0262b" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M52 10c-8 14-8 30-4 40" fill="none" stroke="#5a0a10" stroke-width="3" opacity=".5"/><path d="M48 52c18-2 40-2 48 10-18 8-44 6-60-2Z" fill="#c31820" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><circle cx="52" cy="12" r="6" fill="#ffd24a" stroke="#5a0a10" stroke-width="3"/><path d="M26 28c6-8 16-12 26-12" stroke="#fff" stroke-opacity=".5" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  basket: `<svg viewBox="0 0 100 100"><path d="M26 42 40 12M74 42 60 12" stroke="#8f1a22" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M8 40h84l-10 48H18Z" fill="#e0262b" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M32 46l4 36M50 46v36M68 46l-4 36M16 62h68" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/><rect x="6" y="34" width="88" height="12" rx="6" fill="#ff5d63" stroke="#5a0a10" stroke-width="5"/></svg>`,
  fire: `<svg viewBox="0 0 100 100"><path d="M52 4C58 24 82 34 82 62c0 20-14 34-32 34S18 82 18 62c0-14 8-22 14-30 2 10 8 14 12 14C42 30 44 16 52 4Z" fill="#ff7a1a" stroke="#7a2a00" stroke-width="5" stroke-linejoin="round"/><path d="M50 40c4 14 18 20 18 36 0 10-8 16-18 16s-18-6-18-16c0-8 4-12 8-18 2 6 6 8 8 8 0-8 0-16 2-26Z" fill="#ffd23a"/><path d="M50 62c3 8 10 10 10 18 0 6-4 9-10 9s-10-3-10-9c0-5 3-7 5-11 2 3 3 4 5 4Z" fill="#fff6c0"/></svg>`,
  pizza: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#e9a43c" stroke="#6a2f05" stroke-width="6"/><circle cx="50" cy="50" r="35" fill="#ffd36a"/><g fill="#d63a1f" stroke="#7a1a08" stroke-width="2.5"><circle cx="36" cy="36" r="8"/><circle cx="64" cy="40" r="8"/><circle cx="50" cy="66" r="8"/><circle cx="30" cy="62" r="6"/><circle cx="70" cy="64" r="6"/></g><path d="M44 22l4 6M58 28l-6 4M26 50l7-1" stroke="#2f9a3a" stroke-width="4" stroke-linecap="round"/></svg>`,
  gun: `<svg viewBox="0 0 180 120"><g transform="rotate(-24 90 60)"><rect x="14" y="44" width="124" height="26" rx="13" fill="#5f7d36" stroke="#233012" stroke-width="5"/><rect x="118" y="38" width="42" height="38" rx="12" fill="#3f4a55" stroke="#1b2229" stroke-width="5"/><rect x="26" y="50" width="70" height="7" rx="3" fill="#a5c96a"/><rect x="48" y="70" width="14" height="30" rx="5" fill="#4a3b2a" stroke="#1d160e" stroke-width="4"/><rect x="82" y="30" width="26" height="14" rx="4" fill="#2c343c" stroke="#12171c" stroke-width="4"/><circle cx="14" cy="57" r="12" fill="#2c343c" stroke="#12171c" stroke-width="4"/></g></svg>`,
  coin: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#ffcf33" stroke="#7a4a00" stroke-width="7"/><circle cx="50" cy="50" r="30" fill="none" stroke="#e29a0a" stroke-width="6"/><path d="M33 36l9 28 8-20 8 20 9-28" fill="none" stroke="#7a4a00" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
}

const SHOP_ITEMS = [
  { id: 'hat-chef', em: '👨‍🍳', name: 'Golden Chef Hat', price: 1800 },
  { id: 'trail-sparks', em: '✨', name: 'Spark Trail', price: 2400 },
  { id: 'oven-pro', em: '🔥', name: 'Pro Oven', price: 3600 },
  { id: 'scooter', em: '🛵', name: 'Delivery Scooter', price: 5200 },
  { id: 'pizza-cutter', em: '🍕', name: 'Mega Cutter', price: 2900 },
  { id: 'limited', em: '🚀', name: 'Rocket Launcher', price: 9500 },
]
const CLASSES = [
  { id: 'Deliverer', em: '🛵', cost: 0 },
  { id: 'Chef', em: '👨‍🍳', cost: 1500 },
  { id: 'Pizza Guy', em: '🍕', cost: 3000 },
  { id: 'The Boss', em: '👑', cost: 12000 },
]

const load = (k, d) => {
  try {
    const v = localStorage.getItem(`cookpizzas.${k}`)
    return v == null ? d : JSON.parse(v)
  } catch {
    return d
  }
}
const save = (k, v) => {
  try {
    localStorage.setItem(`cookpizzas.${k}`, JSON.stringify(v))
  } catch {}
}

export function createHud({ onPlay, onRole } = {}) {
  const state = { wins: load('wins', 4000), owned: load('owned', []), role: load('role', 'Deliverer'), classes: load('classes', ['Deliverer']), streak: load('streak', { day: 1, claimed: '' }) }
  const root = document.createElement('div')
  root.id = 'hud'
  root.innerHTML = `
    <div class="pill gems"><span class="t" id="hud-gems">105</span>${SVG.gem}</div>
    <button class="plus hit" aria-label="Get gems" id="hud-plus"></button>
    <div class="pill role">${SVG.cap}<span class="t" id="hud-role">${state.role}</span></div>

    <button class="limited hit" id="hud-limited" aria-label="Limited time offer">
      <div class="rays"></div>
      <div class="gun">${SVG.gun}</div>
      <span class="t x2">2x</span>
      <span class="t lt">LIMITED TIME</span>
      <span class="t price">${SVG.coin}<span>1,250</span></span>
      <span class="t timer" id="hud-timer">22:39:01</span>
    </button>

    <div class="stack">
    <button class="btn shop hit" id="hud-shop"><span class="keyhint">B</span>${SVG.basket}<span class="t">SHOP</span><span class="badge t">!</span></button>
    <button class="btn classes hit" id="hud-classes"><span class="ico">?</span><span class="t">Classes</span></button>
    <button class="btn streak hit" id="hud-streak">${SVG.fire}<span class="t" id="hud-streak-t">Day ${state.streak.day} streak</span></button>
    </div>

    <button class="play hit" id="hud-play">${SVG.pizza}<span class="t">PLAY</span></button>

    <div class="prompt hit" id="hud-prompt"><div class="key t">E</div><div class="col"><span class="nm t"></span><span class="act t"></span></div></div>
    <div class="toast t" id="hud-toast"></div>
    <div class="veil" id="hud-veil"><div class="panel" id="hud-panel"></div></div>`
  document.body.appendChild(root)
  const $ = (id) => root.querySelector(`#${id}`)
  const prompt = $('hud-prompt')
  const toastEl = $('hud-toast')
  const veil = $('hud-veil')
  const panel = $('hud-panel')

  // --- toast --------------------------------------------------------------------------------
  let toastTimer = 0
  function toast(msg, ms = 2200) {
    toastEl.textContent = msg
    toastEl.classList.add('on')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms)
  }

  // --- panels ---------------------------------------------------------------------------------
  let open = null
  const winsHtml = (n) => `<span class="wins">${SVG.coin}${n.toLocaleString()}</span>`
  function show(html, bind) {
    panel.innerHTML = html + `<button class="close hit" id="hud-close">Close</button>`
    veil.classList.add('on')
    open = bind || true
    $('hud-close').onclick = hide
    if (typeof bind === 'function') bind(panel)
    sfx.open()
  }
  function hide() {
    veil.classList.remove('on')
    open = null
  }
  veil.addEventListener('pointerdown', (e) => {
    if (e.target === veil) hide()
  })

  function shopPanel() {
    show(
      `<h2 class="t">SHOP</h2><p class="sub">Your Wins: ${winsHtml(state.wins)}</p><div class="grid">${SHOP_ITEMS.map(
        (it) => `<div class="card"><div class="em">${it.em}</div><div class="t" style="font-size:inherit">${it.name}</div>${winsHtml(it.price)}<button class="go hit" data-id="${it.id}" ${state.owned.includes(it.id) ? 'disabled' : ''}>${state.owned.includes(it.id) ? 'Owned' : state.wins >= it.price ? 'Buy' : 'Need Wins'}</button></div>`,
      ).join('')}</div>`,
      () =>
        panel.querySelectorAll('.go').forEach((b) =>
          b.addEventListener('click', () => {
            const it = SHOP_ITEMS.find((x) => x.id === b.dataset.id)
            if (state.owned.includes(it.id) || state.wins < it.price) return
            state.wins -= it.price
            state.owned.push(it.id)
            save('wins', state.wins)
            save('owned', state.owned)
            sfx.coin()
            toast(`Bought ${it.name}!`)
            shopPanel()
          }),
        ),
    )
  }
  function classesPanel() {
    show(
      `<h2 class="t">CLASSES</h2><p class="sub">Pick your role. Your Wins: ${winsHtml(state.wins)}</p><div class="grid">${CLASSES.map((c) => {
        const have = state.classes.includes(c.id)
        return `<div class="card ${state.role === c.id ? 'sel' : ''}"><div class="em">${c.em}</div><div class="t" style="font-size:inherit">${c.id}</div>${have ? '<span>Unlocked</span>' : winsHtml(c.cost)}<button class="go hit" data-id="${c.id}" ${!have && state.wins < c.cost ? 'disabled' : ''}>${state.role === c.id ? 'Equipped' : have ? 'Equip' : 'Unlock'}</button></div>`
      }).join('')}</div>`,
      () =>
        panel.querySelectorAll('.go').forEach((b) =>
          b.addEventListener('click', () => {
            const c = CLASSES.find((x) => x.id === b.dataset.id)
            if (!state.classes.includes(c.id)) {
              if (state.wins < c.cost) return
              state.wins -= c.cost
              state.classes.push(c.id)
              save('wins', state.wins)
              save('classes', state.classes)
            }
            state.role = c.id
            save('role', c.id)
            $('hud-role').textContent = c.id
            onRole?.(c.id)
            sfx.coin()
            classesPanel()
          }),
        ),
    )
  }
  function streakPanel() {
    const today = new Date().toDateString()
    const can = state.streak.claimed !== today
    show(
      `<h2 class="t">DAILY REWARDS</h2><p class="sub">Come back every day to grow your streak!</p><div class="grid">${Array.from({ length: 7 }, (_, i) => {
        const d = i + 1
        const done = d < state.streak.day || (d === state.streak.day && !can)
        return `<div class="card ${d === state.streak.day ? 'sel' : ''}"><div class="t" style="font-size:inherit">Day ${d}</div><div class="em">${done ? '✅' : d === 7 ? '🎁' : '🪙'}</div>${winsHtml(d * 250)}</div>`
      }).join('')}</div>${can ? '<button class="close hit" id="hud-claim" style="background:linear-gradient(#92f76a,#36b81f);border-color:#1b7a12;box-shadow:0 .25em 0 #124f0c">Claim Day ' + state.streak.day + '</button>' : ''}`,
      () => {
        const claim = $('hud-claim')
        if (claim)
          claim.onclick = () => {
            state.wins += state.streak.day * 250
            state.streak.claimed = today
            save('wins', state.wins)
            save('streak', state.streak)
            sfx.chime()
            toast(`+${(state.streak.day * 250).toLocaleString()} Wins!`)
            streakPanel()
          }
      },
    )
  }
  function statsPanel(npc) {
    const seed = [...npc.name].reduce((a, c) => a + c.charCodeAt(0), 0)
    show(
      `<h2 class="t">${npc.name}</h2><p class="sub">${npc.title}</p><div class="grid">${[
        ['🍕', 'Pizzas sold', (seed * 37) % 9000 + 400],
        ['🛵', 'Deliveries', (seed * 17) % 3000 + 50],
        ['🏆', 'Wins', (seed * 53) % 20000 + 900],
      ].map(([e, l, v]) => `<div class="card"><div class="em">${e}</div>${l}<div class="t" style="font-size:inherit">${v.toLocaleString()}</div></div>`).join('')}</div>`,
    )
  }

  let shopOverride = null // the kitchen swaps in its own shop
  const openShop = () => (shopOverride ?? shopPanel)()
  $('hud-shop').onclick = openShop
  $('hud-classes').onclick = classesPanel
  $('hud-streak').onclick = streakPanel
  $('hud-limited').onclick = shopPanel
  $('hud-plus').onclick = () => {
    sfx.click()
    toast('Gems are earned by playing. Keep cooking!')
  }
  $('hud-play').onclick = () => {
    sfx.start()
    onPlay?.()
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return
    if (e.code === 'KeyB') (open ? hide : openShop)()
    else if (e.code === 'Escape' && open) hide()
  })

  // --- limited-time countdown ---------------------------------------------------------------------
  let secs = 22 * 3600 + 39 * 60 + 1
  const fmt = (s) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
  setInterval(() => {
    secs = secs > 0 ? secs - 1 : 24 * 3600
    $('hud-timer').textContent = fmt(secs)
  }, 1000)

  return {
    el: root,
    toast,
    openClasses: classesPanel,
    openStreak: streakPanel,
    openStats: statsPanel,
    isPanelOpen: () => !!open,
    showPanel: show,
    setShop(fn) {
      shopOverride = fn
    },
    closePanel: hide,
    state,
    // Floating "E / action" prompt at a screen position (px), or hidden when `info` is null.
    setPrompt(x, y, info) {
      if (!info) {
        prompt.classList.remove('on')
        prompt._info = null
        return
      }
      if (prompt._name !== info.name || prompt._act !== info.action) {
        prompt.querySelector('.nm').textContent = info.name
        prompt.querySelector('.act').textContent = info.action
        prompt._name = info.name
        prompt._act = info.action
      }
      prompt._info = info
      prompt.classList.toggle('green', !!info.green)
      prompt.classList.add('on')
      prompt.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    },
    onPromptTap(fn) {
      prompt.addEventListener('click', fn)
    },
  }
}
