import { KITCHEN } from '../config.js'

// The shared oven's state: one pizza spot ("slot") per seat. In a team kitchen the server runs it
// (backend KitchenRoom ovenLoad / ovenPull / ovenTake, KitchenState.ovens), so every chef sees the
// same pizzas and anyone can pull a done one before it burns. Offline / no kitchen room = the same
// rules run here with one slot. index.js draws the slots; this file only knows the timeline.
//
// A slot: { state: idle|load|bake|done|unload|ready, t (s in the state), tag (the loader's id for
// the pizza), owner, ownerName, golden, recipe, prepTime, bake, bakeScore, burnt, puller,
// pullerName, reserve (s the owner still has it to themselves) }.
// Events (on): 'pulled' { slot, tag, owner, ownerName, by, byName, score, burnt }, 'taken' { slot,
// tag, owner, ownerName, golden, recipe, prepTime, bakeScore, burnt } (you took it),
// 'refused' { kind: 'load'|'take', slot, tag }.

const Q = KITCHEN.quality
const OV = KITCHEN.ovenShare
const FIELDS = ['state', 'tag', 'owner', 'ownerName', 'golden', 'recipe', 'prepTime', 'bake', 'bakeScore', 'burnt', 'puller', 'pullerName', 'reserve']

const blank = () => ({ state: 'idle', t: 0, tag: '', owner: '', ownerName: '', golden: false, recipe: 'plain', prepTime: 0, bake: 6, bakeScore: 0, burnt: false, puller: '', pullerName: '', reserve: 0 })

// Same timeline as the backend's stepSlot. Returns 'burnt' when it burnt this step.
function step(s, dt) {
  if (s.state === 'idle') return ''
  s.t += dt
  if (s.state === 'load' && s.t >= OV.load) {
    s.state = 'bake'
    s.t = 0
  } else if (s.state === 'bake' && s.t >= s.bake) {
    s.state = 'done'
    s.t = 0
  } else if (s.state === 'done' && s.t >= Q.overdone) {
    s.state = 'unload'
    s.t = 0
    s.burnt = true
    s.bakeScore = 0
    s.puller = s.pullerName = ''
    return 'burnt'
  } else if (s.state === 'unload' && s.t >= OV.unload) {
    s.state = 'ready'
    s.t = 0
    s.reserve = OV.reserve
  } else if (s.state === 'ready') s.reserve = Math.max(0, s.reserve - dt)
  return ''
}

// getNet(): the room connection (net/net.js), or null when there is none.
export function createOvenShare(getNet = () => null) {
  const ME = 'me'
  const local = [blank()]
  const views = [] // online: the server's slots, with t advanced locally between patches
  const handlers = { pulled: [], taken: [], refused: [] }
  const emit = (type, msg) => handlers[type].forEach((f) => f(msg))
  let wasOnline = false
  let net = null
  // bound on first use (main.js makes the connection after the kitchen)
  function bind() {
    if (net) return net
    net = getNet()
    if (!net) return null
    net.on('ovenPulled', (m) => emit('pulled', m))
    net.on('ovenTaken', (m) => emit('taken', m))
    net.on('ovenRefused', (m) => emit('refused', m))
    return net
  }
  const online = () => {
    const n = bind()
    return !!(n && n.kind === 'kitchen' && n.state?.ovens?.length)
  }

  function syncViews(dt) {
    const src = net.state.ovens
    while (views.length < src.length) views.push({ ...blank(), srvT: -1, age: 0 })
    views.length = src.length
    src.forEach((s, i) => {
      const v = views[i]
      const changed = v.state !== s.state || v.tag !== s.tag
      for (const f of FIELDS) v[f] = s[f]
      if (changed || s.t !== v.srvT) {
        v.srvT = s.t
        v.age = 0
      } else v.age += dt
      // the server ticks at 10 Hz: carry t on smoothly in between (never far past its value)
      v.t = s.t + Math.min(v.age, 0.25)
      if (v.state === 'ready') v.reserve = Math.max(0, s.reserve - Math.min(v.age, 0.25))
    })
  }

  const api = {
    get online() {
      return online()
    },
    // your id as an owner / puller
    get me() {
      return online() ? net.sessionId : ME
    },
    get slots() {
      return online() ? views : local
    },
    on(type, fn) {
      handlers[type].push(fn)
    },
    // Called every frame. Returns true when the source switched (online <-> offline): the caller
    // forgets what it drew.
    update(dt) {
      const on = online()
      const switched = on !== wasOnline
      wasOnline = on
      if (on) syncViews(dt)
      else
        local.forEach((s, i) => {
          if (step(s, dt) === 'burnt') emit('pulled', { slot: i, tag: s.tag, owner: s.owner, ownerName: s.ownerName, by: '', byName: '', score: 0, burnt: true })
        })
      return switched
    },
    freeSlot() {
      return api.slots.findIndex((s) => s.state === 'idle')
    },
    // d: { tag, golden, recipe, prepTime, bake, name }
    load(i, d) {
      if (online()) return net.send('ovenLoad', { slot: i, tag: d.tag, golden: d.golden, recipe: d.recipe, prepTime: d.prepTime, bake: d.bake })
      const s = local[i]
      if (!s || s.state !== 'idle') return emit('refused', { kind: 'load', slot: i, tag: d.tag })
      Object.assign(s, blank(), { state: 'load', tag: d.tag, owner: ME, ownerName: d.name || 'You', golden: d.golden, recipe: d.recipe, prepTime: d.prepTime, bake: d.bake })
    },
    pull(i) {
      if (online()) return net.send('ovenPull', { slot: i })
      const s = local[i]
      if (!s || s.state !== 'done') return
      s.bakeScore = s.t <= Q.perfect ? 1 : Q.overBake
      s.puller = ME
      s.pullerName = 'You'
      s.state = 'unload'
      s.t = 0
      emit('pulled', { slot: i, tag: s.tag, owner: s.owner, ownerName: s.ownerName, by: ME, byName: 'You', score: s.bakeScore })
    },
    // May you take slot i off the shelf (yours, the reserve ran out, or its owner left)?
    canTake(i, ownerHere = () => true) {
      const s = api.slots[i]
      return !!s && s.state === 'ready' && (s.owner === api.me || s.reserve <= 0 || !ownerHere(s.owner))
    },
    take(i) {
      if (online()) return net.send('ovenTake', { slot: i })
      const s = local[i]
      if (!s || s.state !== 'ready') return emit('refused', { kind: 'take', slot: i, tag: s?.tag ?? '' })
      const msg = { slot: i, tag: s.tag, owner: s.owner, ownerName: s.ownerName, golden: s.golden, recipe: s.recipe, prepTime: s.prepTime, bakeScore: s.bakeScore, burnt: s.burnt }
      Object.assign(s, blank())
      emit('taken', msg)
    },
  }
  return api
}
