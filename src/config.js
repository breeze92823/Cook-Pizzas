// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'cook-pizzas'
export const GAME_TITLE = 'Cook Pizzas'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The lobby (src/lobby/): a night street. The road runs along Z with a tunnel at each end,
// the pizzeria (pads on its front) is east of it, the plaza (leaderboards, chest) west of it.
export const LOBBY = {
  road: { halfWidth: 7, zMin: -90, zMax: 60, lane: 3.5 }, // lane = |x| of each traffic lane
  yard: { xMin: -62, xMax: 62, zMin: -86, zMax: 54 }, // fenced area the player can walk in
  plaza: { x0: -46, x1: -7, z0: -52, z1: 14 }, // concrete west of the road
  front: { x0: 7, x1: 17, z0: -42, z1: 4 }, // concrete in front of the pizzeria
  pizzeria: { x0: 17, x1: 45, z0: -40, z1: -6, height: 9.5 },
  pads: { x: 11.8, z: [-35.5, -28.5, -21.5, -14.5], size: 5 },
  rewards: { x: 11, z: -1 },
  boards: { x: -13, z: [-10, -18, -26], colors: ['#46e04c', '#ffd23a', '#ff6fd8'] },
  chest: { x: -27, z: -36 },
  classes: { x: -36, z: -46 },
  lampSpacing: 22,
  queueSeconds: { red: 22, yellow: 25 }, // offline (no server) pad countdowns
}
export const SPAWN = { x: 0, y: 0.05, z: 22 }

// --- Multiplayer (src/net/, server: ../Cook-Pizzas-backend) -------------------------------------
// One shared lobby room (up to `lobbyMax` players) where teams form on the pads and then cook, still
// in that room: each team (up to `teamMax`, you included) sees only itself in its kitchen. Keep the
// room name / sizes / pad rules in step with the backend's src/constants.ts.
export const NET = {
  lobbyRoom: 'lobby',
  lobbyMax: 20,
  teamMax: 4,
  // Local dev only: a direct server URL (ws://localhost:2567) instead of the Bloxity matchmaker.
  devServerUrl: import.meta.env.DEV ? import.meta.env.VITE_SERVER_URL || '' : '',
  poseHz: 10, // pose messages per second (only sent when something changed)
  interpDelay: 0.15, // s: remote players are drawn this far in the past, between two received poses
  snapDistance: 8, // m: a jump larger than this (teleport, kitchen door) snaps instead of sliding
  retry: { first: 1.5, max: 15, giveUpAfter: 60 }, // s: matchmaker backoff (cold start ~45 s)
  teamPads: 3, // LOBBY.pads 0..2 are team pads (server-run); the last one is the solo PLAY pad
  teamSizes: [1, 2, 3, 4],
  chapter: 'CHAPTER 1',
  // Where the Leave button / a refusal puts you: this far west of the pad (off it, on the concrete).
  padExitOffset: 4.2,
}

