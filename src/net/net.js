// The connection to the game server (../Cook-Pizzas-backend, room `pizzeria`, at most
// NET.maxPlayers players). Never throws and never blocks the game: with no server (SDK blocked,
// matchmaker down, plain local dev) the game stays single-player and the lobby pads run locally.
//
// How a client gets in (docs.bloxity.io #net):
// - Local dev with VITE_SERVER_URL: straight to that server.
// - On Bloxity: Legion.SDK.net.resolveEndpoint() on EVERY connect and a NEW Client per endpoint
//   (each is pinned to one pod); never a socket to <id>.host.bloxity.io.
// - Opened with ?roomId= (Open Rooms Join button, friend invite): that room first, else matchmaking.
// - Backoff while a cold server wakes; when the room closes unexpectedly, resolve and rejoin.
import { Client } from '@colyseus/sdk'
import { NET } from '../config.js'
import * as bloxity from '../bloxity.js'

export function createNet({ joinOptions, onStatus } = {}) {
  let room = null
  let relayRoomId = ''
  let stopped = false
  let connecting = false
  const handlers = new Map() // message type -> Set(fn), re-bound to every room we join

  const status = (s, detail) => {
    try {
      onStatus?.(s, detail)
    } catch {
      // A HUD error must not stop networking.
    }
  }

  function bind(r) {
    for (const [type, set] of handlers) r.onMessage(type, (msg) => set.forEach((fn) => fn(msg)))
    r.onDrop?.(() => status('reconnecting'))
    r.onReconnect?.(() => status('online'))
    r.onLeave((code) => {
      if (room !== r) return
      room = null
      bloxity.updateRoom('')
      if (stopped) return
      status('offline', code)
      // Unexpected close: resolve again and rejoin (a fresh pod may answer).
      setTimeout(() => connect(), 1500)
    })
  }

  async function joinOnce() {
    const opts = joinOptions()
    if (NET.devServerUrl) {
      relayRoomId = ''
      return new Client(NET.devServerUrl).joinOrCreate(NET.roomName, opts)
    }
    const userId = bloxity.authState.user?._id
    const launch = bloxity.launchRoomId()
    if (launch) {
      try {
        const where = await bloxity.locateRoom(launch)
        if (where) {
          relayRoomId = where.relayRoomId || ''
          return await new Client(where.endpoint).joinById(where.roomId, opts)
        }
      } catch (err) {
        console.info('[net] invited room unavailable, matchmaking instead', err?.message || err)
      }
    }
    const { endpoint, relayRoomId: relay } = await bloxity.resolveServerEndpoint(userId)
    relayRoomId = relay || ''
    return new Client(endpoint).joinOrCreate(NET.roomName, opts)
  }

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
    while (!stopped) {
      try {
        const r = await joinOnce()
        if (stopped) {
          r.leave(true)
          break
        }
        room = r
        bind(r)
        // Friends' invites and "Join" land in this room (relay~room pins the pod).
        bloxity.updateRoom(relayRoomId ? `${relayRoomId}~${r.roomId}` : r.roomId)
        status('online')
        break
      } catch (err) {
        const waited = (performance.now() - started) / 1000
        console.info(`[net] join failed (${Math.round(waited)} s): ${err?.message || err}`)
        if (waited > NET.retry.giveUpAfter) {
          status('offline', 'unreachable')
          // Keep trying slowly in the background; the game is playable meanwhile.
          wait = NET.retry.max * 2
        } else status('connecting', Math.round(waited))
        await new Promise((res) => setTimeout(res, wait * 1000))
        wait = Math.min(NET.retry.max, wait * 1.6)
      }
    }
    connecting = false
  }

  return {
    connect,
    get room() {
      return room
    },
    get online() {
      return !!room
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
      try {
        room?.leave(true)
      } catch {
        // Closing anyway.
      }
    },
  }
}
