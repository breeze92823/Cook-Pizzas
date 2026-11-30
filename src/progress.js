import { ACHIEVEMENTS, BOOK, CLASS_SPIN, CLASSES, COSMETICS, KITCHEN, PROGRESS, QUESTS, SEASONS, SHOP_ITEMS, WEEKLY_ITEMS } from './config.js'

// The one save behind every screen. `P` is the profile (Wins, streak, chest, classes, perks,
// rebirths, titles, lifetime stats); `S` is the kitchen run (cash, upgrades, day, ...; kitchen/
// index.js keeps using it as its state object). Both live in localStorage and, for a signed-in
// player, on the game server (`saveProgress` / `progress`, backend src/save.ts): the server copy
// wins when it exists, a new account gets this browser's progress. Nothing here is ever bought
// with gems (see ../CLAUDE.md).

const PROFILE_KEY = PROGRESS.saveKey
const KITCHEN_KEY = 'cookpizzas.kitchen'
const OLD = 'cookpizzas.' // the lobby's old per-field keys (wins, owned, role, classes, streak)

const read = (k) => {
  try {
    const v = localStorage.getItem(k)
    return v == null ? undefined : JSON.parse(v)
  } catch {
    return undefined
  }
}
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    // storage blocked: progress lives for this session (and on the server when signed in)
  }
}

export function profileDefaults() {
  return {
    v: 1,
    wins: PROGRESS.startWins,
    winsFrac: 0, // fractions of a Win earned from $ (paid out once they reach 1)
    owned: [], // lobby shop + weekly items
    role: 'Deliverer',
    classes: ['Deliverer'],
    title: '', // equipped night title ('' = show the class)
    titles: [],
    streak: { day: 0, last: '' }, // last claimed day of the cycle (1..7) and its date (YYYY-MM-DD)
    chestAt: 0, // ms timestamp the Lucky Chest is free again
    boostUntil: 0, // ms timestamp the 2x cash boost runs out
    rebirths: 0,
    stats: { sold: 0, earned: 0, bestNight: 0 },
    counts: {}, // lifetime counters (achievements, quests): sold, perfect, golden, critics, vips, ...
    achievements: [], // unlocked ids
    book: {}, // page id -> entry ids seen
    bookClaimed: [], // pages whose reward was paid
    quests: { week: -1, base: {}, claimed: [], bonus: false },
    cosm: { hat: '', theme: '', box: '' }, // equipped cosmetics
    cosmOwned: [], // "<kind>:<id>"
    regulars: {}, // customer name -> times served (3+ = a regular)
    streakBest: 0,
    lastSeen: 0, // ms, for the Manager's away pay
    earnRate: 0, // average $ per minute of kitchen play (the Manager pays a share)
    outfitOn: true, // wear the equipped class's outfit (Classes screen "Wear outfit")
  }
}
export function kitchenDefaults() {
  return {
    cash: KITCHEN.startCash,
    owned: [],
    day: 1,
    minutes: KITCHEN.clock.start,
    dough: KITCHEN.doughStart,
    bag: 0, // spare dough carried by the Scoop / Magnet / Vacuum (bagGold of them golden)
    bagGold: 0,
    sold: 0,
    today: 0,
    todayEarn: 0,
    todayStreak: 0,
    todayCatch: 0,
    goalClaimed: false,
    conveyor: false,
    gun: false,
    anomalyTut: false,
    revives: 0,
    revivePass: false,
    rating: KITCHEN.rating.start, // pizzeria stars 1..5
    recipeSel: '', // recipe picked on the HUD ('' = the best owned, 'plain' = none)
    bossFreed: false, // The Boss walked out of the cold room (rescue.js): his raise applies forever
    tut: '', // first-time tutorial: '' -> 'buy' (after the first sale) -> 'done'
    dayStats: { sold: 0, earned: 0, wins: 0, stars: 0, best: 0, perfect: 0 }, // today, for the summary
  }
}

