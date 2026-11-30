import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { bake } from '../bake.js'
import { LOBBY } from '../config.js'
import { neon, put, solidBox, solidPole, std } from '../propkit.js'
import { paintPlanks } from '../textures.js'
import { boxGeo, clockIcon, gemIcon, glowMat, paintBeam, paintHazard, paintSoftGlow, pillSign, SCHEMES, tex } from './kit.js'

// The three kiosks show the first three LEADERBOARDS (config.js): real Bloxity top 10s, fed by
// main.js setBoard(i, rows). Offline / signed out they show just your own score.
const TITLES = ['PIZZAS SOLD', 'BEST NIGHT', 'REBIRTHS']
const SUBTITLES = ['THIS WEEK', 'ALL TIME', 'ALL TIME']

function paintBoard(title, accent, seed, sub = '') {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  let rows = []
  // next: [{ name, value, me }] (top first), or undefined to redraw the last rows
  const draw = (next) => {
    if (Array.isArray(next)) rows = next.slice(0, 10)
    const x = c.getContext('2d')
    x.fillStyle = '#0c1226'
    x.fillRect(0, 0, 512, 1024)
    const hg = x.createLinearGradient(0, 0, 0, 120)
    hg.addColorStop(0, '#2b3a78')
    hg.addColorStop(1, '#141c44')
    x.fillStyle = hg
    x.fillRect(0, 0, 512, 120)
    x.fillStyle = accent
    x.fillRect(0, 112, 512, 8)
    x.font = '700 58px Fredoka, "Arial Black", sans-serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineJoin = 'round'
    x.lineWidth = 10
    x.strokeStyle = '#0b1230'
    x.strokeText(title, 256, 52)
    x.fillStyle = '#fff'
    x.fillText(title, 256, 52)
    x.font = '600 24px Fredoka, sans-serif'
    x.lineWidth = 6
    x.strokeText(sub, 256, 96)
    x.fillStyle = accent
    x.fillText(sub, 256, 96)
    if (!rows.length) {
      x.font = '600 34px Fredoka, sans-serif'
      x.fillStyle = 'rgba(255,255,255,0.7)'
      x.fillText('Play to get on the board!', 256, 520)
    }
    for (let i = 0; i < rows.length; i++) {
      const y = 140 + i * 88
      const g = x.createLinearGradient(0, y, 512, y)
      if (rows[i].me) {
        g.addColorStop(0, '#2fae3a')
        g.addColorStop(1, '#52d65a')
      } else if (i < 3) {
        g.addColorStop(0, '#ff9a2b')
        g.addColorStop(1, '#ffb54a')
      } else {
        g.addColorStop(0, '#1f55d8')
        g.addColorStop(1, '#2a7bff')
      }
      x.fillStyle = g
      x.beginPath()
      x.roundRect(14, y, 484, 76, 14)
      x.fill()
      x.fillStyle = 'rgba(255,255,255,0.16)'
      x.beginPath()
      x.roundRect(18, y + 3, 476, 28, 12)
      x.fill()
      x.font = '700 40px Fredoka, sans-serif'
      x.textAlign = 'left'
      x.lineWidth = 7
      x.strokeStyle = 'rgba(8,14,50,0.9)'
      const rank = rows[i].rank ?? i + 1
      x.strokeText(`${rank}`, 30, y + 40)
      x.fillStyle = '#fff'
      x.fillText(`${rank}`, 30, y + 40)
      x.fillStyle = ['#ffd24a', '#7ee8ff', '#ff8fd0', '#9dff8a'][(i + seed) % 4]
      x.beginPath()
      x.arc(104, y + 38, 24, 0, 7)
      x.fill()
      x.fillStyle = 'rgba(0,0,0,0.25)'
      x.beginPath()
      x.arc(104, y + 46, 18, 0, 7)
      x.fill()
      x.font = '600 32px Fredoka, sans-serif'
      x.fillStyle = '#fff'
      let name = String(rows[i].name || 'Player')
      while (name.length > 3 && x.measureText(name).width > 250) name = name.slice(0, -2)
      if (name !== String(rows[i].name || 'Player')) name += '…'
      x.strokeText(name, 142, y + 40)
      x.fillText(name, 142, y + 40)
      x.textAlign = 'right'
      const v = Math.floor(rows[i].value) || 0
      const val = v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v > 9999 ? `${(v / 1000).toFixed(1)}K` : `${v}`
      x.strokeText(val, 486, y + 40)
      x.fillText(val, 486, y + 40)
    }
    t.needsUpdate = true
  }
  draw()
  document.fonts?.load?.('700 40px Fredoka').then(() => draw()).catch(() => {})
  return { tex: t, draw }
}

function ringTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')
  const g = x.createRadialGradient(128, 128, 60, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,255,255,0.05)')
  g.addColorStop(0.55, 'rgba(255,255,255,0.35)')
  g.addColorStop(0.72, 'rgba(255,255,255,1)')
  g.addColorStop(0.86, 'rgba(255,255,255,0.25)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 256, 256)
  return c
}

// chestLeft(): seconds until the Lucky Chest is free again (progress.js); null = a 5 min local timer.
export function buildPlaza(scene, fx, { shadows = true, lights = true, chestLeft = null } = {}) {
  const root = new Group()
  scene.add(root)

  // --- Leaderboard kiosks -------------------------------------------------------------
  const hazard = tex(paintHazard(), { srgb: true })
  const hazardMat = new MeshStandardMaterial({ map: hazard, roughness: 0.7 })
  const metal = std('#222735', { roughness: 0.45, metalness: 0.65 })
  const kiosks = []
  LOBBY.boards.z.forEach((z, i) => {
    const g = new Group()
    g.position.set(LOBBY.boards.x, 0.04, z)
    g.rotation.y = Math.PI / 2
    const accent = LOBBY.boards.colors[i]
    put(g, boxGeo(3.6, 0.5, 1.6, 1.2), hazardMat, 0, 0.25, 0)
    put(g, new BoxGeometry(3.3, 5.8, 0.8), metal, 0, 3.15, -0.2)
    for (const s of [-1, 1]) put(g, new BoxGeometry(0.22, 5.6, 1.2), metal, s * 1.7, 3.1, 0.05)
    put(g, new BoxGeometry(3.7, 0.28, 1.35), metal, 0, 6.15, 0)
    put(g, new BoxGeometry(3.1, 0.2, 0.5), neon(accent, 3.2), 0, 6.42, 0.1, false)
    const board = paintBoard(TITLES[i], accent, 3 + i * 7, SUBTITLES[i])
    const screen = new Mesh(
      new PlaneGeometry(2.9, 5.2),
      new MeshStandardMaterial({ map: board.tex, emissiveMap: board.tex, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    )
    screen.position.set(0, 3.15, 0.21)
    g.add(screen)
    // glass scan line sweeping down the screen
    const scan = new Mesh(new PlaneGeometry(2.9, 0.5), glowMat(tex(paintBeam(8, 64), { srgb: true }), '#9ec8ff', 0.22, 4))
    scan.position.set(0, 3.15, 0.23)
    scan.renderOrder = 4
    g.add(scan)
    root.add(g)
    solidBox(0.7, 3.2, 1.9, LOBBY.boards.x, 3.2, z)
    kiosks.push({ g, scan, board, k: 0, accent })
    const glowSpot = new Mesh(new PlaneGeometry(5.5, 5.5).rotateX(-Math.PI / 2), glowMat(tex(paintSoftGlow(), { srgb: true }), accent, 0.22, 2))
    glowSpot.position.set(LOBBY.boards.x + 2.4, 0.052, z)
    root.add(glowSpot)
  })

  // --- Lucky chest ------------------------------------------------------------------------
  const C = LOBBY.chest
  const chest = new Group()
  chest.position.set(C.x, 0, C.z)
  root.add(chest)
  const pedestal = new Mesh(new CylinderGeometry(2.1, 2.3, 0.3, 28), std('#1e2230', { roughness: 0.4, metalness: 0.7 }))
  pedestal.position.y = 0.19
  pedestal.receiveShadow = true
  chest.add(pedestal)
  const ring = new Mesh(new PlaneGeometry(6, 6).rotateX(-Math.PI / 2), glowMat(tex(ringTexture(), { srgb: true }), '#ffffff', 1, 3))
  ring.position.y = 0.36
  ring.renderOrder = 3
  chest.add(ring)
  const ring2 = new Mesh(new PlaneGeometry(9, 9).rotateX(-Math.PI / 2), glowMat(tex(paintSoftGlow(), { srgb: true }), '#cfe0ff', 0.4, 2))
  ring2.position.y = 0.06
  ring2.renderOrder = 2
  chest.add(ring2)
  const shaft = new Mesh(new CylinderGeometry(1.0, 2.0, 7, 24, 1, true), glowMat(tex(paintBeam(), { srgb: true }), '#fff3c0', 0.13, 1))
  shaft.position.y = 3.5
  shaft.renderOrder = 3
  chest.add(shaft)

  const body = new Group()
  body.position.y = 1.65
  chest.add(body)
  const planks = paintPlanks(256, 5, 21)
  const woodTex = tex(planks.color, { srgb: true })
  const wood = new MeshStandardMaterial({ map: woodTex, color: '#c47a35', roughness: 0.65 })
  const gold = std('#ffcc33', { roughness: 0.28, metalness: 0.85, emissive: '#7a4a00', emissiveIntensity: 0.25 })
  put(body, new BoxGeometry(2.8, 1.3, 1.8), wood, 0, 0, 0)
  for (const x of [-1.15, 0, 1.15]) put(body, new BoxGeometry(0.22, 1.36, 1.86), gold, x, 0, 0)
  put(body, new BoxGeometry(2.86, 0.18, 1.86), gold, 0, -0.62, 0)
  const inside = new Mesh(new PlaneGeometry(2.5, 1.5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffe9a0', toneMapped: false }))
  inside.position.set(0, 0.64, 0)
  body.add(inside)
  const hinge = new Group()
  hinge.position.set(0, 0.65, -0.9) // back top edge
  body.add(hinge)
  // Lid: a half cylinder (axis along X, arc on top) hinged on the back edge, plus a dark underside.
  const lidMesh = new Mesh(new CylinderGeometry(0.9, 0.9, 2.8, 20, 1, false, 0, Math.PI), wood)
  lidMesh.rotation.z = Math.PI / 2
  lidMesh.position.set(0, 0, 0.9)
  lidMesh.castShadow = shadows
  hinge.add(lidMesh)
  const underside = new Mesh(new PlaneGeometry(2.76, 1.78).rotateX(Math.PI / 2), std('#5a3216', { roughness: 0.9 }))
  underside.position.set(0, -0.01, 0.9)
  hinge.add(underside)
  for (const x of [-1.15, 0, 1.15]) {
    const band = new Mesh(new CylinderGeometry(0.95, 0.95, 0.22, 20, 1, true, 0, Math.PI), gold)
    band.rotation.z = Math.PI / 2
    band.position.set(x, 0, 0.9)
    hinge.add(band)
  }
  const lock = put(body, new BoxGeometry(0.42, 0.5, 0.14), gold, 0, 0.55, 0.96)
  lock.castShadow = false
  put(body, new SphereGeometry(0.07, 8, 6), std('#2a1a05'), 0, 0.5, 1.04, false)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(body, new SphereGeometry(0.13, 8, 6), gold, sx * 1.4, -0.6, sz * 0.9)
  const chestLight = lights ? new PointLight('#fff0c8', 9, 14, 1.8) : null
  if (chestLight) {
    chestLight.position.set(0, 1.9, 1.2)
    chest.add(chestLight)
  }

  const sign = pillSign('LUCKY CHEST', SCHEMES.purple, { width: 4.8, aspect: 0.3, icon: gemIcon })
  sign.sprite.position.set(0, 4.55, 0)
  sign.sprite.renderOrder = 8
  chest.add(sign.sprite)
  const ready = pillSign('FREE CHEST READY!', SCHEMES.green, { width: 4.1, aspect: 0.22, icon: clockIcon })
  ready.sprite.position.set(0.1, 3.85, 0)
  ready.sprite.renderOrder = 8
  chest.add(ready.sprite)

  const cpos = [C.x, 2.2, C.z]
  fx.every(14, (f) => f.glow.emit({ pos: [cpos[0] + f.rnd(-1.4, 1.4), 1.4 + f.rnd(0, 1), cpos[2] + f.rnd(-1, 1)], vel: [f.rnd(-0.3, 0.3), f.rnd(0.8, 2.2), f.rnd(-0.3, 0.3)], life: f.rnd(1, 1.9), size: f.rnd(0.2, 0.5), color: Math.random() < 0.6 ? '#ffe27a' : '#ffffff', shape: f.SPARK, twinkle: 10, gravity: -0.4 }))
  fx.every(5, (f) => {
    const a = Math.random() * Math.PI * 2
    f.glow.emit({ pos: [cpos[0] + Math.cos(a) * 2.1, 0.5, cpos[2] + Math.sin(a) * 2.1], vel: [Math.cos(a + 1.57) * 0.9, f.rnd(0.5, 1.4), Math.sin(a + 1.57) * 0.9], life: f.rnd(1.6, 2.6), size: 0.18, color: '#bfd6ff', twinkle: 6 })
  })

  // --- Classes post + mailbox ---------------------------------------------------------------
  const K = LOBBY.classes
  const post = new Group()
  post.position.set(K.x + 2.6, 0.04, K.z + 1.2)
  put(post, new CylinderGeometry(0.1, 0.12, 1.5, 8), std('#2a2f3a'), 0, 0.75, 0)
  put(post, new BoxGeometry(0.7, 0.55, 1.1), std('#d8222a', { roughness: 0.4, metalness: 0.2 }), 0, 1.7, 0)
  put(post, new BoxGeometry(0.1, 0.4, 0.14), std('#ffd23a'), 0.42, 2.0, 0.2)
  root.add(bake(post, shadows))
  solidPole(0.35, 2, K.x + 2.6, K.z + 1.2)
  const classesSign = pillSign('CLASSES', { top: '#00000000', bottom: '#00000000', border: '#00000000', text: '#ffcf3a', stroke: '#8a4a00' }, { width: 4.2, aspect: 0.26 })
  classesSign.sprite.position.set(K.x, 4.3, K.z)
  classesSign.sprite.renderOrder = 8
  root.add(classesSign.sprite)

  // --- Per-frame ------------------------------------------------------------------------------
  const chestState = { lid: 0.25, target: 0.25, pop: 0, ready: !chestLeft || chestLeft() <= 0, cooldown: chestLeft ? chestLeft() : 0, nextBurst: 3 }
  return {
    chestPos: { x: C.x, z: C.z },
    classesPos: { x: K.x, z: K.z },
    chestReady: () => chestState.ready,
    // E on the chest: pops open in a shower of sparkles. Returns false while it recharges.
    openChest() {
      if (!chestState.ready) return false
      chestState.ready = false
      chestState.cooldown = chestLeft ? chestLeft() : 300
      chestState.pop = 1
      chestState.target = 1.15
      fx.burst(cpos[0], 2.3, cpos[2], { n: 46, speed: [3, 9], up: 4, life: [0.7, 1.5], size: [0.25, 0.6], colors: ['#ffe27a', '#ffffff', '#c58bff', '#7ee8ff'], gravity: -8, drag: 0.8 })
      fx.burst(cpos[0], 2.2, cpos[2], { n: 24, speed: [2, 5], life: [0.5, 0.8], size: [0.4, 0.8], color: '#fff3c0', shape: 0, ring: true, gravity: 0, drag: 2 })
      return true
    },
    update(dt, t) {
      // chest float + slow turn, lid breathing, periodic sparkle pop
      body.position.y = 1.65 + Math.sin(t * 1.8) * 0.18
      body.rotation.y = Math.sin(t * 0.5) * 0.35
      ring.rotation.y = t * 0.4
      ring.material.opacity = 0.75 + Math.sin(t * 2) * 0.25
      shaft.rotation.y = -t * 0.3
      if (chestState.ready) {
        chestState.nextBurst -= dt
        chestState.target = 0.28 + Math.max(0, Math.sin(t * 1.4)) * 0.22
        if (chestState.nextBurst <= 0) {
          chestState.nextBurst = 4 + Math.random() * 2
          fx.burst(cpos[0], 2.4, cpos[2], { n: 14, speed: [1, 3.5], up: 2, life: [0.6, 1.2], size: [0.2, 0.45], color: '#ffe9a0', gravity: -2, drag: 1 })
        }
      } else {
        chestState.cooldown = chestLeft ? chestLeft() : chestState.cooldown - dt
        if (chestState.pop <= 0) chestState.target = 0.12
        const s = Math.max(0, Math.ceil(chestState.cooldown))
        const hms = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
        if (chestState.shown !== hms) {
          chestState.shown = hms
          ready.set(`Next chest ${hms}`, SCHEMES.cyan)
        }
        if (chestState.cooldown <= 0) {
          chestState.ready = true
          chestState.shown = ''
          ready.set('FREE CHEST READY!', SCHEMES.green)
        }
      }
      chestState.pop = Math.max(0, chestState.pop - dt / 8)
      if (chestLeft && chestState.ready && chestLeft() > 0) chestState.ready = false // opened (or loaded) elsewhere
      chestState.lid += (chestState.target - chestState.lid) * (1 - Math.exp(-10 * dt))
      hinge.rotation.x = -chestState.lid
      inside.material.color.setScalar(0.9 + Math.sin(t * 6) * 0.1).multiplyScalar(chestState.ready ? 2 : 0.4)
      for (const k of kiosks) {
        k.scan.position.y = 0.55 + ((t * 0.6 + k.g.position.z * 0.1) % 1) * 5.1
        k.scan.material.opacity = 0.18
      }
    },
    // Repaints kiosk i (0..2) with [{ name, value, me, rank? }].
    setBoard(i, rows) {
      kiosks[i]?.board.draw(rows)
    },
  }
}