// --- Kitchen (src/kitchen/): the playable pizzeria interior, entered with PLAY ---------------
// Built far from the lobby at `origin`; every other position below is local to it (metres,
// +X east, +Z south). Rooms: dough room (NW), kitchen (centre), front of house (south, customers).
// Money is $ (earned by selling pizzas); nothing here is ever sold for gems (see ../CLAUDE.md).
export const KITCHEN = {
  origin: { x: 400, z: 0 },
  spawn: { x: -3, z: 3, facing: Math.PI }, // facing PI = north (-Z)
  wallHeight: 4.4,
  rooms: {
    dough: { x0: -16, x1: -6, z0: -14, z1: -2, door: [-11, -2] }, // door = centre of its opening
    kitchen: { x0: -16, x1: 16, z0: -14, z1: 6 },
    front: { x0: -16, x1: 16, z0: 6, z1: 14, door: [14, 6], street: [12, 14] },
  },
  // Outside: sidewalk, a two-lane road with traffic, the far sidewalk; walls of neighbouring
  // buildings and invisible fences keep the player on the street.
  outside: { x0: -40, x1: 40, walk: 20, road: [20, 30], z1: 36, lanes: [22.6, 27.4], cars: 4, carSpeed: 9 },
  island: { x0: -2, x1: 10.8, z: -6, depth: 2.2, top: 1.06 }, // the long prep table
  prep: 3.4, // x of the prep spot on the island (roll, sauce, cheese happen here) = prepSpots[0]
  // One prep spot per seat in a team kitchen (server PlayerState.seat): seat 0 (solo) keeps `prep`.
  prepSpots: [3.4, 6.2, 0.6, 9.0],
  oven: { x: 12.6, z: -11.2 },
  // The shared oven (one pizza spot per seat; the team kitchen room runs it, see the backend's
  // OVEN_* constants: keep load / unload / reserve in step). Anyone may pull a done pizza; a ready
  // one waits on the shelf for its owner `reserve` s, then anyone may take it.
  ovenShare: { load: 1.55, unload: 1.1, reserve: 20 },
  // Hotbar (keys 2-5, tap a slot): pizzas you carry at once. `slots` to start; the Pizza Rack
  // upgrades (`slots` in KITCHEN.upgrades, $ only) add more.
  hotbar: { slots: 2, max: 4 },
  // The walk-in cold room behind the kitchen's back wall (coldroom.js). The Boss is trapped inside:
  // its door (`door` = x range of the opening in the north wall) is packed solid with dough.
  // Freeing The Boss (rescue.js): `burn` s of flamethrower on the door; he pays you back `reward`
  // ($ + Wins, about half the Flamethrower) and a permanent `raise` on every pizza's price, so the
  // rescue earns itself back within a day or two of play. Kept through rebirths.
  boss: { burn: 4.5, reach: 3.8, reward: { cash: 1500, wins: 300 }, raise: 0.15, doorway: { x: 9.5, z: -14.75 } },
  coldRoom: { x0: 6.5, x1: 12.5, z0: -19.5, h: 3.4, door: [8.6, 10.4], doorH: 2.8, boss: { x: 9.5, z: -16.2 }, temp: '-18°C' },
  counter: { x0: -4, x1: 8, z: 6, top: 1.08, sell: [2, 4.9] }, // pass-through window to the front
  queue: [[-1.6, 7.6], [2, 7.6], [5.6, 7.6]], // where customers wait (front side)
  bell: { x: -3.3, price: 250, mult: 5, cooldown: 45, autoReserve: 4 }, // VIP bell on the counter: next customer pays 5x (VIP Sign rings it while you hold autoReserve x its price)
  board: { x: -15.86, z: 1.6 }, // upgrades board on the west wall
  // The conveyor line (conveyor.js): a feeder in the dough room drops dough on the belt (and the
  // player can place dough at `load`); it runs through the dough room's east wall (`wall`) under
  // the machines, then slides into a crate at the end. The belt and every machine cost $
  // (never gems), bought in this order from the green build pad at `pad` or in the shop (B).
  conveyorPad: { x: -9.2, z: 3.6 }, // where the next build pad shows
  conveyor: { price: 100, x0: -9.4, x1: -0.2, z: -4.2, top: 0.95, width: 1.04, wall: -6, load: -8.1, crate: 0.38, crateMax: 3, gap: 0.98, every: 6, capacity: 5, speed: 1.5, desc: 'Brings dough to the table by itself' },
  machines: [
    { id: 'press', name: 'Dough Press', price: 150, x: -5.2, desc: 'Stamps dough flat right on the belt' },
    { id: 'sauce', name: 'Sauce Spinner', price: 300, x: -4.15, desc: 'Spins sauce onto pressed bases' },
    { id: 'cheese', name: 'Cheese Dropper', price: 500, x: -3.1, desc: 'Rains cheese onto sauced bases' },
    { id: 'oven', name: 'Conveyor Oven', price: 900, x: -1.45, bake: 4, desc: 'Bakes pizzas on the belt: they land in the crate ready to sell' },
  ],
  pile: { x0: -15.4, x1: -6.6, z0: -13.6, z1: -6.2, low: 0.45, high: 2.5 },
  startCash: 0,
  doughStart: 1503,
  pizzaPrice: 50,
  toppingsBonus: 30,
  goldenChance: 0.06, // share of pile dough that is golden (3x price)
  goldenMult: 3,
  bake: 6, // s in the oven
  // Prep mode (prep.js): how much work each step takes.
  prepWork: { sauceDone: 0.86, cheeseDone: 0.8, cheeseMin: 260, pourRate: 110 },
  streak: { step: 0.1, max: 2, window: 60 }, // +step per sale in a row within `window` s
  // Pizza quality (index.js starsOf): half prep speed (hand-made: parPrep s = full marks, slowPrep s
  // = none; conveyor-made = machinePrep), half bake timing: pull it in the first `perfect` s after the
  // ding = perfect, up to `overdone` s = over-baked, later it burns (auto-pulled, burntMult price).
  // score >= stars[1] = 3 stars, >= stars[0] = 2, else 1; tips[] multiplies the price by stars.
  quality: { parPrep: 18, slowPrep: 50, machinePrep: 0.6, perfect: 3, overdone: 9, overBake: 0.55, burntMult: 0.5, stars: [0.45, 0.8], tips: [1, 1.25, 1.6] },
  // Orders: a customer asks for one of the recipes you can make (the recipe picker on the HUD).
  orders: { right: 1.2, wrong: 0.75 },
  // Customer types. kid: leaves after `patience` s; critic: only from minDay, pays `mult` x for a
  // pizza with needStars stars, `miss` x otherwise; regular: a name served `after` times tips more.
  customerTypes: {
    kid: { chance: 0.15, patience: 45, tip: 1.3, scale: 0.72 },
    critic: { chance: 0.07, minDay: 3, mult: 3, needStars: 3, miss: 0.5 },
    regular: { after: 3, tip: 1.15 },
  },
  // Pizzeria rating (1..5 stars): each served pizza nudges it toward its stars (weight); a kid who
  // leaves counts as 1 star. It scales the customer arrival rate from rateAt1 to rateAt5.
  rating: { start: 3, weight: 0.08, rateAt1: 0.75, rateAt5: 1.3 },
  dig: 0.5, // s to dig a dough ball out without the scoop
  reach: 3.3, // m to use something
  magnetReach: 11,
  vacuumReach: 22, // the whole dough room
  autoReturn: 5, // m: a finished item flies back to empty hands within this range
  refill: 5, // s before a grabbed pile ball is replaced from the chute
  clock: { start: 8 * 60, end: 26 * 60, minutesPerSecond: 2.5 }, // in-game minutes per real second (2 AM = next day; 24:00+ shows as AM)
  // Daily goal (index.js goalOf): one per in-game day, its kind rotates (sell / earn / streak /
  // catch). `reward` x day in $, plus PROGRESS.goalWins Wins. Counts are capped so a goal always
  // fits in one day's customers.
  goals: { reward: 300, sellCap: 24, earnPerDay: 450, streakCap: 10, catchCap: 4 },
  cashMult: { step: 0.25, every: 150, max: 2.5 }, // +step every `every` s of play
  customers: { first: 0.5, every: [7, 14], walk: 3 }, // `every` is divided by the customer-rate perks
  maxDropped: 6,
  // Anomalies (anomaly.js): fake customers caught with the free shotgun. The first one after your
  // first sale is the tutorial (never attacks). Later ones are a `chance` share of customers.
  anomaly: { chance: 0.12, patience: 32, reward: 100, wrongPenalty: 50, headshotMult: 1.5, steal: 0.15, stealMax: 500, fireCooldown: 0.75, range: 40, hitRadius: 0.55 },
  // Shotgun feel (shooting.js): buckshot pellets + cone, view kick (rad), hit-stop (real s) and
  // slow motion (real s at slowScale, easing back) when an anomaly is hit.
  shoot: { pellets: 8, spread: 0.05, recoil: 0.075, hitStop: 0.075, slowmo: 0.55, slowScale: 0.28 },
  // Night (night.js): from `start` until midnight the lights die down; from `monstersFrom` things come in. Each kind
  // first shows up on the night number in `unlock`. Survive one = +$ (x cash multiplier). Revives
  // are bought with $ only (never gems/Robux): one free revive per night, packs, or the pass.
  night: {
    start: 18 * 60, // night from 6 PM until 2 AM (clock.end); the shop stays lit
    monstersFrom: 24 * 60, // monsters only come in the last 2 h: midnight to 2 AM (~48 s)
    firstEvent: 7, // s after monstersFrom
    gap: [12, 20], // s between events
    unlock: { shadow: 1, faceless: 2, watcher: 3 },
    surviveReward: 120,
    nightBonus: 400, // x night number, at midnight
    lights: 0.4, // ceiling lights while a monster is in (1 = day)
    calmLights: 1, // ceiling lights the rest of the night: the shop stays lit for business
    roomLights: 14, // warm night room lights (room.nightLights) at full
    // The kitchen's own light level (KITCHEN_SKY night x this dimmer) when calm vs. during an event.
    calmDimmer: 1,
    faceless: { warn: 10, walk: 2.6, chase: 7.2, catchR: 1.4, seeR: 5, sight: 16, peek: 5, maxT: 70 },
    shadow: { emerge: 1.4, dur: 10, crawl: 1.5, orbit: 2.4, moving: 0.7, grace: 0.45, lunge: 13, catchR: 1.2, hitR: 0.9 },
    watcher: { open: 1.6, dur: 13, drain: 0.34, refill: 0.2, cone: 0.9, pull: 0.32 },
    down: 20, // s on the floor before you bleed out
    safe: 4, // s of grace after getting back up
    // Bleeding out keeps `keep` of your cash (`safeKeep` with the Cash Safe); day + multiplier reset.
    keep: 0.5,
    safeKeep: 0.85,
    // Every `every`-th night is a BLOOD MOON: events come `gap` x as often, dawn pays `reward` x.
    bloodMoon: { every: 5, gap: 0.6, reward: 3 },
    // Night gear (kitchen shop): Door Lock = more seconds to hide from the Faceless; Generator =
    // brighter nights + the Watcher drains slower; Flashlight = the Shadow needs longer to notice you.
    gear: { lockWarn: 6, generatorLights: 0.7, watcherDrain: 0.6, flashlightGrace: 2 },
    // 1 free revive a night; the pass adds `passFree` more every night (never infinite).
    revive: { packCount: 3, packPrice: 1200, passPrice: 7500, passFree: 1 },
  },
  // Kitchen shop, in price order. `rate` = more customers (adds to the arrival rate).
  upgrades: [
    // Tools (the shop's TOOLS tab): one grab takes `dough` balls (the spares ride in your dough bag
    // and come to your hands one by one); `wins` = the same tool for Wins instead of $ (never gems).
    { id: 'scoop', name: 'Dough Scoop', price: 400, tool: true, dough: 3, desc: 'Scoops up 3 dough at once.' },
    { id: 'magnet', name: 'Dough Magnet', price: 1500, wins: 1500, tool: true, dough: 6, desc: 'Pulls in 6 dough from further away.' },
    // Story item (KITCHEN.boss): melts the dough plugging the cold room door so The Boss walks free.
    // The reference sold it for Robux; here it is $ (or Wins), priced as the first big goal after the
    // starter upgrades. Shown on its own card in the TOOLS tab, not in the upgrades grid.
    { id: 'flamethrower', name: 'Flamethrower', price: 3000, wins: 2000, flame: true, desc: 'DESTROY THE DOUGH! Melt the cold room door and free The Boss.' },
    // Pizza Racks: more hotbar slots (KITCHEN.hotbar); the big one needs the first.
    { id: 'rack', name: 'Pizza Rack', price: 1800, slots: 3, desc: 'Carry 3 pizzas at once (hotbar slot 4)' },
    { id: 'sign', name: 'Neon Sign', price: 2000, desc: 'Customers come 25% more often', rate: 0.25 },
    { id: 'rack2', name: 'Big Pizza Rack', price: 7500, slots: 4, needs: 'rack', desc: 'Carry 4 pizzas at once (hotbar slot 5)' },
    { id: 'vacuum', name: 'Dough Vacuum', price: 4000, wins: 2500, tool: true, dough: 12, desc: 'Sucks up 12 dough from across the room.', extra: 'Prep + oven 50% faster too' },
    { id: 'safe', name: 'Cash Safe', price: 8000, desc: 'Keep 85% of your cash if the night gets you (instead of 50%)' },
    { id: 'ads', name: 'Billboard Ad', price: 12000, desc: 'Customers come 25% more often', rate: 0.25 },
    { id: 'autobell', name: 'VIP Sign', price: 15000, desc: 'Rings the VIP bell for you whenever it is ready' },
    { id: 'mixer', name: 'Golden Mixer', price: 25000, desc: '2x cash for every pizza' },
    { id: 'manager', name: 'Hire a Manager', price: 30000, desc: 'Earns cash while you are away (up to 4 hours)' },
    // night gear (listed under NIGHT GEAR in the shop)
    { id: 'lock', name: 'Door Lock', price: 6000, desc: '+6 s to hide when the Faceless knocks', night: true },
    { id: 'generator', name: 'Backup Generator', price: 10000, desc: 'Brighter nights, and the Watcher drains you slower', night: true },
    { id: 'flashlight', name: 'Flashlight', price: 14000, desc: 'The Shadow takes twice as long to notice you', night: true },
  ],
  // Recipes (toppings), bought in order; the best one you own goes on every pizza. `toppings` keeps
  // its old id so existing saves still own the Pepperoni Pack. `night` = survive that night first.
  recipes: [
    { id: 'toppings', name: 'Pepperoni Pack', price: 2500, bonus: 30, color: '#b8281a', desc: '+$30 per pizza, pepperoni on top' },
    { id: 'mushroom', name: 'Mushroom Pizza', price: 9000, bonus: 70, color: '#cbb48e', desc: '+$70 per pizza, mushrooms on top' },
    { id: 'bbq', name: 'BBQ Chicken', price: 20000, bonus: 130, color: '#7a3a12', desc: '+$130 per pizza, BBQ chicken on top' },
    { id: 'midnight', name: 'Midnight Pizza', price: 40000, bonus: 250, color: '#8a3cff', glow: true, night: 5, desc: '+$250 per pizza, glowing toppings' },
  ],
}