function loadProfile() {
  const saved = read(PROFILE_KEY)
  const p = { ...profileDefaults(), ...(saved && typeof saved === 'object' ? saved : {}) }
  if (!saved) {
    // first run of this version: bring over the old lobby keys
    const wins = read(`${OLD}wins`)
    if (typeof wins === 'number') p.wins = wins
    const owned = read(`${OLD}owned`)
    if (Array.isArray(owned)) p.owned = owned.filter((id) => SHOP_ITEMS.some((i) => i.id === id))
    const role = read(`${OLD}role`)
    if (typeof role === 'string' && CLASSES.some((c) => c.id === role)) p.role = role
    const classes = read(`${OLD}classes`)
    if (Array.isArray(classes)) p.classes = [...new Set(['Deliverer', ...classes.filter((c) => CLASSES.some((x) => x.id === c))])]
  }
  return fixProfile(p)
}
// Nested objects merged with their defaults (older saves lack the newer keys).
function fixProfile(p) {
  const d = profileDefaults()
  for (const k of ['stats', 'streak', 'quests', 'cosm']) p[k] = { ...d[k], ...(p[k] && typeof p[k] === 'object' ? p[k] : {}) }
  for (const k of ['counts', 'book', 'regulars']) if (!p[k] || typeof p[k] !== 'object' || Array.isArray(p[k])) p[k] = {}
  for (const k of ['achievements', 'bookClaimed', 'cosmOwned', 'owned', 'classes', 'titles']) if (!Array.isArray(p[k])) p[k] = []
  if (!CLASSES.some((c) => c.id === p.role)) p.role = 'Deliverer'
  p.classes = p.classes.filter((id) => CLASSES.some((c) => c.id === id))
  return p
}
function loadKitchen() {
  const saved = read(KITCHEN_KEY)
  const s = { ...kitchenDefaults(), ...(saved && typeof saved === 'object' ? saved : {}) }
  s.dayStats = { ...kitchenDefaults().dayStats, ...(s.dayStats || {}) }
  // an existing player who already sold pizzas skips the tutorial
  if (!s.tut && s.sold > 0 && s.owned.length) s.tut = 'done'
  return s
}

export const P = loadProfile()
export const S = loadKitchen()
// lifetime stats from before this version: the kitchen already counted pizzas sold
if (!P.stats.sold && S.sold) P.stats.sold = S.sold

// --- Saving ------------------------------------------------------------------------------------
let net = null
let serverLoaded = false // the server answered this identity's load: saves may go up
let hydrated = false // this identity's server save was applied (later answers are rejoins)
let serverDirty = false
let saveT = 0
const changeListeners = new Set()

export function save() {
  write(PROFILE_KEY, P)
  write(KITCHEN_KEY, S)
  serverDirty = true
}
function pushServer() {
  if (!net?.online || !serverLoaded || !serverDirty) return
  serverDirty = false
  net.send('saveProgress', { save: { profile: P, kitchen: S } })
}
// Called once per frame (real dt): throttled server saves.
export function tick(dt) {
  saveT += dt
  if (saveT >= PROGRESS.saveEvery) {
    saveT = 0
    pushServer()
  }
}
export function flush() {
  save()
  pushServer()
}
// Fires after a server load replaced the save (the HUD and kitchen re-read it).
export function onChange(fn) {
  changeListeners.add(fn)
}

