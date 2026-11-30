import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CHARACTER_COLORS, KITCHEN } from '../config.js'
import { sfx } from '../audio.js'

// Anomalies: customers that are not quite customers (glowing red eyes, a too-wide grin, grey skin,
// twitching). The shotgun (hotbar slot 1, free, unlocked by the anomaly tutorial) "catches" them; a
// real customer you shoot gets knocked out cold (index.js: carry them to the Golden Mixer), and an
// anomaly left too long (or handed a pizza) jumpscares you and steals $.

// --- Anomaly look -------------------------------------------------------------------------------------
const eyeGeo = new SphereGeometry(1, 12, 8)
const eyeMat = new MeshBasicMaterial({ color: '#ff1a1a', toneMapped: false, fog: false })
const coreMat = new MeshBasicMaterial({ color: '#fff0c0', toneMapped: false, fog: false })
const grinMat = new MeshStandardMaterial({ color: '#0b0204', roughness: 0.9 })
const toothMat = new MeshStandardMaterial({ color: '#f2ecd6', roughness: 0.4 })
let grinGeo = null
let teethGeo = null
function grinGeos() {
  if (grinGeo) return
  // a long thin crescent
  grinGeo = new TorusGeometry(0.06, 0.012, 6, 20, Math.PI)
  grinGeo.rotateZ(Math.PI)
  grinGeo.scale(1, 0.55, 0.4)
  const teeth = []
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + 0.25 + (i / 8) * (Math.PI - 0.5)
    const g = new BoxGeometry(0.008, 0.014, 0.006)
    g.translate(Math.cos(a) * 0.06, Math.sin(a) * 0.06 * 0.55 + 0.004, 0.004)
    teeth.push(g)
  }
  teethGeo = mergeGeometries(teeth)
}

// Glowing eyes, a crescent grin full of teeth and grey skin on a customer (human.js).
export function makeAnomalous(char) {
  const neck = char.nodes?.Neck1
  const f = char.userData.face
  if (!neck || !f) return null
  grinGeos()
  const HY = char.userData.headY
  f.hideEyes = true
  f.eyes.visible = false
  f.smile.visible = false
  f.mood = 'evil'
  char.userData.body.color.set('#b4bfb8') // a sickly grey cast over everything
  const eyes = []
  for (const s of [-1, 1]) {
    const e = new Mesh(eyeGeo, eyeMat)
    e.scale.set(0.02, 0.026, 0.01)
    e.position.set(s * 0.042, HY + 0.015, 0.11)
    neck.add(e)
    const c = new Mesh(eyeGeo, coreMat)
    c.scale.setScalar(0.45)
    c.position.z = 0.5
    e.add(c)
    eyes.push(e)
  }
  const grin = new Mesh(grinGeo, grinMat)
  grin.position.set(0, HY - 0.035, 0.112)
  neck.add(grin)
  const teeth = new Mesh(teethGeo, toothMat)
  teeth.position.copy(grin.position)
  neck.add(teeth)
  return { neck, eyes, grin }
}