// --- Progression (progress.js): the one save behind every screen ---------------------------------------
// Wins are the lobby currency (shop perks, classes, weekly item), earned by playing: a share of every
// $ earned in the kitchen, nights, daily goals, the daily streak and the Lucky Chest. Gems are never
// used anywhere (see ../CLAUDE.md). Saved to localStorage and, when signed in, to the game server.
export const PROGRESS = {
  saveKey: 'cookpizzas.profile',
  saveEvery: 10, // s between server saves (only when changed), plus on tab hide
  startWins: 0,
  winsPerCash: 0.01, // 1 Win per $100 earned in the kitchen
  nightWins: 25, // x night number, at dawn after surviving
  goalWins: 40, // x day, on a daily goal
  // Daily streak: claim once a calendar day; a missed day starts again at Day 1; after Day 7 the
  // cycle repeats. boost = s of 2x cash in the kitchen.
  streak: [{ wins: 250 }, { wins: 500 }, { wins: 750, revives: 1 }, { wins: 1000 }, { wins: 1250 }, { wins: 1500, revives: 2 }, { wins: 2500, boost: 600 }],
  // Lucky Chest: free every `cooldown` s; one weighted roll.
  chest: { cooldown: 4 * 3600, rolls: [{ w: 55, wins: [150, 350] }, { w: 27, wins: [400, 800] }, { w: 10, revives: 1 }, { w: 8, boost: 300 }] },
  boostMult: 2,
  // Rebirth: needs the Golden Mixer and price = base + step x rebirths in $. Resets cash, day and the
  // kitchen upgrades + recipes (the conveyor line, revives and Wins stay); every rebirth adds
  // cashBonus to all kitchen cash forever and pays wins x (rebirths + 1) Wins.
  rebirth: { base: 100000, step: 100000, cashBonus: 0.25, wins: 1000 },
  // Surviving these nights unlocks a title for your name tag (+Wins).
  nightTitles: [
    { night: 3, title: 'Night Owl', wins: 300 },
    { night: 5, title: 'Brave Chef', wins: 600 },
    { night: 10, title: 'Night Shift Hero', wins: 1500 },
    { night: 15, title: 'Fearless', wins: 2500 },
    { night: 20, title: 'Night Legend', wins: 5000 },
  ],
  teamBonus: 0.1, // +10% kitchen cash per other chef in the kitchen with you
  friendBonus: 0.2, // +20% kitchen cash while a Bloxity friend is in the kitchen with you
  // Manager (kitchen upgrade): pays `share` of your average $ per minute of play for the time you
  // were away (at least minAway s, at most capHours).
  manager: { share: 0.25, capHours: 4, minAway: 120 },
  // First-time tutorial: after the first sale the guide points at the first upgrade; buying it pays this.
  tutorialReward: { cash: 150, wins: 200 },
}