function replace(target, defaults, src) {
  for (const k of Object.keys(target)) delete target[k]
  Object.assign(target, defaults, src && typeof src === 'object' ? src : {})
}
export function attachNet(n) {
  net = n
  n.on('progress', (msg) => {
    const s = msg?.save
    if (!s || typeof s !== 'object') return
    if (hydrated) {
      // a rejoin (new room, same account): this session's copy is the newer one
      serverLoaded = true
      serverDirty = true
      pushServer()
      return
    }
    hydrated = true
    const prevMachines = S.owned.filter((id) => KITCHEN.machines.some((m) => m.id === id)).sort().join()
    const prevConveyor = S.conveyor
    replace(P, profileDefaults(), s.profile)
    fixProfile(P)
    replace(S, kitchenDefaults(), s.kitchen)
    S.dayStats = { ...kitchenDefaults().dayStats, ...(S.dayStats || {}) }
    serverLoaded = true
    serverDirty = false
    write(PROFILE_KEY, P)
    write(KITCHEN_KEY, S)
    const machines = S.owned.filter((id) => KITCHEN.machines.some((m) => m.id === id)).sort().join()
    // The conveyor line can only be built up in place, never torn down: a save with less of it
    // (another device) reloads the page once so the kitchen is rebuilt from it.
    const shrank = (prevConveyor && !S.conveyor) || prevMachines.split(',').some((id) => id && !machines.includes(id))
    if (shrank) {
      let reloaded = false
      try {
        reloaded = sessionStorage.getItem('cookpizzas.reloaded') === '1'
        sessionStorage.setItem('cookpizzas.reloaded', '1')
      } catch {}
      if (!reloaded) return location.reload()
    }
    for (const fn of changeListeners) fn({ fromServer: true })
  })
  // New account / guest / no database: this browser's progress becomes the account's.
  n.on('noProgress', () => {
    hydrated = true
    serverLoaded = true
    serverDirty = true
    pushServer()
  })
  // The server could not read the save: never overwrite it this session.
  n.on('serverError', () => {
    serverLoaded = false
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
}
// A sign-in / sign-out mid-session: wait for the new identity's save before saving again (an
// account's save replaces this one; a new account takes this one).
export function identityChanged() {
  flush()
  serverLoaded = false
  hydrated = false
}

// --- Wins -------------------------------------------------------------------------------------
export function addWins(n) {
  if (!(n > 0)) return 0
  P.wins += Math.floor(n)
  save()
  return Math.floor(n)
}
export function spendWins(n) {
  if (P.wins < n) return false
  P.wins -= n
  save()
  return true
}
// Kitchen $ earned -> Wins (a share of it). Returns the whole Wins paid out now.
export function winsFromCash(cash) {
  P.winsFrac += cash * PROGRESS.winsPerCash
  const whole = Math.floor(P.winsFrac)
  P.winsFrac -= whole
  P.wins += whole
  return whole
}

// --- Daily streak (calendar days, local time) ---------------------------------------------------
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const yesterday = () => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return dayKey(d)
}
// { day: the cycle day shown (1..7), can: claimable now, lost: a streak was broken }
export function streakStatus() {
  const n = PROGRESS.streak.length
  const st = P.streak
  if (st.last === dayKey()) return { day: st.day, can: false, lost: false }
  if (st.last === yesterday()) return { day: (st.day % n) + 1, can: true, lost: false }
  return { day: 1, can: true, lost: st.day > 1 }
}
// Claims today's reward: returns { day, wins, revives, boost } or null.
export function claimStreak() {
  const s = streakStatus()
  if (!s.can) return null
  const r = PROGRESS.streak[s.day - 1]
  P.streak = { day: s.day, last: dayKey() }
  P.streakBest = Math.max(P.streakBest || 0, s.day)
  P.wins += r.wins
  if (r.revives) S.revives = (S.revives || 0) + r.revives
  if (r.boost) addBoost(r.boost)
  checkAchievements()
  return { day: s.day, ...r }
}

// --- Lucky Chest ---------------------------------------------------------------------------------
export const chestLeft = () => Math.max(0, (P.chestAt - Date.now()) / 1000)
// Opens it when ready: returns the reward ({ wins } | { revives } | { boost }) or null.
export function openChest() {
  if (chestLeft() > 0) return null
  const C = PROGRESS.chest
  let r = Math.random() * C.rolls.reduce((a, x) => a + x.w, 0)
  const roll = C.rolls.find((x) => (r -= x.w) < 0) ?? C.rolls[0]
  P.chestAt = Date.now() + C.cooldown * 1000
  const out = {}
  if (roll.wins) out.wins = Math.round(roll.wins[0] + Math.random() * (roll.wins[1] - roll.wins[0]))
  if (roll.revives) out.revives = roll.revives
  if (roll.boost) out.boost = roll.boost
  if (out.wins) P.wins += out.wins
  if (out.revives) S.revives = (S.revives || 0) + out.revives
  if (out.boost) addBoost(out.boost)
  count('chests')
  save()
  return out
}

// --- 2x cash boost ---------------------------------------------------------------------------------
export const boostLeft = () => Math.max(0, (P.boostUntil - Date.now()) / 1000)
export function addBoost(secs) {
  P.boostUntil = Math.max(Date.now(), P.boostUntil) + secs * 1000
}

// --- Weekly limited item ---------------------------------------------------------------------------
const WEEK = 7 * 24 * 3600 * 1000
const EPOCH_MONDAY = Date.UTC(1970, 0, 5) // a Monday
export function weekly(now = Date.now()) {
  const week = Math.floor((now - EPOCH_MONDAY) / WEEK)
  return { item: WEEKLY_ITEMS[((week % WEEKLY_ITEMS.length) + WEEKLY_ITEMS.length) % WEEKLY_ITEMS.length], endsAt: EPOCH_MONDAY + (week + 1) * WEEK }
}

// --- Perks: the equipped class + every owned shop / weekly item --------------------------------------
export function perks() {
  const out = { speed: 1, work: 1, oven: 1, cash: 1, flat: 0, rate: 0, golden: 1, vip: 0, bellCd: 0, freeRevives: 0, trail: false, start: 0 }
  const cls = CLASSES.find((c) => c.id === P.role)
  const items = [cls, ...SHOP_ITEMS.filter((i) => P.owned.includes(i.id)), ...WEEKLY_ITEMS.filter((i) => P.owned.includes(i.id))]
  for (const it of items) {
    if (!it) continue
    if (it.speed) out.speed *= it.speed
    if (it.work) out.work *= it.work
    if (it.oven) out.oven *= it.oven
    if (it.cash) out.cash *= it.cash
    if (it.flat) out.flat += it.flat
    if (it.rate) out.rate += it.rate
    if (it.golden) out.golden *= it.golden
    if (it.vip) out.vip += it.vip
    if (it.bellCd) out.bellCd += it.bellCd
    if (it.freeRevives) out.freeRevives += it.freeRevives
    if (it.trail) out.trail = true
    if (it.start) out.start += it.start
  }
  return out
}

// --- Classes (ui/classScreen.js): spin with Wins, every rolled class owned forever, one equipped ---
export const classOf = (id) => CLASSES.find((c) => c.id === id) ?? CLASSES[0]
export const ownsClass = (id) => id === 'Deliverer' || P.classes.includes(id)
export const spinnable = () => CLASSES.filter((c) => c.chance)
// "Better" = more money (the % every class shows).
export const classBetter = (a, b) => (classOf(a).cash || 1) > (classOf(b).cash || 1)
// The best of a list of rolls (ties: the rarer one, i.e. later in CLASSES).
export const bestRoll = (rolls) => rolls.reduce((best, id) => (classOf(id).cash >= classOf(best).cash ? id : best), rolls[0])
// Offline roll (no server): the same odds the lobby server uses.
export function rollClassLocal() {
  let r = Math.random() * 100
  for (const c of spinnable()) if ((r -= c.chance) < 0) return c.id
  return CLASSES[0].id
}
// Pays for a spin (Wins): false when short.
export const paySpin = (count) => spendWins(count === 3 ? CLASS_SPIN.triplePrice : CLASS_SPIN.price)
// Adds the rolled classes: returns { fresh: [new ids], dupes, refund (Wins paid back for dupes) }.
export function grantRolls(rolls) {
  const fresh = []
  let dupes = 0
  for (const id of rolls) {
    if (!CLASSES.some((c) => c.id === id && c.chance)) continue
    if (ownsClass(id) || fresh.includes(id)) dupes++
    else fresh.push(id)
  }
  for (const id of fresh) P.classes.push(id)
  if (!P.classes.includes('Deliverer')) P.classes.unshift('Deliverer')
  const refund = dupes * CLASS_SPIN.dupeWins
  P.wins += refund
  count('spins', rolls.length)
  save()
  return { fresh, dupes, refund }
}
export function buyClass(id) {
  const c = CLASSES.find((x) => x.id === id)
  if (!c || !c.price || ownsClass(id) || !spendWins(c.price)) return false
  P.classes.push(id)
  save()
  return true
}
export function equipClass(id) {
  if (!ownsClass(id)) return false
  P.role = id
  save()
  return true
}
export function setOutfitOn(on) {
  P.outfitOn = !!on
  save()
}
// The outfit everyone sees: the equipped class id, or '' with "Wear outfit" off.
export const wornOutfit = () => (P.outfitOn !== false ? classOf(P.role).id : '')

// --- Rebirth -------------------------------------------------------------------------------------------
export const rebirthPrice = () => PROGRESS.rebirth.base + PROGRESS.rebirth.step * P.rebirths
export const rebirthMult = () => 1 + P.rebirths * PROGRESS.rebirth.cashBonus

// The name tag's title: night title (if equipped) or class, with a star per rebirth.
export function tagTitle() {
  const base = (P.title || P.role).toUpperCase()
  return P.rebirths > 0 ? `★${P.rebirths} ${base}` : base
}

// --- Notices: achievements, book pages, quests (the HUD shows them as toasts / banners) -----------
const noticeListeners = new Set()
export function onNotice(fn) {
  noticeListeners.add(fn)
}
function notice(title, sub) {
  for (const fn of noticeListeners) fn(title, sub)
}
// Pays a reward object ({ wins, revives, boost }); returns its text.
export function grant(r) {
  if (!r) return ''
  if (r.wins) P.wins += r.wins
  if (r.revives) S.revives = (S.revives || 0) + r.revives
  if (r.boost) addBoost(r.boost)
  save()
  return rewardText(r)
}
export function rewardText(r) {
  return [r.wins ? `${r.wins.toLocaleString()} Wins` : '', r.revives ? `${r.revives} revive${r.revives > 1 ? 's' : ''}` : '', r.boost ? `${Math.round(r.boost / 60)} min 2x cash` : ''].filter(Boolean).join(' + ')
}

// --- Lifetime counters + achievements ----------------------------------------------------------------
const counterOf = (key) => (key === 'rebirths' ? P.rebirths : key === 'streakBest' ? P.streakBest || 0 : P.counts[key] || 0)
export function count(key, n = 1) {
  P.counts[key] = (P.counts[key] || 0) + n
  checkAchievements()
}
export function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (P.achievements.includes(a.id) || counterOf(a.key) < a.goal) continue
    P.achievements.push(a.id)
    P.wins += a.wins
    notice(`ACHIEVEMENT: ${a.name}`, `${a.desc}  ·  +${a.wins.toLocaleString()} Wins`)
  }
  save()
}
export const achievementProgress = (a) => Math.min(a.goal, counterOf(a.key))

