import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three'
import { KITCHEN } from '../config.js'
import { syncYawToPlayer } from '../camera.js'
import { neon } from '../propkit.js'
import { pose, updateFace } from './human.js'
import { bubble } from './speech.js'

// Freeing The Boss (KITCHEN.boss): with the Flamethrower (bought with $ or Wins in the shop's TOOLS
// tab) you melt the dough plugging the cold room door: a few seconds of flame from your hands, the
// balls slump and vanish nearest-first, then The Boss walks out, thanks you and pays you back plus
// a permanent raise (index.js `onFreed`). Once free he stands in the doorway; talk to him (E) for
// your next goal and tips.

const FLAME_COLORS = ['#fff2a0', '#ffd23a', '#ff9a1f', '#ff5a10']

function flamethrowerModel() {
  const g = new Group()
  const red = new MeshStandardMaterial({ color: '#c8231c', roughness: 0.35, metalness: 0.3 })
  const dark = new MeshStandardMaterial({ color: '#1c1f26', roughness: 0.45, metalness: 0.6 })
  const steel = new MeshStandardMaterial({ color: '#9aa3ad', roughness: 0.3, metalness: 0.8 })
  const tank = new Mesh(new CylinderGeometry(0.075, 0.075, 0.34, 16), red)
  tank.position.set(-0.05, -0.12, 0.08)
  const barrel = new Mesh(new CylinderGeometry(0.03, 0.035, 0.62, 12), dark)
  barrel.rotation.x = Math.PI / 2
  barrel.position.set(0, 0, -0.18)
  const grip = new Mesh(new CylinderGeometry(0.025, 0.025, 0.14, 10), dark)
  grip.position.set(0, -0.08, 0.02)
  grip.rotation.x = 0.3
  for (const z of [-0.05, -0.3]) {
    const band = new Mesh(new TorusGeometry(0.036, 0.008, 6, 14), steel)
    band.position.z = z
    g.add(band)
  }
  const tip = new Mesh(new CylinderGeometry(0.045, 0.03, 0.08, 12), red)
  tip.rotation.x = Math.PI / 2
  tip.position.z = -0.5
  const pilot = new Mesh(new CylinderGeometry(0.012, 0.012, 0.03, 8), neon('#5ab4ff', 3))
  pilot.rotation.x = Math.PI / 2
  pilot.position.set(0, -0.035, -0.53)
  const nozzle = new Group()
  nozzle.position.z = -0.56
  g.add(tank, barrel, grip, tip, pilot, nozzle)
  g.position.set(0.3, -0.3, -0.55)
  g.rotation.set(0.05, 0.06, 0)
  g.visible = false
  return { group: g, nozzle }
}