// Achievements (lobby BOOK panel): `key` is a lifetime counter in progress.js P.counts (or a profile
// value: rebirths / streakBest); reaching `goal` pays `wins` once and shows a toast.
export const ACHIEVEMENTS = [
  { id: 'first-sale', name: 'Open for Business', desc: 'Sell your first pizza', key: 'sold', goal: 1, wins: 100 },
  { id: 'sold-100', name: 'Pizza Pro', desc: 'Sell 100 pizzas', key: 'sold', goal: 100, wins: 500 },
  { id: 'sold-1000', name: 'Pizza Empire', desc: 'Sell 1,000 pizzas', key: 'sold', goal: 1000, wins: 3000 },
  { id: 'perfect', name: 'Perfectionist', desc: 'Sell a 3-star pizza', key: 'perfect', goal: 1, wins: 200 },
  { id: 'perfect-50', name: 'Master Chef', desc: 'Sell 50 3-star pizzas', key: 'perfect', goal: 50, wins: 1500 },
  { id: 'golden', name: 'Midas Touch', desc: 'Sell a golden pizza', key: 'golden', goal: 1, wins: 200 },
  { id: 'critic', name: 'Five Stars', desc: 'Impress a food critic', key: 'critics', goal: 1, wins: 400 },
  { id: 'vip-25', name: 'VIP Lounge', desc: 'Serve 25 VIPs', key: 'vips', goal: 25, wins: 800 },
  { id: 'anomaly', name: 'Not a Customer', desc: 'Catch an anomaly', key: 'anomalies', goal: 1, wins: 150 },
  { id: 'headshot', name: 'Sharpshooter', desc: 'Headshot an anomaly', key: 'headshots', goal: 1, wins: 300 },
  { id: 'clean-night', name: 'Untouchable', desc: 'Survive a night without being caught', key: 'cleanNights', goal: 1, wins: 300 },
  { id: 'blood-moon', name: 'Blood Moon Survivor', desc: 'Survive a Blood Moon', key: 'bloodMoons', goal: 1, wins: 1000 },
  { id: 'rebirth', name: 'Born Again', desc: 'Rebirth once', key: 'rebirths', goal: 1, wins: 1000 },
  { id: 'streak-7', name: 'Regular Visitor', desc: 'Reach Day 7 of the daily streak', key: 'streakBest', goal: 7, wins: 800 },
  { id: 'team', name: 'Team Player', desc: 'Finish a team goal', key: 'teamGoals', goal: 1, wins: 500 },
]

