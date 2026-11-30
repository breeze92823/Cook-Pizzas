// The connection to the game server (../Cook-Pizzas-backend). Two kinds of room:
// - `lobby` (NET.lobbyRoom, up to NET.lobbyMax players): the shared night street + the team pads.
// - `kitchen` (NET.kitchenRoom): one private room per team (1..NET.teamMax seats). When a pad
//   starts, the lobby sends each member `start` { team, ticket, host }. The host's openKitchen()
//   creates the room (on Bloxity through a freshly resolved endpoint: a room the server made itself
//   has no matchmaker relay, so nobody could reach it) and tells the lobby where it is
//   ("<relayRoomId>~<roomId>"); the lobby relays that as `kitchen` { where } and the others'
//   joinKitchenAt() join it by id through its relay. Then each leaves the lobby.
//   If that fails, goOffline() leaves the lobby too: a chef cooking offline must not stay in the
//   lobby room, or everyone else cooking "offline" there would show up in their kitchen.
//   backToLobby() leaves the kitchen (or the offline run) and matchmakes into a lobby again.
// Never throws and never blocks the game: with no server (SDK blocked, matchmaker down, plain local
// dev) the game stays single-player and the lobby pads run locally.
//
// How a client gets into a lobby (docs.bloxity.io #net):
// - Local dev with VITE_SERVER_URL: straight to that server.
// - On Bloxity: Legion.SDK.net.resolveEndpoint() on EVERY connect and a NEW Client per endpoint
//   (each is pinned to one pod); never a socket to <id>.host.bloxity.io.
// - Opened with ?roomId= (Open Rooms Join button, friend invite): that lobby first, else matchmaking.
// - Backoff while a cold server wakes; when the lobby closes unexpectedly, resolve and rejoin.
import { Client } from '@colyseus/sdk'
import { NET } from '../config.js'
import * as bloxity from '../bloxity.js'