// --- Muzzle flash texture -----------------------------------------------------------------------------
function flashTexture(star) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,240,1)')
  g.addColorStop(0.25, 'rgba(255,220,120,0.95)')
  g.addColorStop(0.6, 'rgba(255,120,30,0.5)')
  g.addColorStop(1, 'rgba(255,60,0,0)')
  if (star) {
    x.translate(64, 64)
    for (let i = 0; i < 7; i++) {
      x.rotate((Math.PI * 2) / 7)
      x.beginPath()
      x.moveTo(-9, 0)
      x.lineTo(0, -62 + (i % 2) * 18)
      x.lineTo(9, 0)
      x.fillStyle = g
      x.fill()
    }
    x.setTransform(1, 0, 0, 1, 0, 0)
    x.fillStyle = g
    x.beginPath()
    x.arc(64, 64, 34, 0, Math.PI * 2)
    x.fill()
  } else {
    // a flame tongue along the barrel axis (long side = canvas y)
    x.fillStyle = g
    x.save()
    x.translate(64, 64)
    x.scale(0.4, 1)
    x.beginPath()
    x.arc(0, 0, 64, 0, Math.PI * 2)
    x.fill()
    x.restore()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// --- Shotgun ------------------------------------------------------------------------------------------
function shotgunModel() {
  const metal = new MeshStandardMaterial({ color: '#3b3e44', metalness: 0.85, roughness: 0.3 })
  const dark = new MeshStandardMaterial({ color: '#17181b', metalness: 0.7, roughness: 0.42 })
  const wood = new MeshStandardMaterial({ color: '#8a4a22', roughness: 0.38, metalness: 0.05 })
  const woodD = new MeshStandardMaterial({ color: '#5e2f14', roughness: 0.5 })
  const rubber = new MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9 })
  const brass = new MeshStandardMaterial({ color: '#d8b24a', metalness: 0.9, roughness: 0.25 })
  const red = new MeshStandardMaterial({ color: '#c0261e', roughness: 0.5 })
  const g = new Group()
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    parent.add(m)
    return m
  }
  const H = Math.PI / 2
  // stock: comb, wrist, butt + rubber recoil pad, a sling swivel
  add(new BoxGeometry(0.07, 0.11, 0.3), wood, 0, -0.04, 0.24, -0.18)
  add(new BoxGeometry(0.064, 0.03, 0.26), woodD, 0, 0.012, 0.23, -0.1)
  add(new BoxGeometry(0.074, 0.14, 0.03), rubber, 0, -0.075, 0.395, -0.18)
  add(new TorusGeometry(0.014, 0.003, 6, 12), metal, 0, -0.105, 0.3, 0, H, 0)
  add(new BoxGeometry(0.06, 0.07, 0.11), wood, 0, -0.045, 0.06, 0.25) // pistol grip
  for (let i = 0; i < 4; i++) add(new BoxGeometry(0.062, 0.004, 0.06), woodD, 0, -0.03 - i * 0.014, 0.075, 0.25) // checkering
  // receiver with ejection port, bolt, screws, trigger + guard
  add(new BoxGeometry(0.072, 0.098, 0.27), metal, 0, 0, -0.12)
  add(new BoxGeometry(0.004, 0.04, 0.09), dark, 0.037, 0.012, -0.12) // ejection port
  const bolt = add(new BoxGeometry(0.006, 0.03, 0.05), new MeshStandardMaterial({ color: '#c9ccd2', metalness: 0.95, roughness: 0.2 }), 0.038, 0.012, -0.1)
  for (const z of [-0.2, -0.04]) for (const s of [-1, 1]) add(new CylinderGeometry(0.007, 0.007, 0.004, 10), dark, s * 0.037, -0.025, z, 0, 0, H)
  add(new TorusGeometry(0.032, 0.006, 6, 14, Math.PI), metal, 0, -0.055, -0.02, 0, H, Math.PI)
  add(new BoxGeometry(0.008, 0.035, 0.01), dark, 0, -0.065, -0.02, 0.3)
  // barrel, vent rib, bead sight, magazine tube + cap, barrel band
  add(new CylinderGeometry(0.022, 0.022, 0.64, 14), dark, 0, 0.025, -0.56, H)
  add(new CylinderGeometry(0.025, 0.025, 0.02, 14), metal, 0, 0.025, -0.87, H) // muzzle crown
  add(new BoxGeometry(0.014, 0.008, 0.6), metal, 0, 0.051, -0.56)
  for (let i = 0; i < 10; i++) add(new BoxGeometry(0.006, 0.012, 0.012), metal, 0, 0.043, -0.3 - i * 0.058)
  add(new SphereGeometry(0.006, 8, 6), brass, 0, 0.06, -0.86)
  add(new CylinderGeometry(0.019, 0.019, 0.48, 12), metal, 0, -0.028, -0.47, H)
  add(new CylinderGeometry(0.022, 0.022, 0.03, 12), dark, 0, -0.028, -0.72, H)
  add(new BoxGeometry(0.03, 0.07, 0.02), dark, 0, 0, -0.7)
  // pump: grooved fore-end
  const pump = add(new CylinderGeometry(0.037, 0.037, 0.18, 14), wood, 0, -0.028, -0.5, H)
  for (let i = 0; i < 6; i++) add(new TorusGeometry(0.037, 0.004, 6, 16), woodD, 0, -0.065 + i * 0.026, 0, H, 0, 0, pump)
  // shell holder on the side with spare shells
  add(new BoxGeometry(0.008, 0.05, 0.11), rubber, -0.04, 0.0, -0.13)
  for (let i = 0; i < 3; i++) {
    add(new CylinderGeometry(0.0105, 0.0105, 0.05, 10), red, -0.048, 0.0, -0.16 + i * 0.03)
    add(new CylinderGeometry(0.011, 0.011, 0.012, 10), brass, -0.048, -0.025, -0.16 + i * 0.03)
  }
  const muzzle = new Object3D()
  muzzle.position.set(0, 0.025, -0.89)
  g.add(muzzle)
  const port = new Object3D()
  port.position.set(0.045, 0.012, -0.12)
  g.add(port)
  // gloved hands: grip hand with wrapped fingers, pump hand riding the fore-end
  const skin = new MeshStandardMaterial({ color: CHARACTER_COLORS.skin, roughness: 0.65 })
  const glove = new MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.8 })
  const sleeve = new MeshStandardMaterial({ color: '#f3f0ea', roughness: 0.75 })
  const cuff = new MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.8 })
  const handGeo = new BoxGeometry(0.1, 0.09, 0.11)
  const fingerGeo = new CylinderGeometry(0.014, 0.014, 0.085, 8)
  const gripHand = add(handGeo, glove, 0.02, -0.07, 0.06, 0.25)
  for (let i = 0; i < 3; i++) add(fingerGeo, glove, -0.012, -0.055 - i * 0.022, 0.035, 0, 0, H, g)
  add(new BoxGeometry(0.12, 0.12, 0.04), cuff, 0.04, -0.09, 0.16, 0.25)
  add(new BoxGeometry(0.11, 0.11, 0.05), skin, 0.04, -0.09, 0.13, 0.25)
  const gripArm = add(new BoxGeometry(0.14, 0.14, 0.4), sleeve, 0.05, -0.11, 0.36, 0.25)
  const pumpHand = add(handGeo, glove, -0.01, 0, 0.06, -H, 0, 0, pump)
  for (let i = 0; i < 3; i++) add(fingerGeo, glove, -0.05, 0.03 - i * 0.025, 0.03, H, 0, 0, pump)
  add(new BoxGeometry(0.12, 0.13, 0.5), sleeve, -0.07, 0.25, 0.1, -H + 0.3, 0.2, 0, pump)
  g.traverse((o) => o.isMesh && (o.castShadow = false))
  void gripHand
  void gripArm
  void pumpHand
  return { g, pump, muzzle, port, bolt, pumpZ: pump.position.z, boltZ: bolt.position.z }
}

