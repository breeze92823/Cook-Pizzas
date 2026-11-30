// The lobby team pads (LOBBY.pads 0..NET.teamPads-1). Online, the server runs them (room state
// `pads`, messages padEnter / padLeave / padSize / padFriends, answers `start` / `padRefused`), so
// everyone in the room sees one queue and the whole team enters the kitchen together. Offline the
// same rules run here for the local player alone, so the pads behave the same without a server.
//
// view(i) -> { phase: 'idle'|'picking'|'queue'|'starting', size, count, seconds, total,
//              friendsOnly, mine (I'm on it), owner (I pick the size) }
import { NET } from '../config.js'
import * as bloxity from '../bloxity.js'

const PICK = 20 // offline twins of the server's PAD_PICK / PAD_QUEUE / PAD_START seconds
const QUEUE = 20
const START = 2

export function createPads(net, { onStart, onRefused } = {}) {
  // --- Offline -----------------------------------------------------------------------------
  const local = Array.from({ length: NET.teamPads }, () => ({ phase: 'idle', size: 0, mine: false, friendsOnly: false, left: 0, total: 0 }))
  let localPad = -1
  function setLocal(i, phase, secs) {
    Object.assign(local[i], { phase, left: secs, total: secs })
  }
  function resetLocal(i) {
    Object.assign(local[i], { phase: 'idle', size: 0, mine: false, friendsOnly: false, left: 0, total: 0 })
    if (localPad === i) localPad = -1
  }
  function startLocal(i) {
    setLocal(i, 'starting', START)
    onStart?.({ pad: i, team: `solo-${Date.now()}`, members: ['me'] })
  }

  net.on('start', (m) => onStart?.(m))
  net.on('padRefused', (m) => onRefused?.(m))
  // The lobby could not create the kitchen: the team cooks offline.
  net.on('startFailed', (m) => onStart?.({ pad: m?.pad ?? -1, members: ['me'], failed: true }))

  // Online only counts in a lobby room (a kitchen room has no pads).
  const live = () => net.online && net.kind === 'lobby'
  const serverPad = (i) => net.state?.pads?.[i] || null

  return {
    // The pad the local player is on (-1 = none).
    get current() {
      if (!live()) return localPad
      const me = net.state?.players?.get(net.sessionId)
      return me ? me.pad : -1
    },
    view(i) {
      if (live()) {
        const p = serverPad(i)
        if (!p) return null
        const sid = net.sessionId
        return {
          phase: p.phase,
          size: p.size,
          count: p.members.length,
          seconds: p.seconds,
          total: p.total,
          friendsOnly: p.friendsOnly,
          mine: p.members.includes(sid),
          owner: p.owner === sid,
        }
      }
      const p = local[i]
      return { phase: p.phase, size: p.size, count: p.mine ? 1 : 0, seconds: Math.ceil(p.left), total: p.total, friendsOnly: p.friendsOnly, mine: p.mine, owner: p.mine }
    },
    enter(i) {
      if (i < 0 || i >= NET.teamPads) return
      if (live()) return net.send('padEnter', { pad: i })
      const p = local[i]
      if (p.phase !== 'idle') return onRefused?.({ pad: i, reason: 'busy' })
      if (localPad >= 0) resetLocal(localPad)
      localPad = i
      p.mine = true
      setLocal(i, 'picking', PICK)
    },
    leave() {
      if (live()) return net.send('padLeave')
      if (localPad >= 0 && local[localPad].phase !== 'starting') resetLocal(localPad)
    },
    pickSize(size) {
      if (live()) return net.send('padSize', { size })
      const i = localPad
      if (i < 0) return
      local[i].size = size
      if (size <= 1) startLocal(i)
      else if (local[i].phase === 'picking') setLocal(i, 'queue', QUEUE)
    },
    async setFriendsOnly(on) {
      if (!live()) {
        if (localPad >= 0) local[localPad].friendsOnly = on
        return
      }
      // The server can't read friend lists: the owner sends theirs (Bloxity ids).
      const friends = on ? await bloxity.friendIds() : []
      net.send('padFriends', { on, friends })
    },
    update(dt) {
      if (live()) return
      for (let i = 0; i < local.length; i++) {
        const p = local[i]
        if (p.phase === 'idle') continue
        p.left -= dt
        if (p.left > 0) continue
        if (p.phase === 'picking') {
          onRefused?.({ pad: i, reason: 'timeout' })
          resetLocal(i)
        } else if (p.phase === 'queue') startLocal(i)
        else if (p.phase === 'starting') resetLocal(i)
      }
    },
    // Going online / offline mid-queue: the old pad state belongs to the other side.
    resetLocal() {
      for (let i = 0; i < local.length; i++) resetLocal(i)
    },
  }
}
