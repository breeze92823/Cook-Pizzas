import './hud.css'
import { sfx } from '../audio.js'
import { ACHIEVEMENTS, BOOK, CLASSES, COSMETICS, PROGRESS, QUESTS, SHOP_ITEMS } from '../config.js'
import {
  achievementProgress,
  buyCosm,
  claimBookPage,
  claimQuest,
  claimStreak,
  equipCosm,
  onChange as onProgressChange,
  onNotice,
  ownsCosm,
  P,
  quests,
  questsEnd,
  questsReady,
  rewardText,
  save as saveProgress,
  season,
  spendWins,
  streakStatus,
  tagTitle,
  weekly,
} from '../progress.js'

// The lobby HUD (DOM over the canvas), built from the reference screenshots. Every price is in
// Wins (progress.js); gems are not used anywhere (see CLAUDE.md).

const SVG = {
  gem: `<svg viewBox="0 0 100 100"><defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6c9ff"/><stop offset=".5" stop-color="#b45cf5"/><stop offset="1" stop-color="#6a22c9"/></linearGradient></defs><path d="M50 4 86 30 74 90H26L14 30Z" fill="url(#gg)" stroke="#2c0f66" stroke-width="5" stroke-linejoin="round"/><path d="M50 4 38 30h24ZM14 30h72M38 30 26 90M62 30l12 60M38 30l12 60 12-60" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/><path d="M26 22 44 10 38 30Z" fill="#fff" opacity=".7"/></svg>`,
  cap: `<svg viewBox="0 0 100 80"><path d="M12 56C10 26 30 10 52 10s36 16 36 40Z" fill="#e0262b" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M52 10c-8 14-8 30-4 40" fill="none" stroke="#5a0a10" stroke-width="3" opacity=".5"/><path d="M48 52c18-2 40-2 48 10-18 8-44 6-60-2Z" fill="#c31820" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><circle cx="52" cy="12" r="6" fill="#ffd24a" stroke="#5a0a10" stroke-width="3"/><path d="M26 28c6-8 16-12 26-12" stroke="#fff" stroke-opacity=".5" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  basket: `<svg viewBox="0 0 100 100"><path d="M26 42 40 12M74 42 60 12" stroke="#8f1a22" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M8 40h84l-10 48H18Z" fill="#e0262b" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M32 46l4 36M50 46v36M68 46l-4 36M16 62h68" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/><rect x="6" y="34" width="88" height="12" rx="6" fill="#ff5d63" stroke="#5a0a10" stroke-width="5"/></svg>`,
  fire: `<svg viewBox="0 0 100 100"><path d="M52 4C58 24 82 34 82 62c0 20-14 34-32 34S18 82 18 62c0-14 8-22 14-30 2 10 8 14 12 14C42 30 44 16 52 4Z" fill="#ff7a1a" stroke="#7a2a00" stroke-width="5" stroke-linejoin="round"/><path d="M50 40c4 14 18 20 18 36 0 10-8 16-18 16s-18-6-18-16c0-8 4-12 8-18 2 6 6 8 8 8 0-8 0-16 2-26Z" fill="#ffd23a"/><path d="M50 62c3 8 10 10 10 18 0 6-4 9-10 9s-10-3-10-9c0-5 3-7 5-11 2 3 3 4 5 4Z" fill="#fff6c0"/></svg>`,
  pizza: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#e9a43c" stroke="#6a2f05" stroke-width="6"/><circle cx="50" cy="50" r="35" fill="#ffd36a"/><g fill="#d63a1f" stroke="#7a1a08" stroke-width="2.5"><circle cx="36" cy="36" r="8"/><circle cx="64" cy="40" r="8"/><circle cx="50" cy="66" r="8"/><circle cx="30" cy="62" r="6"/><circle cx="70" cy="64" r="6"/></g><path d="M44 22l4 6M58 28l-6 4M26 50l7-1" stroke="#2f9a3a" stroke-width="4" stroke-linecap="round"/></svg>`,
  gun: `<svg viewBox="0 0 180 120"><g transform="rotate(-24 90 60)"><rect x="14" y="44" width="124" height="26" rx="13" fill="#5f7d36" stroke="#233012" stroke-width="5"/><rect x="118" y="38" width="42" height="38" rx="12" fill="#3f4a55" stroke="#1b2229" stroke-width="5"/><rect x="26" y="50" width="70" height="7" rx="3" fill="#a5c96a"/><rect x="48" y="70" width="14" height="30" rx="5" fill="#4a3b2a" stroke="#1d160e" stroke-width="4"/><rect x="82" y="30" width="26" height="14" rx="4" fill="#2c343c" stroke="#12171c" stroke-width="4"/><circle cx="14" cy="57" r="12" fill="#2c343c" stroke="#12171c" stroke-width="4"/></g></svg>`,
  coin: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#ffcf33" stroke="#7a4a00" stroke-width="7"/><circle cx="50" cy="50" r="30" fill="none" stroke="#e29a0a" stroke-width="6"/><path d="M33 36l9 28 8-20 8 20 9-28" fill="none" stroke="#7a4a00" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
}