// --- Collection book ---------------------------------------------------------------------------------
export function bookAdd(page, entry) {
  const pg = BOOK.find((b) => b.id === page)
  if (!pg || !pg.entries.some((e) => e[0] === entry)) return
  const have = (P.book[page] ||= [])
  if (have.includes(entry)) return
  have.push(entry)
  const e = pg.entries.find((x) => x[0] === entry)
  notice(`NEW IN YOUR BOOK: ${e[2]}`, `${pg.name} ${have.length}/${pg.entries.length}${have.length === pg.entries.length ? '  ·  Page complete! Claim it in the BOOK' : ''}`)
  save()
}
export function claimBookPage(page) {
  const pg = BOOK.find((b) => b.id === page)
  if (!pg || P.bookClaimed.includes(page) || (P.book[page]?.length ?? 0) < pg.entries.length) return null
  P.bookClaimed.push(page)
  P.wins += pg.wins
  save()
  return pg.wins
}

// --- Weekly quests -------------------------------------------------------------------------------------
function weekNo(now = Date.now()) {
  return Math.floor((now - EPOCH_MONDAY) / WEEK)
}
// This week's quests (drawn from the pool by the week number): [{ ...quest, done, claimed }].
export function quests() {
  const w = weekNo()
  if (P.quests.week !== w) {
    P.quests = { week: w, base: { ...P.counts }, claimed: [], bonus: false }
    save()
  }
  const pool = QUESTS.pool
  const picks = []
  let seed = w * 7919 + 13
  const order = pool.map((q, i) => [((seed = (seed * 16807) % 2147483647) % 1000) + i * 0.001, q]).sort((a, b) => a[0] - b[0])
  for (const [, q] of order.slice(0, QUESTS.perWeek)) picks.push(q)
  return picks.map((q) => ({ ...q, done: Math.min(q.n, (P.counts[q.key] || 0) - (P.quests.base[q.key] || 0)), claimed: P.quests.claimed.includes(q.id) }))
}
export function claimQuest(id) {
  const q = quests().find((x) => x.id === id)
  if (!q || q.claimed || q.done < q.n) return null
  P.quests.claimed.push(id)
  let text = grant(q.reward)
  if (!P.quests.bonus && P.quests.claimed.length >= QUESTS.perWeek) {
    P.quests.bonus = true
    text += `  ·  ALL DONE: +${grant(QUESTS.bonus)}`
  }
  save()
  return text
}
export const questsEnd = () => EPOCH_MONDAY + (weekNo() + 1) * WEEK
export const questsReady = () => quests().filter((q) => !q.claimed && q.done >= q.n).length