// A spent shell (red hull + brass head), pooled in the world.
function shellGeo() {
  const hull = new CylinderGeometry(0.011, 0.011, 0.05, 10)
  hull.rotateX(Math.PI / 2)
  const head = new CylinderGeometry(0.0118, 0.0118, 0.012, 10)
  head.rotateX(Math.PI / 2)
  head.translate(0, 0, 0.028)
  return [hull, head]
}

// The first-person shotgun on the camera: raise / lower, heavy recoil, pump action with a shell
// flying out, muzzle flash (3 crossed cards + a real light), barrel smoke, walk sway.
export function createGun(camera, scene, fx) {
  const { g, pump, muzzle, port, bolt, pumpZ, boltZ } = shotgunModel()
  const rig = new Group()
  const holder = new Group() // recoil lives on the holder, sway/raise on the rig
  holder.add(g)
  rig.add(holder)
  rig.visible = false
  camera.add(rig)

  // muzzle flash
  const starMat = new MeshBasicMaterial({ map: flashTexture(true), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide })
  const tongueMat = new MeshBasicMaterial({ map: flashTexture(false), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide })
  const flash = new Group()
  const star = new Mesh(new PlaneGeometry(0.42, 0.42), starMat)
  flash.add(star)
  for (const rz of [0, Math.PI / 2]) {
    const t = new Mesh(new PlaneGeometry(0.2, 0.7), tongueMat)
    t.rotation.set(-Math.PI / 2, 0, rz)
    t.position.z = -0.3
    flash.add(t)
  }
  flash.position.copy(muzzle.position)
  flash.visible = false
  g.add(flash)
  const light = new PointLight('#ffb04a', 0, 9, 1.6)
  light.position.set(0, 0.05, -1.0)
  g.add(light)
  let flashT = 0

  // shells
  const [hullG, headG] = shellGeo()
  const hullM = new MeshStandardMaterial({ color: '#c0261e', roughness: 0.5 })
  const headM = new MeshStandardMaterial({ color: '#d8b24a', metalness: 0.9, roughness: 0.25 })
  const shells = []
  for (let i = 0; i < 6; i++) {
    const s = new Group()
    s.add(new Mesh(hullG, hullM), new Mesh(headG, headM))
    s.visible = false
    s.scale.setScalar(1.6)
    scene.add(s)
    shells.push({ s, v: new Vector3(), spin: new Vector3(), life: 0, bounced: 0 })
  }
  let shellI = 0
  const tv = new Vector3()
  const right = new Vector3()
  function eject() {
    const sh = shells[shellI++ % shells.length]
    port.getWorldPosition(sh.s.position)
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    tv.setFromMatrixColumn(camera.matrixWorld, 1)
    sh.v.copy(right).multiplyScalar(2.2 + Math.random()).addScaledVector(tv, 2.2 + Math.random() * 0.8)
    sh.spin.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 20 + Math.random() * 20)
    sh.s.quaternion.copy(camera.quaternion)
    sh.s.visible = true
    sh.life = 6
    sh.bounced = 0
  }

  const HOME = { x: 0.3, y: -0.3, z: -0.62 }
  let out = 0 // 0 lowered .. 1 raised
  let want = 0
  let kick = 0
  let roll = 0
  let cool = 0
  let pumpT = -1
  let pumped = false
  let smokeT = 0
  const wp = new Vector3()
  return {
    muzzle,
    get busy() {
      return cool > 0
    },
    get out() {
      return out
    },
    setOut(on) {
      want = on ? 1 : 0
      if (on) rig.visible = true
    },
    // Returns false while the pump is still cycling.
    fire() {
      if (out < 0.85 || cool > 0) return false
      cool = KITCHEN.anomaly.fireCooldown
      kick = 1
      roll = (Math.random() - 0.5) * 0.5
      pumpT = 0
      pumped = false
      flashT = 0.06
      smokeT = 0.9
      flash.visible = true
      star.rotation.z = Math.random() * Math.PI
      flash.scale.setScalar(0.85 + Math.random() * 0.4)
      light.intensity = 9
      return true
    },
    // onPump fires once per shot, when the pump is racked.
    update(dt, t, speed, onPump) {
      out += (want - out) * Math.min(1, dt * 12)
      if (want === 0 && out < 0.02) rig.visible = false
      cool = Math.max(0, cool - dt)
      kick = Math.max(0, kick - dt * 5)
      const k = kick * kick * (3 - 2 * kick)
      const sway = Math.min(1, speed / 6)
      rig.position.set(HOME.x + Math.sin(t * 4.5) * 0.014 * sway, HOME.y - (1 - out) * 0.55 + Math.abs(Math.sin(t * 9)) * 0.014 * sway, HOME.z)
      rig.rotation.set(-(1 - out) * 0.6, 0.06, Math.sin(t * 4.5) * 0.01 * sway)
      holder.position.set(k * 0.02, k * 0.035, k * 0.17)
      holder.rotation.set(k * 0.42, roll * k * 0.3, roll * k)
      // flash
      if (flashT > 0) {
        flashT -= dt
        const f = Math.max(0, flashT / 0.06)
        flash.scale.multiplyScalar(1 + dt * 6)
        starMat.opacity = tongueMat.opacity = f
        light.intensity = 9 * f
        if (flashT <= 0) {
          flash.visible = false
          light.intensity = 0
        }
      }
      // barrel smoke curling off after the shot
      if (smokeT > 0 && fx) {
        smokeT -= dt
        if (Math.random() < dt * 40 * smokeT) {
          muzzle.getWorldPosition(wp)
          fx.soft.emit({ pos: [wp.x, wp.y, wp.z], vel: [fx.rnd(-0.1, 0.1), 0.35 + fx.rnd(0, 0.25), fx.rnd(-0.1, 0.1)], life: 1.1, size: 0.05, grow: 4, color: '#d8d8d8', alpha: 0.22 * smokeT, wander: 1.2 })
        }
      }
      // pump: back (bolt opens, shell flies), forward
      if (pumpT >= 0) {
        pumpT += dt
        const p = pumpT < 0.2 ? 0 : pumpT < 0.34 ? (pumpT - 0.2) / 0.14 : pumpT < 0.5 ? 1 - (pumpT - 0.34) / 0.16 : 0
        const e = p * p * (3 - 2 * p)
        pump.position.z = pumpZ + e * 0.12
        bolt.position.z = boltZ + e * 0.07
        holder.rotation.z += e * 0.12
        holder.rotation.x -= e * 0.05
        if (!pumped && pumpT > 0.27) {
          pumped = true
          onPump?.()
          eject()
        }
        if (pumpT > 0.56) pumpT = -1
      }
      // shells
      for (const sh of shells) {
        if (!sh.s.visible) continue
        sh.life -= dt
        if (sh.life <= 0) {
          sh.s.visible = false
          continue
        }
        sh.v.y -= 9.8 * dt
        sh.s.position.addScaledVector(sh.v, dt)
        sh.s.rotation.x += sh.spin.x * dt
        sh.s.rotation.y += sh.spin.y * dt
        sh.s.rotation.z += sh.spin.z * dt
        if (sh.s.position.y < 0.03) {
          sh.s.position.y = 0.03
          if (sh.v.y < -0.6) {
            if (sh.bounced++ < 3) sfx.shell(sh.bounced)
            sh.v.y *= -0.35
            sh.v.x *= 0.5
            sh.v.z *= 0.5
            sh.spin.multiplyScalar(0.5)
          } else {
            sh.v.set(0, 0, 0)
            sh.spin.set(0, 0, 0)
            sh.s.rotation.set(0, sh.s.rotation.y, 0)
          }
        }
      }
    },
  }
}