// Collection book: each page fills as you meet its entries; a full page pays `wins` once.
export const BOOK = [
  { id: 'recipes', name: 'Recipes', wins: 800, entries: [['plain', '🧀', 'Cheese'], ['toppings', '🍕', 'Pepperoni'], ['mushroom', '🍄', 'Mushroom'], ['bbq', '🍗', 'BBQ Chicken'], ['midnight', '🌙', 'Midnight']] },
  { id: 'customers', name: 'Customers', wins: 1000, entries: [['normal', '🙂', 'Customer'], ['kid', '🧒', 'Kid'], ['regular', '😄', 'Regular'], ['vip', '💎', 'VIP'], ['critic', '🧐', 'Food Critic'], ['anomaly', '👁️', 'Anomaly']] },
  { id: 'night', name: 'The Night', wins: 1500, entries: [['shadow', '🌑', 'The Shadow'], ['faceless', '🚪', 'The Faceless'], ['watcher', '👁', 'The Watcher'], ['bloodmoon', '🩸', 'Blood Moon']] },
  { id: 'kitchen', name: 'Kitchen Feats', wins: 600, entries: [['golden', '✨', 'Golden Pizza'], ['perfect', '⭐', '3-Star Pizza'], ['burnt', '🔥', 'Burnt Pizza'], ['headshot', '🎯', 'Headshot']] },
]