// --- Cosmetics ----------------------------------------------------------------------------------------
export const ownsCosm = (kind, id) => !id || P.cosmOwned.includes(`${kind}:${id}`)
export function buyCosm(kind, id) {
  const it = COSMETICS[kind]?.find((x) => x.id === id)
  if (!it || ownsCosm(kind, id) || P.wins < it.price) return false
  P.wins -= it.price
  P.cosmOwned.push(`${kind}:${id}`)
  P.cosm[kind] = id
  save()
  return true
}
export function equipCosm(kind, id) {
  if (!ownsCosm(kind, id)) return false
  P.cosm[kind] = id
  save()
  return true
}
export const cosm = (kind) => COSMETICS[kind]?.find((x) => x.id === P.cosm[kind]) ?? COSMETICS[kind]?.[0]

// --- Seasonal event -------------------------------------------------------------------------------------
export function season() {
  let forced = ''
  try {
    forced = new URLSearchParams(location.search).get('season') || ''
  } catch {}
  if (forced) return SEASONS.find((s) => s.id === forced) ?? null
  const m = new Date().getMonth()
  return SEASONS.find((s) => s.months.includes(m)) ?? null
}

// --- Manager: pay for the time away -------------------------------------------------------------------
// Call once at boot (before lastSeen is refreshed). Returns { cash, minutes } or null.
export function managerPay() {
  const M = PROGRESS.manager
  const last = P.lastSeen
  P.lastSeen = Date.now()
  if (!S.owned.includes('manager') || !last || !(P.earnRate > 0)) return null
  const away = (Date.now() - last) / 1000
  if (away < M.minAway) return null
  const minutes = Math.min(M.capHours * 60, away / 60)
  const cash = Math.round(minutes * P.earnRate * M.share)
  if (cash <= 0) return null
  S.cash += cash
  save()
  return { cash, minutes: Math.round(minutes) }
}
// The kitchen reports what it earned over a stretch of play: the running $/min average.
export function trackEarnRate(earned, seconds) {
  if (seconds < 20) return
  const perMin = (earned / seconds) * 60
  P.earnRate = P.earnRate > 0 ? P.earnRate * 0.8 + perMin * 0.2 : perMin
}
// keep lastSeen fresh while playing (a crash / closed tab still counts as away from then)
setInterval(() => {
  P.lastSeen = Date.now()
}, 30000)
