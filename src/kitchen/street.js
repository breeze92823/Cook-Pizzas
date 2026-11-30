import { KITCHEN } from '../config.js'
import { sfx } from '../audio.js'
import { car } from './props.js'

// Street traffic in front of the pizzeria: cars loop along two lanes (eastbound near, westbound
// far), wheels spinning. A car with the player ahead in its lane brakes to a stop and honks.
const COLORS = ['#d8342c', '#f4f4f4', '#2f6fd0', '#3b3f46', '#e0b030', '#4fae5a']
const SPAN = 95

export function createStreet(root) {
  const S = KITCHEN.outside
  const cars = []
  for (let i = 0; i < S.cars; i++) {
    const c = car(COLORS[i % COLORS.length])
    const dir = i % 2 ? -1 : 1
    c.group.rotation.y = dir > 0 ? 0 : Math.PI
    root.add(c.group)
    cars.push({ ...c, dir, lane: dir > 0 ? S.lanes[0] : S.lanes[1], x: -SPAN + ((i * 2 * SPAN) / S.cars + i * 13) % (2 * SPAN), v: S.carSpeed, honked: 0 })
  }
  return {
    update(dt, feet) {
      for (const c of cars) {
        // anything ahead in this lane? (the player, or the car in front)
        let gap = Infinity
        if (Math.abs(feet.z - c.lane) < 1.7) {
          const d = (feet.x - c.x) * c.dir
          if (d > 0) gap = d - 2.4
        }
        for (const o of cars) {
          if (o === c || o.lane !== c.lane) continue
          const d = (o.x - c.x) * c.dir
          if (d > 0) gap = Math.min(gap, d - 5)
        }
        const want = gap < 1 ? 0 : gap < 9 ? (S.carSpeed * (gap - 1)) / 8 : S.carSpeed
        c.v += Math.sign(want - c.v) * Math.min(Math.abs(want - c.v), (want < c.v ? 16 : 5) * dt)
        c.honked = Math.max(0, c.honked - dt)
        if (gap < 6 && Math.abs(feet.z - c.lane) < 1.7 && c.honked <= 0) {
          c.honked = 3
          sfx.honk(0, 0.5, c.dir > 0 ? 1 : 0.9)
        }
        c.x += c.v * c.dir * dt
        if (c.x * c.dir > SPAN) c.x = -SPAN * c.dir
        c.group.position.set(c.x, -0.12, c.lane)
        for (const w of c.wheels) w.rotation.z -= (c.v * dt) / 0.36
      }
    },
  }
}