// Weekly quests: six drawn from `pool` each week (Monday 00:00 UTC); each counts a P.counts key from
// the week's start and pays its reward when claimed.
export const QUESTS = {
  perWeek: 6,
  pool: [
    { id: 'sell', text: 'Sell 120 pizzas', key: 'sold', n: 120, reward: { wins: 600 } },
    { id: 'perfect', text: 'Sell 25 3-star pizzas', key: 'perfect', n: 25, reward: { wins: 700 } },
    { id: 'golden', text: 'Sell 4 golden pizzas', key: 'golden', n: 4, reward: { wins: 500 } },
    { id: 'critic', text: 'Impress 3 food critics', key: 'critics', n: 3, reward: { wins: 800 } },
    { id: 'anomaly', text: 'Catch 6 anomalies', key: 'anomalies', n: 6, reward: { wins: 600 } },
    { id: 'nights', text: 'Survive 4 nights', key: 'nights', n: 4, reward: { revives: 2 } },
    { id: 'vips', text: 'Serve 10 VIPs', key: 'vips', n: 10, reward: { boost: 900 } },
    { id: 'orders', text: 'Get 40 orders right', key: 'orders', n: 40, reward: { wins: 600 } },
    { id: 'kids', text: 'Serve 8 kids in time', key: 'kids', n: 8, reward: { wins: 500 } },
    { id: 'chests', text: 'Open 3 Lucky Chests', key: 'chests', n: 3, reward: { wins: 400 } },
  ],
  // all six done in one week: this on top
  bonus: { wins: 2500, boost: 1800 },
}

// Seasonal events (local calendar month, 0 = January): a limited recipe and a lobby look.
// `?season=<id>` in the URL forces one (testing).
export const SEASONS = [
  { id: 'halloween', months: [9], name: 'SPOOKY SEASON', color: '#ff7a1a', recipe: { id: 'pumpkin', name: 'Pumpkin Pizza', price: 15000, bonus: 110, color: '#ff8a1a', glow: true, desc: 'Limited: +$110 per pizza, glowing pumpkin' } },
  { id: 'winter', months: [11, 0], name: 'WINTER FEST', color: '#9fe6ff', snow: true, recipe: { id: 'holiday', name: 'Holiday Pizza', price: 15000, bonus: 110, color: '#2fbf46', desc: 'Limited: +$110 per pizza, festive greens' } },
]