export function createRescue({ cold, fx, camera, player, setStunned, sfx, ui, onFreed, tips }) {
  const B = KITCHEN.boss
  const O = KITCHEN.origin
  const boss = cold.boss
  const gun = flamethrowerModel()
  camera.add(gun.group)
  const talkBubble = bubble('The Boss', ['#8ff0ff', '#2c8cff'])
  talkBubble.sprite.scale.set(1.9, 0.89, 1)
  cold.bossGroup.add(talkBubble.sprite)

  // melt order: the kitchen side first, back to the cold room
  const balls = [...cold.plug.balls].sort((a, b) => a.depth - b.depth)
  const doorW = new Vector3(cold.door.x + O.x, 1.3, cold.door.z + O.z)
  const from = new Vector3()
  const vel = new Vector3()

  let burn = -1 // s into the burn, -1 = not burning
  let crackle = 0
  let walk = -1 // s into the walk out
  let say = null // { lines, t, hold }
  let tipI = 0

  function talk(lines, hold = 3.5) {
    say = { lines: Array.isArray(lines) ? lines : [lines], t: 0, hold, shown: '' }
    talkBubble.sprite.visible = true
    talkBubble.set('')
  }
  function typed(lines, t) {
    let left = t * 18
    for (const line of lines) {
      if (left < line.length) return { text: line.slice(0, Math.floor(left)), done: false }
      left -= line.length + 18 * 1.4 // a pause on each finished line
      if (left < 0) return { text: line, done: false }
    }
    return { text: lines[lines.length - 1], done: true, over: left / 18 }
  }

  return {
    get busy() {
      return burn >= 0 || walk >= 0
    },
    // E on the plugged door with the Flamethrower: turn to the door and start melting.
    start() {
      if (cold.freed || burn >= 0) return
      burn = 0
      crackle = 0
      player.facing = Math.atan2(doorW.x - player.position.x, doorW.z - player.position.z)
      syncYawToPlayer()
      setStunned(true)
      gun.group.visible = true
      sfx.equip?.()
      sfx.hiss?.(0.22, B.burn)
    },
    // leaving the kitchen mid-burn puts the dough back (nothing is lost: try again next time)
    abort() {
      if (burn < 0) return
      burn = -1
      gun.group.visible = false
      setStunned(false)
      for (const b of balls) cold.plug.write(b, 1)
    },
    // E on The Boss once he is free
    talk() {
      const list = tips()
      talk(list[tipI++ % list.length], 4)
      sfx.pop?.()
    },
    update(dt, t) {
      if (burn >= 0) {
        burn += dt
        const k = Math.min(1, burn / B.burn)
        // flame stream from the nozzle to the door
        gun.nozzle.getWorldPosition(from)
        gun.group.position.x = 0.3 + Math.sin(t * 40) * 0.004 // recoil buzz
        for (let n = Math.ceil(dt * 140); n > 0; n--) {
          vel.copy(doorW).sub(from).normalize().multiplyScalar(fx.rnd(7, 10))
          vel.x += fx.rnd(-0.8, 0.8)
          vel.y += fx.rnd(-0.4, 0.9)
          fx.glow.emit({ pos: [from.x, from.y, from.z], vel: [vel.x, vel.y, vel.z], life: fx.rnd(0.22, 0.36), size: fx.rnd(0.18, 0.42), color: FLAME_COLORS[(Math.random() * FLAME_COLORS.length) | 0], gravity: 2 })
        }
        // balls slump and vanish, nearest first; smoke where they go
        balls.forEach((b, i) => {
          const start = (i / balls.length) * 0.8
          const kb = 1 - Math.min(1, Math.max(0, (k - start) / 0.2))
          if (kb < 1 && kb > 0 && Math.random() < dt * 6) fx.soft.emit({ pos: [b.x + O.x, b.y + 0.2, b.z + O.z], vel: [fx.rnd(-0.3, 0.3), fx.rnd(0.8, 1.5), fx.rnd(-0.3, 0.3)], life: 1.2, size: 0.35, grow: 1.4, color: '#3a3430', alpha: 0.45, gravity: -0.5 })
          cold.plug.write(b, kb)
        })
        crackle -= dt
        if (crackle <= 0) {
          crackle = 0.28
          sfx.crackle?.()
        }
        if (k >= 1) {
          burn = -1
          gun.group.visible = false
          setStunned(false)
          cold.setFreed(true)
          fx.burst(doorW.x, 1.4, doorW.z, { n: 40, speed: [1, 4], colors: FLAME_COLORS, life: [0.5, 1], size: [0.15, 0.3], gravity: -4 })
          sfx.whoosh?.(0, 0.8)
          walk = 0
        }
      }
      // The Boss walks out to the doorway and turns to the kitchen
      if (walk >= 0) {
        walk += dt
        const d = B.doorway
        const k = Math.min(1, walk / 1.6)
        const sx = KITCHEN.coldRoom.boss.x
        const sz = KITCHEN.coldRoom.boss.z
        boss.position.set(sx + (d.x - sx) * k, 0, sz + (d.z - sz) * k)
        const sw = Math.sin(walk * 9) * 0.5 * (1 - k)
        pose(boss, { LegL1: [sw], LegR1: [-sw], ArmL1: [-sw * 0.6], ArmR1: [sw * 0.6] })
        boss.rotation.y = 0 // faces the kitchen (south)
        if (k >= 1) {
          walk = -1
          // happy: both arms up
          pose(boss, { ArmL1: [-2.8, 0, 0.3], ArmR1: [-2.8, 0, -0.3] })
          talk(['FREE AT LAST!', 'You saved me, chef!', `Here's a raise: +${Math.round(B.raise * 100)}% on every pizza!`], 3)
          sfx.fanfare?.()
          sfx.cheer?.()
          for (let i = 0; i < 3; i++) setTimeout(() => fx.burst(doorW.x + fx.rnd(-1, 1), 3, doorW.z + 1.2, { n: 30, speed: [0.5, 2.5], colors: ['#ffd23a', '#fff2a0', '#ffb300'], size: [0.1, 0.18], life: [1, 1.6], gravity: -9 }), i * 250)
          onFreed()
          setTimeout(() => pose(boss, {}), 3500)
        }
      }
      if (cold.freed) updateFace(boss, dt, t)
      // the speech bubble types, holds, then hides
      if (say) {
        say.t += dt
        const r = typed(say.lines, say.t)
        if (r.text !== say.shown) {
          say.shown = r.text
          talkBubble.set(r.text)
        }
        talkBubble.sprite.position.set(boss.position.x, 2.3, boss.position.z)
        if (r.done && r.over > say.hold) {
          say = null
          talkBubble.sprite.visible = false
        }
      }
    },
  }
}
