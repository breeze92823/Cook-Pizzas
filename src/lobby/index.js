import { LOBBY } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { buildEnvironment } from './environment.js'
import { createFx } from './fx.js'
import { createNpcs } from './npcs.js'
import { buildPizzeria } from './pizzeria.js'
import { buildPlaza } from './plaza.js'
import { chestLeft } from '../progress.js'
import { createTraffic } from './traffic.js'

// The lobby: a night street with a pizzeria, a plaza, traffic and a crowd. `preset` is the graphics
// preset (shadows, particle density). update() runs once per frame with the scaled dt.
export function buildLobby(scene, preset) {
  // One big static ground collider; the player only ever stands on y = 0.
  addFixed(RAPIER.ColliderDesc.cuboid(90, 1, 90), { x: 0, y: -1, z: -15 }, null, { friction: 0.9 })

  const fx = createFx(scene, preset.particles ?? 1)
  const shadows = preset.shadows
  const env = buildEnvironment(scene, { shadows })
  const pizzeria = buildPizzeria(scene, fx, { shadows, lights: shadows })
  const plaza = buildPlaza(scene, fx, { shadows, lights: shadows, chestLeft })
  const traffic = createTraffic(scene)
  const npcs = createNpcs(scene, fx, traffic, pizzeria)

  // Ambient: fireflies drifting over the grass and plaza, dust motes in the lamp light.
  const { yard } = LOBBY
  fx.every(9, (f) =>
    f.glow.emit({
      pos: [f.rnd(yard.xMin + 3, yard.xMax - 3), f.rnd(0.6, 3), f.rnd(yard.zMin + 3, yard.zMax - 3)],
      vel: [f.rnd(-0.3, 0.3), f.rnd(-0.1, 0.2), f.rnd(-0.3, 0.3)],
      life: f.rnd(4, 8),
      size: f.rnd(0.12, 0.22),
      color: '#d4ff6a',
      twinkle: 3,
      wander: 2.2,
      alpha: 0.9,
    }),
  )
  fx.every(14, (f) => {
    const l = env.lamps[Math.floor(Math.random() * env.lamps.length)]
    if (!l) return
    const dir = l[0] < 0 ? 1 : -1
    f.glow.emit({
      pos: [l[0] + dir * f.rnd(1.2, 3.8), f.rnd(0.5, 6.5), l[1] + f.rnd(-1.8, 1.8)],
      vel: [f.rnd(-0.1, 0.1), f.rnd(-0.05, 0.12), f.rnd(-0.1, 0.1)],
      life: f.rnd(3, 6),
      size: 0.07,
      color: '#ffe9bd',
      twinkle: 4,
      wander: 0.6,
      alpha: 0.7,
    })
  })

  return {
    fx,
    env,
    pizzeria,
    plaza,
    traffic,
    npcs,
    update(dt, t, player, camera, renderer, events) {
      traffic.update(dt, t, { x: player.x, y: player.y, z: player.z })
      npcs.update(dt, t)
      pizzeria.update(dt, t, player, events)
      plaza.update(dt, t)
      fx.update(dt, camera, renderer)
    },
  }
}