// Cosmetics (lobby shop, Wins): a hat on your character, the kitchen theme and the pizza box
// colour. Teammates see your hat; the kitchen and boxes are drawn in your own kitchen.
export const COSMETICS = {
  hat: [
    { id: '', em: '🚫', name: 'No Hat', price: 0 },
    { id: 'chef', em: '👨‍🍳', name: 'Chef Hat', price: 1200, color: '#ffffff' },
    { id: 'party', em: '🥳', name: 'Party Hat', price: 2000, color: '#ff4fd8' },
    { id: 'crown', em: '👑', name: 'Gold Crown', price: 6000, color: '#ffcc33' },
  ],
  theme: [
    { id: '', em: '🏠', name: 'Classic', price: 0 },
    { id: 'italian', em: '🇮🇹', name: 'Italian', price: 3000, wall: '#f3e2c4', trim: '#2f8a3a', counter: '#c8302a' },
    { id: 'neon', em: '🌈', name: 'Neon Diner', price: 4000, wall: '#2a2350', trim: '#ff4fd8', counter: '#18c8ff' },
    { id: 'haunted', em: '🕸️', name: 'Haunted', price: 5000, wall: '#5a5866', trim: '#3a1a40', counter: '#6a2a7a' },
  ],
  box: [
    { id: '', em: '📦', name: 'Cardboard', price: 0 },
    { id: 'red', em: '🟥', name: 'Classic Red', price: 1500, color: '#d8342c' },
    { id: 'gold', em: '🟨', name: 'Gold Box', price: 2500, color: '#ffcc33' },
  ],
}
// Classes (lobby Classes screen, ui/classScreen.js): you SPIN for one with Wins (never gems, see
// ../CLAUDE.md); every class you roll is yours forever, one is equipped. `chance` = % per spin (the
// lobby server rolls them: keep the ids + odds in step with the backend's CLASS_ODDS). Exclusive
// classes are never rolled: they are bought outright with Wins (`price`).
// Perk keys (progress.js perks()): speed (walk), work (prep + bake), oven, cash (x money), golden
// (x golden dough chance), rate (+customer rate), vip (+VIP mult), bellCd (s), freeRevives,
// start ($ at the start of every kitchen day). `outfit` (outfits.js): shirt / sleeves / pants
// colours, a head piece, extra details, or a full-body costume.
export const CLASS_RARITY = {
  common: { name: 'COMMON', color: '#e9eefb', bg: ['#555d80', '#2d3352'], glow: '#c9d3ff' },
  uncommon: { name: 'UNCOMMON', color: '#a8ff7a', bg: ['#6be04a', '#26a02a'], glow: '#5dff5a' },
  rare: { name: 'RARE', color: '#8fd6ff', bg: ['#4aa8ff', '#1f5fe0'], glow: '#59d8ff' },
  legendary: { name: 'LEGENDARY', color: '#ffe066', bg: ['#ffd84a', '#f0a51a'], glow: '#ffe14a' },
  mythic: { name: 'MYTHIC', color: '#ff9a9a', bg: ['#ff5a5a', '#c81e2e'], glow: '#ff4a5a' },
  exclusive: { name: 'EXCLUSIVE', color: '#ffd84a', bg: ['#ff7ad0', '#d6339a'], glow: '#ff6ad8' },
}
export const CLASSES = [
  { id: 'Deliverer', rarity: 'common', chance: 50.45, icon: 'cap', ability: 'Fast Delivery', perk: 'Run 15% faster round the kitchen', speed: 1.15, cash: 1.05, start: 50,
    outfit: { shirt: '#d92b2b', pants: '#1c1c22', head: 'cap', details: ['logo'] } },
  { id: 'Chef', rarity: 'uncommon', chance: 30, icon: 'chef', ability: 'Lucky Hands', perk: 'Prep and bake 15% faster, more golden dough', work: 1.15, golden: 1.5, cash: 1.1, start: 100,
    outfit: { shirt: '#f4f4f4', pants: '#1c1c22', head: 'chef', details: ['buttons'] } },
  { id: 'Pizza Guy', rarity: 'rare', chance: 15, icon: 'box', ability: 'Box Master', perk: 'Customers come 15% more often', rate: 0.15, cash: 1.2, start: 150,
    outfit: { shirt: '#d8dadf', sleeves: false, pants: '#7ab6e8', head: 'box', details: ['logo'] } },
  { id: 'The Boss', rarity: 'legendary', chance: 4.5, icon: 'fedora', ability: 'Big Spender', perk: 'VIPs pay 2x more, VIP bell 15s faster', vip: 2, bellCd: 15, cash: 1.3, start: 250,
    outfit: { shirt: '#22232a', pants: '#16161b', head: 'fedora', details: ['tie', 'stripes'] } },
  { id: 'Master Chef', rarity: 'mythic', chance: 0.05, icon: 'toque', ability: 'Perfect Touch', perk: 'Prep and bake 30% faster, 2x golden dough, oven 20% faster', work: 1.3, oven: 1.2, golden: 2, cash: 1.75, start: 1000,
    outfit: { shirt: '#c81e2e', pants: '#16161b', head: 'toque', details: ['goldButtons'] } },
  // Exclusive: bought with Wins (a fair, slightly high price), yours forever.
  { id: 'Gingerbread Man', rarity: 'exclusive', price: 30000, icon: 'ginger', ability: 'Sugar Rush', perk: 'Walk 20% faster, 3x golden dough', speed: 1.2, golden: 3, cash: 1.5, start: 300,
    outfit: { full: 'ginger' } },
  { id: 'Penguin', rarity: 'exclusive', price: 22000, icon: 'penguin', ability: 'Ice Cold Oven', perk: 'Your oven bakes 40% faster, walk 10% faster', oven: 1.4, speed: 1.1, cash: 1.4, start: 250,
    outfit: { full: 'penguin' } },
  { id: 'The Anomaly', rarity: 'exclusive', price: 45000, icon: 'anomaly', ability: 'Night Stalker', perk: '+1 free revive every night, customers come 10% more often', freeRevives: 1, rate: 0.1, cash: 1.6, start: 400,
    outfit: { full: 'anomaly' } },
]
// Spins: price in Wins; the x3 spin rolls three times (all three are yours) and shows the best.
// A class you already own pays `dupeWins` back per roll.
export const CLASS_SPIN = { price: 750, triplePrice: 2250, dupeWins: 75, revealSeconds: 2.6 }
// Lobby shop (Wins only). Every item does something; owned forever.
// Perk keys: cash (x pizza price), flat (+$ per pizza), oven (x bake speed), rate (+customer rate),
// golden (x golden dough chance), vip (+VIP multiplier), freeRevives (+free revives per night),
// trail (sparkle trail behind you).
export const SHOP_ITEMS = [
  { id: 'hat-chef', em: '👨‍🍳', name: 'Golden Chef Hat', price: 1800, desc: '+10% cash per pizza', cash: 1.1 },
  { id: 'trail-sparks', em: '✨', name: 'Spark Trail', price: 2400, desc: 'Golden sparkles follow you', trail: true },
  { id: 'pizza-cutter', em: '🍕', name: 'Mega Cutter', price: 2900, desc: '+$15 on every pizza', flat: 15 },
  { id: 'oven-pro', em: '🔥', name: 'Pro Oven', price: 3600, desc: 'Your oven bakes 30% faster', oven: 1.3 },
  { id: 'scooter', em: '🛵', name: 'Delivery Scooter', price: 5200, desc: 'Customers come 15% more often', rate: 0.15 },
]
// The LIMITED TIME offer: one item per week (Monday 00:00 UTC), priced in Wins, owned forever.
export const WEEKLY_ITEMS = [
  { id: 'gold-peel', em: '🥇', name: 'Golden Peel', price: 6500, tag: '2x', desc: 'Double the golden dough chance', golden: 2 },
  { id: 'vip-card', em: '💳', name: 'VIP Card', price: 7500, tag: '+1x', desc: 'VIP customers pay 1x more', vip: 1 },
  { id: 'lucky-apron', em: '🍀', name: 'Lucky Apron', price: 8500, tag: '+1', desc: '+1 free revive every night', freeRevives: 1 },
  { id: 'rocket-oven', em: '🚀', name: 'Rocket Oven', price: 9500, tag: '2x', desc: 'Your oven bakes twice as fast', oven: 2 },
]
// Bloxity hosted leaderboards (declared with leaderboard.define, the backend reports the scores
// from saves: keep in step with the backend's src/leaderboards.ts). The plaza kiosks show the
// first three.
export const LEADERBOARDS = [
  { id: 'sold', label: 'Pizzas Sold', order: 'desc', mode: 'sum', format: 'compact', reset: 'weekly' },
  { id: 'bestnight', label: 'Best Night', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'rebirths', label: 'Rebirths', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'earned', label: 'Cash Earned', order: 'desc', mode: 'sum', format: 'compact', reset: 'weekly' },
]
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Traffic (lobby/traffic.js) --------------------------------------------------
// Cars never hurt: a hit launches the player in a comic arc (player.js launch + main.js hit reaction).
export const TRAFFIC = {
  cars: 7,
  speed: [13, 21], // m/s
  respawnDelay: [0.8, 4.5], // s before a car re-enters its tunnel
  spawnGrace: 5, // s after load before cars may hit
  hitCooldown: 1.6, // s after a launch the player cannot be hit again
  launch: { up: 12.5, forward: 0.8, side: 4.5 }, // m/s, forward = fraction of car speed
  stun: 0.9, // s lying dazed after landing
  hitStop: 0.09, // s of freeze-frame on impact
  shake: 0.55, // camera shake strength on impact
}

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 120, far: 420 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#02040d',
    horizon: '#0b1530',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.7,
    sunElevation: 48,
    sunAzimuth: -35,
    hemiSky: '#8a94b4',
    hemiGround: '#2c3a2c',
    hemiIntensity: 1.25,
    envIntensity: 0.8,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.3,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.3, // raised from 0.1: more depth precision, no z-fighting on layered ground decals
  far: 900,
  startPitch: 0.5, // radians above the horizon (high chase cam, like the reference lobby)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 11, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
  // Night jumpscares: Full, Mild (no screech, softer camera) or Off (straight to "down").
  jumpscares: { def: 'Full', type: 'enum', values: ['Full', 'Mild', 'Off'] },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// --- Intro cutscene (src/cutscene.js) ----------------------------------------------------------