const fmtDur = (s) => {
  s = Math.max(0, Math.ceil(s))
  const d = Math.floor(s / 86400)
  const hms = [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
  return d > 0 ? `${d}d ${hms}` : hms
}

// onCosm(): a cosmetic was bought / equipped (main.js re-dresses the hat, the kitchen re-tints).
export function createHud({ onPlay, onRole, onCosm } = {}) {
  const root = document.createElement('div')
  root.id = 'hud'
  root.innerHTML = `
    <div class="pill gems wins-pill"><span class="t" id="hud-wins">0</span>${SVG.coin}</div>
    <div class="pill role">${SVG.cap}<span class="t" id="hud-role"></span></div>

    <button class="limited hit" id="hud-limited" aria-label="Limited time offer">
      <div class="rays"></div>
      <div class="gun offer-em" id="hud-offer-em"></div>
      <span class="t x2" id="hud-offer-tag"></span>
      <span class="t lt">LIMITED TIME</span>
      <span class="t price">${SVG.coin}<span id="hud-offer-price"></span></span>
      <span class="t timer" id="hud-timer"></span>
    </button>

    <div class="stack">
    <button class="btn shop hit" id="hud-shop"><span class="keyhint">B</span>${SVG.basket}<span class="t">SHOP</span><span class="badge t" id="hud-shop-badge">!</span></button>
    <button class="btn classes hit" id="hud-classes"><span class="ico">?</span><span class="t">Classes</span></button>
    <button class="btn streak hit" id="hud-streak">${SVG.fire}<span class="t" id="hud-streak-t">Day 1 streak</span><span class="badge t" id="hud-streak-badge">!</span></button>
    <div class="row2">
      <button class="mini book hit" id="hud-book"><span class="em">📖</span><span class="t">Book</span><span class="badge t" id="hud-book-badge">!</span></button>
      <button class="mini quests hit" id="hud-quests"><span class="em">📜</span><span class="t">Quests</span><span class="badge t" id="hud-quests-badge">!</span></button>
    </div>
    </div>
    <div class="season t" id="hud-season"></div>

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

  const kdesc = (s) => `<div class="kdesc">${s}</div>`
  const buyBtn = (id, have, price) => `<button class="go hit" data-id="${id}" ${have || P.wins < price ? 'disabled' : ''}>${have ? 'Owned' : P.wins >= price ? 'Buy' : 'Need Wins'}</button>`
  function buyItem(it) {
    if (P.owned.includes(it.id) || !spendWins(it.price)) return false
    P.owned.push(it.id)
    saveProgress()
    sfx.coin()
    toast(`Bought ${it.name}! ${it.desc}`)
    refresh()
    return true
  }
  // Cosmetics (hat / kitchen theme / pizza box): buy once with Wins, then equip.
  function cosmeticsHtml() {
    const KIND = { hat: 'HATS (teammates see it)', theme: 'KITCHEN THEMES', box: 'PIZZA BOXES' }
    return Object.entries(COSMETICS)
      .map(([kind, list]) => {
        const cards = list
          .map((it) => {
            const own = ownsCosm(kind, it.id)
            const on = (P.cosm[kind] || '') === it.id
            const label = on ? 'Equipped' : own ? 'Equip' : P.wins >= it.price ? 'Buy' : 'Need Wins'
            return `<div class="card ${on ? 'sel' : ''}"><div class="em">${it.em}</div><div class="t" style="font-size:inherit">${it.name}</div>${own ? '<span>Owned</span>' : winsHtml(it.price)}<button class="go hit" data-cosm="${kind}:${it.id}" ${on || (!own && P.wins < it.price) ? 'disabled' : ''}>${label}</button></div>`
          })
          .join('')
        return `<h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">${KIND[kind]}</h3><div class="grid">${cards}</div>`
      })
      .join('')
  }

  // BOOK: achievements + the collection pages.
  function bookPanel(tab = 'achievements') {
    const tabs = `<div class="tabs"><button class="hit ${tab === 'achievements' ? 'on' : ''}" data-tab="achievements">Achievements</button><button class="hit ${tab === 'collection' ? 'on' : ''}" data-tab="collection">Collection</button></div>`
    let body = ''
    if (tab === 'achievements') {
      const done = P.achievements.length
      body = `<p class="sub">${done}/${ACHIEVEMENTS.length} unlocked</p><div class="grid">${ACHIEVEMENTS.map((a) => {
        const have = P.achievements.includes(a.id)
        const n = achievementProgress(a)
        return `<div class="card ${have ? 'done' : 'locked'}"><div class="em">${have ? '🏆' : '🔒'}</div><div class="t" style="font-size:inherit">${a.name}</div>${kdesc(a.desc)}<div class="bar"><div style="width:${Math.round((n / a.goal) * 100)}%"></div></div>${kdesc(`${n.toLocaleString()}/${a.goal.toLocaleString()} · ${a.wins.toLocaleString()} Wins`)}</div>`
      }).join('')}</div>`
    } else {
      body = BOOK.map((pg) => {
        const have = P.book[pg.id] || []
        const full = have.length >= pg.entries.length
        const claimed = P.bookClaimed.includes(pg.id)
        const claim = full && !claimed ? `<button class="close hit claim" data-page="${pg.id}">Claim ${pg.wins.toLocaleString()} Wins</button>` : `<p class="kdesc">${claimed ? 'Page complete ✔' : `Complete the page: ${pg.wins.toLocaleString()} Wins`}</p>`
        return `<h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">${pg.name.toUpperCase()} ${have.length}/${pg.entries.length}</h3><div class="grid">${pg.entries.map(([id, em, name]) => `<div class="card ${have.includes(id) ? 'done' : 'locked'}"><div class="em">${have.includes(id) ? em : '❔'}</div><div class="t" style="font-size:inherit">${have.includes(id) ? name : '???'}</div></div>`).join('')}</div>${claim}`
      }).join('')
    }
    show(`<h2 class="t">BOOK</h2>${tabs}${body}`, () => {
      panel.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => bookPanel(b.dataset.tab)))
      panel.querySelectorAll('[data-page]').forEach((b) =>
        b.addEventListener('click', () => {
          const w = claimBookPage(b.dataset.page)
          if (!w) return
          sfx.chime()
          toast(`Page complete: +${w.toLocaleString()} Wins!`)
          refresh()
          bookPanel('collection')
        }),
      )
    })
  }

  // QUESTS: this week's six, each claimable when done; all six = a bonus.
  function questsPanel() {
    const qs = quests()
    const doneAll = qs.filter((q) => q.claimed).length
    show(
      `<h2 class="t">WEEKLY QUESTS</h2><p class="sub">New quests in ${fmtDur((questsEnd() - Date.now()) / 1000)}  ·  ${doneAll}/${qs.length} claimed  ·  all six: +${rewardText(QUESTS.bonus)}</p><div class="grid">${qs
        .map((q) => {
          const ready = !q.claimed && q.done >= q.n
          return `<div class="card ${q.claimed ? 'done' : ''}"><div class="em">${q.claimed ? '✅' : ready ? '🎁' : '📜'}</div><div class="t" style="font-size:inherit">${q.text}</div><div class="bar"><div style="width:${Math.round((q.done / q.n) * 100)}%"></div></div>${kdesc(`${q.done}/${q.n} · ${rewardText(q.reward)}`)}<button class="go hit" data-quest="${q.id}" ${ready ? '' : 'disabled'}>${q.claimed ? 'Claimed' : ready ? 'Claim' : 'In progress'}</button></div>`
        })
        .join('')}</div>`,
      () =>
        panel.querySelectorAll('[data-quest]').forEach((b) =>
          b.addEventListener('click', () => {
            const t = claimQuest(b.dataset.quest)
            if (!t) return
            sfx.chime()
            toast(`Quest done: +${t}!`, 3200)
            refresh()
            questsPanel()
          }),
        ),
    )
  }

  function shopPanel() {
    const wk = weekly()
    const offer = wk.item
    show(
      `<h2 class="t">SHOP</h2><p class="sub">Your Wins: ${winsHtml(P.wins)}</p><p class="kdesc">Earn Wins by cooking, surviving nights, daily goals, the streak and the Lucky Chest</p>
      <h3 class="t" style="font-size:inherit;margin:0.3em 0">LIMITED TIME · ${fmtDur((wk.endsAt - Date.now()) / 1000)} left</h3>
      <div class="grid"><div class="card sel"><div class="em">${offer.em}</div><div class="t" style="font-size:inherit">${offer.name}</div>${kdesc(offer.desc)}${winsHtml(offer.price)}${buyBtn(offer.id, P.owned.includes(offer.id), offer.price)}</div></div>
      <h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">PERKS</h3>
      <div class="grid">${SHOP_ITEMS.map((it) => `<div class="card"><div class="em">${it.em}</div><div class="t" style="font-size:inherit">${it.name}</div>${kdesc(it.desc)}${winsHtml(it.price)}${buyBtn(it.id, P.owned.includes(it.id), it.price)}</div>`).join('')}</div>
      ${cosmeticsHtml()}`,
      () => {
        panel.querySelectorAll('.go[data-id]').forEach((b) =>
          b.addEventListener('click', () => {
            const it = SHOP_ITEMS.find((x) => x.id === b.dataset.id) ?? (offer.id === b.dataset.id ? offer : null)
            if (it && buyItem(it)) shopPanel()
          }),
        )
        panel.querySelectorAll('.go[data-cosm]').forEach((b) =>
          b.addEventListener('click', () => {
            const [kind, id] = b.dataset.cosm.split(':')
            const ok = ownsCosm(kind, id) ? equipCosm(kind, id) : buyCosm(kind, id)
            if (!ok) return sfx.click()
            sfx.coin()
            refresh()
            onCosm?.()
            shopPanel()
          }),
        )
      },
    )
  }
  function classesPanel() {
    const titleCards = PROGRESS.nightTitles.map((t) => {
      const have = P.titles.includes(t.title)
      const on = P.title === t.title
      return `<div class="card ${on ? 'sel' : ''}"><div class="em">${have ? '🌙' : '🔒'}</div><div class="t" style="font-size:inherit">${t.title}</div>${kdesc(have ? 'Night title' : `Survive night ${t.night}`)}<button class="go hit" data-title="${t.title}" ${have ? '' : 'disabled'}>${on ? 'Shown' : have ? 'Show' : 'Locked'}</button></div>`
    })
    show(
      `<h2 class="t">CLASSES</h2><p class="sub">Pick your role: each one has a perk. Your Wins: ${winsHtml(P.wins)}</p><div class="grid">${CLASSES.map((c) => {
        const have = P.classes.includes(c.id)
        return `<div class="card ${P.role === c.id ? 'sel' : ''}"><div class="em">${c.em}</div><div class="t" style="font-size:inherit">${c.id}</div>${kdesc(c.perk)}${have ? '<span>Unlocked</span>' : winsHtml(c.cost)}<button class="go hit" data-id="${c.id}" ${!have && P.wins < c.cost ? 'disabled' : ''}>${P.role === c.id ? 'Equipped' : have ? 'Equip' : 'Unlock'}</button></div>`
      }).join('')}</div>
      <h3 class="t" style="font-size:inherit;margin:0.6em 0 0.3em">NIGHT TITLES</h3>
      <div class="grid">${titleCards.join('')}<div class="card ${P.title ? '' : 'sel'}"><div class="em">🧢</div><div class="t" style="font-size:inherit">Class name</div>${kdesc('Show your class instead')}<button class="go hit" data-title="">${P.title ? 'Show' : 'Shown'}</button></div></div>`,
      () => {
        panel.querySelectorAll('.go[data-id]').forEach((b) =>
          b.addEventListener('click', () => {
            const c = CLASSES.find((x) => x.id === b.dataset.id)
            if (!P.classes.includes(c.id)) {
              if (!spendWins(c.cost)) return
              P.classes.push(c.id)
            }
            P.role = c.id
            saveProgress()
            refresh()
            onRole?.()
            sfx.coin()
            toast(`${c.id}: ${c.perk}`)
            classesPanel()
          }),
        )
        panel.querySelectorAll('.go[data-title]').forEach((b) =>
          b.addEventListener('click', () => {
            P.title = b.dataset.title
            saveProgress()
            refresh()
            onRole?.()
            sfx.click()
            classesPanel()
          }),
        )
      },
    )
  }
  function rewardText(r) {
    return [r.wins ? `${r.wins.toLocaleString()} Wins` : '', r.revives ? `${r.revives} revive${r.revives > 1 ? 's' : ''}` : '', r.boost ? `${Math.round(r.boost / 60)} min 2x cash` : ''].filter(Boolean).join(' + ')
  }
  function streakPanel() {
    const s = streakStatus()
    const done = (d) => d < s.day || (d === s.day && !s.can)
    const next = (new Date().setHours(24, 0, 0, 0) - Date.now()) / 1000
    show(
      `<h2 class="t">DAILY REWARDS</h2><p class="sub">${s.lost ? 'You missed a day, so your streak started again. ' : ''}Come back every day: miss one and it starts at Day 1!</p><div class="grid">${PROGRESS.streak
        .map((r, i) => {
          const d = i + 1
          return `<div class="card ${d === s.day ? 'sel' : ''}"><div class="t" style="font-size:inherit">Day ${d}</div><div class="em">${done(d) ? '✅' : d === PROGRESS.streak.length ? '🎁' : r.revives ? '💖' : '🪙'}</div>${kdesc(rewardText(r))}</div>`
        })
        .join('')}</div>${s.can ? `<button class="close hit claim" id="hud-claim">Claim Day ${s.day}</button>` : `<p class="sub">Next reward in ${fmtDur(next)}</p>`}`,
      () => {
        const claim = $('hud-claim')
        if (claim)
          claim.onclick = () => {
            const r = claimStreak()
            if (!r) return
            sfx.chime()
            toast(`Day ${r.day}: +${rewardText(r)}!`, 3000)
            refresh()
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
  $('hud-book').onclick = () => bookPanel()
  $('hud-quests').onclick = questsPanel
  // Achievements / book entries / quests: queued toasts so none hides another.
  const notices = []
  let noticeBusy = false
  function nextNotice() {
    const n = notices.shift()
    if (!n) return (noticeBusy = false)
    noticeBusy = true
    sfx.chime()
    toast(`${n[0]}  ·  ${n[1]}`, 3200)
    setTimeout(nextNotice, 3400)
  }
  onNotice((title, sub) => {
    notices.push([title, sub])
    if (!noticeBusy) nextNotice()
    refresh()
  })
  // Seasonal event ribbon
  const ss = season()
  if (ss) {
    $('hud-season').textContent = `❄ ${ss.name}: limited ${ss.recipe.name} in the kitchen shop!`.replace('❄', ss.id === 'halloween' ? '🎃' : '❄️')
    $('hud-season').style.color = ss.color
    $('hud-season').classList.add('on')
  }
  $('hud-limited').onclick = shopPanel
  $('hud-play').onclick = () => {
    sfx.start()
    onPlay?.()
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return
    if (e.code === 'KeyB') (open ? hide : openShop)()
    else if (e.code === 'Escape' && open) hide()
  })

  // --- live numbers: Wins, role, streak badge, weekly offer + its countdown -------------------------
  const last = {}
  const set = (key, v, fn) => {
    if (last[key] === v) return
    last[key] = v
    fn(v)
  }
  function refresh() {
    set('wins', P.wins, (v) => ($('hud-wins').textContent = v.toLocaleString()))
    set('role', tagTitle(), (v) => ($('hud-role').textContent = v))
    const s = streakStatus()
    set('streak', `${s.day}|${s.can}`, () => {
      $('hud-streak-t').textContent = s.can ? `Claim Day ${s.day}!` : `Day ${s.day} streak`
      $('hud-streak-badge').style.display = s.can ? '' : 'none'
    })
    const wk = weekly()
    const owned = P.owned.includes(wk.item.id)
    set('offer', wk.item.id, () => {
      $('hud-offer-em').textContent = wk.item.em
      $('hud-offer-tag').textContent = wk.item.tag
      $('hud-offer-price').textContent = wk.item.price.toLocaleString()
    })
    set('timer', owned ? 'OWNED' : fmtDur((wk.endsAt - Date.now()) / 1000), (v) => ($('hud-timer').textContent = v))
    const affordable = [...SHOP_ITEMS, wk.item].some((it) => !P.owned.includes(it.id) && P.wins >= it.price)
    set('badge', affordable, (v) => ($('hud-shop-badge').style.display = v ? '' : 'none'))
    const bookReady = BOOK.some((pg) => !P.bookClaimed.includes(pg.id) && (P.book[pg.id]?.length ?? 0) >= pg.entries.length)
    set('bookBadge', bookReady, (v) => ($('hud-book-badge').style.display = v ? '' : 'none'))
    set('questBadge', questsReady() > 0, (v) => ($('hud-quests-badge').style.display = v ? '' : 'none'))
  }
  refresh()
  setInterval(refresh, 1000)
  onProgressChange(refresh)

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
    refresh,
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
