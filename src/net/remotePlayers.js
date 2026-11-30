// The other players in the room, drawn from the server roster (PlayerState): the Bloxity base
// rig dressed in THEIR equipped cosmetics (skin texture with face / shirt / pants, hats, body
// parts, proportions), a name tag with their role, the same procedural animator as the local
// player, and arms out while they carry something. Everyone in the current room is drawn: the
// lobby room holds the lobby, a kitchen room only your team. Poses arrive ~10/s; each player is
// drawn NET.interpDelay in the past, sliding between the two poses around that time.
import * as THREE from 'three'
import { Group } from 'three'
import { NET } from '../config.js'
import * as bloxity from '../bloxity.js'
import { buildDefaultCharacter, loadBaseCharacter } from '../avatar/character.js'
import { applyProportions, attachEquippedAccessories } from '../avatar/loader.js'
import { disposeAnimator, makeAnimator } from '../avatar/animator.js'
import { nameTag } from '../lobby/npcs.js'
import { dressHat } from '../hats.js'
import { dressOutfit } from '../outfits.js'

const lerp = (a, b, t) => a + (b - a) * t
function lerpAngle(a, b, t) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

function parseLook(json) {
  if (!json) return null
  try {
    const look = JSON.parse(json)
    return look && typeof look.equipped === 'object' ? look : null
  } catch {
    return null
  }
}

class Remote {
  constructor(scene, sessionId, state) {
    this.scene = scene
    this.id = sessionId
    this.group = new Group()
    this.group.rotation.order = 'YXZ'
    this.group.visible = false
    scene.add(this.group)
    this.snaps = [] // { t, x, y, z, yaw, speed, vy, grounded }
    this.last = null
    this.avatar = null
    this.animator = null
    this.lookKey = null
    this.generation = 0
    this.tagKey = ''
    this.tag = null
    this.setAvatar(buildDefaultCharacter())
    this.sync(state, performance.now() / 1000)
  }

  setAvatar(next) {
    if (this.avatar) this.group.remove(this.avatar)
    disposeAnimator(this.animator)
    this.avatar = next
    this.group.add(next)
    dressOutfit(next, this.outfit) // class outfit (reads the bind pose first)
    this.animator = makeAnimator(next)
    dressHat(next, this.hat)
  }

  // Rebuilds the rig when their look changes (sign-in, customizer edit). Newest load wins.
  async loadLook(json) {
    const mine = ++this.generation
    const look = parseLook(json)
    try {
      const group = await loadBaseCharacter()
      if (mine !== this.generation || this.disposed) return
      if (look) {
        await attachEquippedAccessories(group, look.equipped, { skinTextureUrl: bloxity.getSkinTextureUrlFor(look.equipped) })
        if (mine !== this.generation || this.disposed) return
      }
      applyProportions(group, look?.proportions || null)
      this.setAvatar(group)
    } catch (err) {
      console.warn('[remote] avatar load failed; keeping the default look', err)
    }
  }

  sync(s, now) {
    if (s.avatar !== this.lookKey) {
      this.lookKey = s.avatar
      this.loadLook(s.avatar)
    }
    const tagKey = `${s.name}|${s.title}`
    if (tagKey !== this.tagKey) {
      this.tagKey = tagKey
      if (this.tag) {
        this.group.remove(this.tag)
        this.tag.material.map?.dispose()
        this.tag.material.dispose()
      }
      this.tag = nameTag(s.name || 'Player', (s.title || 'CHEF').toUpperCase())
      this.tag.position.set(0, 2.85, 0)
      this.group.add(this.tag)
    }
    this.hold = s.hold
    if ((s.outfit || '') !== (this.outfit || '')) {
      this.outfit = s.outfit || ''
      dressOutfit(this.avatar, this.outfit)
    }
    if ((s.hat || '') !== (this.hat || '')) {
      this.hat = s.hat || ''
      dressHat(this.avatar, this.hat)
    }
    this.userId = s.userId
    this.name = s.name
    const l = this.last
    if (!l || l.x !== s.x || l.y !== s.y || l.z !== s.z || l.yaw !== s.yaw || l.speed !== s.speed || l.grounded !== s.grounded) {
      const snap = { t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed, vy: s.vy, grounded: s.grounded }
      // A teleport (kitchen door, respawn) snaps instead of sliding across the map.
      if (l && Math.hypot(s.x - l.x, s.z - l.z) > NET.snapDistance) this.snaps.length = 0
      this.snaps.push(snap)
      if (this.snaps.length > 30) this.snaps.shift()
      this.last = snap
    }
  }

  update(dt, now) {
    this.group.visible = this.snaps.length > 0
    if (!this.group.visible) return
    const t = now - NET.interpDelay
    const sn = this.snaps
    let a = sn[0]
    let b = sn[0]
    for (let i = sn.length - 1; i >= 0; i--) {
      if (sn[i].t <= t) {
        a = sn[i]
        b = sn[i + 1] || sn[i]
        break
      }
    }
    const k = b === a ? 1 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))
    this.group.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k))
    this.group.rotation.y = lerpAngle(a.yaw, b.yaw, k)
    // Standing still for a while: the last pose is final.
    const latest = sn[sn.length - 1]
    const stale = now - latest.t > 0.6
    this.animator?.update(dt, {
      grounded: b.grounded,
      speed: stale ? 0 : lerp(a.speed, b.speed, k),
      verticalVelocity: b.vy,
      turn: 0,
    })
    const n = this.avatar?.nodes
    // arms: out front holding something, over the shoulder carrying, straight up for a high five
    if (this.hold && n) for (const key of ['ArmL1', 'ArmR1']) if (n[key]) n[key].rotation.x = this.hold === 'carry' ? -2.6 : this.hold === 'high5' ? -2.9 : -1.2
  }

  dispose() {
    this.disposed = true
    disposeAnimator(this.animator)
    this.scene.remove(this.group)
    this.tag?.material.map?.dispose()
    this.tag?.material.dispose()
  }
}

export function createRemotePlayers(scene) {
  const remotes = new Map() // sessionId -> Remote
  let announced = false

  return {
    remotes,
    // Reconciles with the roster once per frame (adds, removes, syncs) and draws everyone.
    // `already`: players found on the first update after a room change were there before us.
    update(dt, state, mySessionId, onJoinLeave) {
      const now = performance.now() / 1000
      const seen = new Set()
      if (state?.players) {
        state.players.forEach((s, sid) => {
          if (sid === mySessionId) return
          seen.add(sid)
          let r = remotes.get(sid)
          if (!r) {
            r = new Remote(scene, sid, s)
            remotes.set(sid, r)
            onJoinLeave?.('join', r, !announced)
          } else r.sync(s, now)
        })
        announced = true
      }
      for (const [sid, r] of remotes) {
        if (seen.has(sid)) continue
        onJoinLeave?.('leave', r)
        r.dispose()
        remotes.delete(sid)
      }
      for (const r of remotes.values()) r.update(dt, now)
    },
    list: () => [...remotes.values()],
    byUserId(userId) {
      if (!userId) return null
      for (const r of remotes.values()) if (r.userId === userId) return r
      return null
    },
    // Room changed (lobby <-> kitchen) or disconnected: everyone else is rebuilt from the next roster.
    clear() {
      for (const r of remotes.values()) r.dispose()
      remotes.clear()
      announced = false
    },
    THREE,
  }
}