// Plays every time a run starts from the lobby pads (solo or team), before the kitchen is yours.
// Shots in order; `t` = seconds each. Positions are kitchen-local (KITCHEN.origin is added), the
// camera moves `from` -> `to` while looking `look` -> `lookTo`. Boss lines type out letter by letter
// (`cps` characters a second). SKIP needs every chef in the kitchen (server `skipIntro` vote).
export const INTRO = {
  bars: 0.115, // letterbox bar height (share of the screen) on wide screens
  fade: 0.35, // s of black between shots
  cps: 16,
  bossName: 'The Boss',
  // after you freed him, the boss shot uses these lines instead (and the dough shot is dropped)
  freedLines: ['Welcome back, chef!', 'That raise is still yours. Go sell some pizza!'],
  // ...shot from the kitchen, since he now stands in the doorway facing you
  freedShot: { from: [9.5, 1.05, -11.4], to: [9.5, 1.25, -12.2], look: [9.5, 2.0, -14.75], lookTo: [9.5, 2.1, -14.75] },
  shots: [
    { id: 'street', t: 4.2, from: [-15, 0.9, 25], to: [-9.5, 1.05, 24.6], look: [2, 3.3, 14.5], lookTo: [3, 3.0, 14.5], fov: 62 },
    { id: 'poster', t: 4.6, from: [4.2, 2.6, 15.15], to: [4.2, 1.5, 15.05], look: [4.2, 2.55, 14.03], lookTo: [4.2, 1.45, 14.03], fov: 48 },
    { id: 'boss', t: 6.6, from: [9.5, 0.85, -18.7], to: [9.5, 1.1, -18.0], look: [9.5, 2.05, -16.2], lookTo: [9.5, 2.1, -16.2], fov: 58, lines: ['Someone... HELP!', 'C-c-cold... the dough sealed the door!'] },
    { id: 'dough', t: 2.6, from: [9.2, 1.75, -16.9], to: [9.5, 1.6, -16.0], look: [9.6, 1.35, -14.2], lookTo: [9.5, 1.4, -14.2], fov: 60 },
    { id: 'player', t: 3.2, from: [-5.4, 2.55, 5.6], to: [-5.0, 2.4, 5.5], look: [-2.5, 2.25, 0.8], lookTo: [-2.3, 2.15, 0.6], fov: 58, say: "LET'S COOK!" },
  ],
}