export function createNet({ joinOptions, onStatus } = {}) {
  let client = null // the Client the current room came from (its endpoint pins the server)
  let room = null
  let kind = '' // 'lobby' | 'kitchen' | '' (none)
  let relayRoomId = ''
  let stopped = false
  let connecting = false
  let version = 0 // bumped on every room change (remote players are rebuilt)
  const leaving = new WeakSet() // rooms we left on purpose: their close is not a disconnect
  const handlers = new Map() // message type -> Set(fn), re-bound to every room we join

  const status = (s, detail) => {
    try {
      onStatus?.(s, detail)
    } catch {
      // A HUD error must not stop networking.
    }
  }

  function leaveRoom(r) {
    if (!r) return
    leaving.add(r)
    try {
      r.leave(true)
    } catch {
      // Gone already.
    }
  }

  function adopt(r, c, k) {
    room = r
    client = c
    kind = k
    version++
    for (const [type, set] of handlers) r.onMessage(type, (msg) => set.forEach((fn) => fn(msg)))
    r.onDrop?.(() => status('reconnecting'))
    r.onReconnect?.(() => status('online', kind))
    r.onLeave((code) => {
      if (leaving.has(r) || room !== r) return
      room = null
      kind = ''
      version++
      bloxity.updateRoom('')
      if (stopped) return
      if (k === 'kitchen') {
        // The team's kitchen is gone: keep cooking offline; LOBBY reconnects.
        status('offline', 'kitchen')
        return
      }
      status('offline', code)
      setTimeout(() => connect(), 1500) // resolve again: a fresh pod may answer
    })
    // Friend invites / "Join" land in a lobby; a running kitchen is not joinable.
    bloxity.updateRoom(k === 'lobby' ? (relayRoomId ? `${relayRoomId}~${r.roomId}` : r.roomId) : '')
    status('online', k)
  }

  async function joinLobbyOnce() {
    const opts = joinOptions()
    if (NET.devServerUrl) {
      relayRoomId = ''
      const c = new Client(NET.devServerUrl)
      return [await c.joinOrCreate(NET.lobbyRoom, opts), c]
    }
    const userId = bloxity.authState.user?._id
    const launch = bloxity.launchRoomId()
    if (launch) {
      try {
        const where = await bloxity.locateRoom(launch)
        if (where) {
          relayRoomId = where.relayRoomId || ''
          const c = new Client(where.endpoint)
          return [await c.joinById(where.roomId, opts), c]
        }
      } catch (err) {
        console.info('[net] invited room unavailable, matchmaking instead', err?.message || err)
      }
    }
    const { endpoint, relayRoomId: relay } = await bloxity.resolveServerEndpoint(userId)
    relayRoomId = relay || ''
    const c = new Client(endpoint)
    return [await c.joinOrCreate(NET.lobbyRoom, opts), c]
  }

  // Into a lobby (boot, after a kitchen, after a disconnect), retrying with backoff.
  async function connect() {
    if (connecting || room || stopped) return
    if (!NET.devServerUrl && !bloxity.canResolveServer()) {
      status('offline', 'no-server')
      return
    }
    connecting = true
    status('connecting')
    const started = performance.now()
    let wait = NET.retry.first
    while (!stopped && !room) {
      try {
        const [r, c] = await joinLobbyOnce()
        if (stopped || room) {
          leaveRoom(r)
          break
        }
        adopt(r, c, 'lobby')
        break
      } catch (err) {
        const waited = (performance.now() - started) / 1000
        console.info(`[net] join failed (${Math.round(waited)} s): ${err?.message || err}`)
        if (waited > NET.retry.giveUpAfter) {
          status('offline', 'unreachable')
          wait = NET.retry.max * 2 // keep trying slowly; the game is playable meanwhile
        } else status('connecting', Math.round(waited))
        await new Promise((res) => setTimeout(res, wait * 1000))
        wait = Math.min(NET.retry.max, wait * 1.6)
      }
    }
    connecting = false
  }

  return {
    connect,
    // Team host (the lobby's `start` with host: true): create the team's kitchen with every
    // member's ticket and tell the lobby where it is. True once in it; false = cook offline
    // (call goOffline()).
    async openKitchen({ team, size, tickets, ticket }) {
      if (!room || kind !== 'lobby') return false
      try {
        let c = client
        let relay = ''
        if (!NET.devServerUrl) {
          // No userId: the matchmaker would hand back this player's lobby seat instead of a fresh one.
          const r = await bloxity.resolveServerEndpoint()
          c = new Client(r.endpoint)
          relay = r.relayRoomId || ''
        }
        const r = await c.create(NET.kitchenRoom, { ...joinOptions(), size, tickets, ticket, private: true })
        if (!room || kind !== 'lobby') {
          leaveRoom(r)
          return false
        }
        room.send('kitchenOpen', { team, where: relay ? `${relay}~${r.roomId}` : r.roomId })
        const lobby = room
        adopt(r, c, 'kitchen')
        leaveRoom(lobby)
        return true
      } catch (err) {
        console.warn('[net] could not open the team kitchen', err?.message || err)
        try {
          room?.send('kitchenFailed', { team })
        } catch {
          // Gone meanwhile.
        }
        return false
      }
    },
    // Team member: join the kitchen the host opened (`kitchen` { where }). True once in it.
    async joinKitchenAt(where, ticket) {
      if (!room || kind !== 'lobby' || !where) return false
      try {
        let c = client
        let roomId = where
        if (!NET.devServerUrl) {
          const loc = await bloxity.locateRoom(where)
          if (!loc) throw new Error('kitchen not found')
          c = new Client(loc.endpoint)
          roomId = loc.roomId
        }
        const r = await c.joinById(roomId, { ...joinOptions(), ticket })
        const lobby = room
        adopt(r, c, 'kitchen')
        leaveRoom(lobby)
        return true
      } catch (err) {
        console.warn('[net] could not join the team kitchen', err?.message || err)
        return false
      }
    },
    // Cooking offline (no kitchen room): leave the lobby so nobody else is drawn in this kitchen.
    // backToLobby() matchmakes again.
    goOffline() {
      if (!room) return
      const r = room
      room = null
      kind = ''
      version++
      leaveRoom(r)
      bloxity.updateRoom('')
      status('offline', 'kitchen')
    },
    // Out of the kitchen: leave it and matchmake into a lobby again.
    backToLobby() {
      if (kind === 'lobby') return
      const r = room
      room = null
      kind = ''
      version++
      leaveRoom(r)
      bloxity.updateRoom('')
      connect()
    },
    get room() {
      return room
    },
    get online() {
      return !!room
    },
    get kind() {
      return kind
    },
    get version() {
      return version
    },
    get sessionId() {
      return room?.sessionId || ''
    },
    get state() {
      return room?.state || null
    },
    send(type, msg) {
      try {
        room?.send(type, msg)
      } catch {
        // Dropped meanwhile; the next pose catches up.
      }
    },
    on(type, fn) {
      if (!handlers.has(type)) {
        handlers.set(type, new Set())
        if (room) room.onMessage(type, (msg) => handlers.get(type).forEach((f) => f(msg)))
      }
      handlers.get(type).add(fn)
    },
    leave() {
      stopped = true
      leaveRoom(room)
    },
  }
}
