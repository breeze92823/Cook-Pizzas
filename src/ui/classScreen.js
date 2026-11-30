import './classScreen.css'
import {
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
} from 'three'
import { sfx } from '../audio.js'
import { CLASS_RARITY, CLASS_SPIN, CLASSES, PLAYER_DIMS } from '../config.js'
import { buildDefaultCharacter } from '../avatar/character.js'
import { disposeAnimator, makeAnimator } from '../avatar/animator.js'
import { dressHat } from '../hats.js'
import { dressOutfit, silhouette } from '../outfits.js'
import * as progress from '../progress.js'

// The lobby Classes screen (Classes post NPC / HUD Classes button), built from the reference
// screenshots: a white tiled studio with your character in the middle, "Your Class" on the left,
// the class list (with the spin odds) on the right, SPIN / SPIN x3 / EXCLUSIVE CLASSES / Leave at
// the bottom. Spins cost Wins (never gems, see ../CLAUDE.md) and are rolled by the lobby server
// (`classSpin` -> `classSpinResult`, backend CLASS_ODDS), or locally when offline. A spin cycles
// outfits on your character, lands on the result with a rarity burst, then offers EQUIP NEW /
// KEEP. Exclusive classes are bought outright with Wins.
//
// While open, main.js draws this studio instead of the game (render(dt)) and freezes the player.

const P = progress.P
const coin = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#ffcf33" stroke="#7a4a00" stroke-width="7"/><circle cx="50" cy="50" r="30" fill="none" stroke="#e29a0a" stroke-width="6"/><path d="M33 36l9 28 8-20 8 20 9-28" fill="none" stroke="#7a4a00" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const ICONS = {
  cap: `<svg viewBox="0 0 100 80"><path d="M12 56C10 26 30 10 52 10s36 16 36 40Z" fill="#e0262b" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M48 52c18-2 40-2 48 10-18 8-44 6-60-2Z" fill="#c31820" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><path d="M40 22l14 6-10 10Z" fill="#ffd24a" stroke="#5a0a10" stroke-width="3"/><path d="M26 28c6-8 16-12 26-12" stroke="#fff" stroke-opacity=".5" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`,
  chef: `<svg viewBox="0 0 100 100"><path d="M26 58C10 56 8 30 26 28c2-14 20-20 30-10 10-10 30-4 30 12 16 4 12 28-4 28Z" fill="#fff" stroke="#2a2f45" stroke-width="5" stroke-linejoin="round"/><rect x="26" y="56" width="52" height="30" rx="5" fill="#f2f4fa" stroke="#2a2f45" stroke-width="5"/><path d="M52 62l4 9 10 1-8 6 3 10-9-6-9 6 3-10-8-6 10-1Z" fill="#ffcc33" stroke="#7a4a00" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  box: `<svg viewBox="0 0 100 100"><path d="M10 54 40 32l50 14-30 26Z" fill="#c98a48" stroke="#5a3210" stroke-width="4" stroke-linejoin="round"/><path d="M10 54v12l50 20V72Zm50 32 30-26V46L60 72Z" fill="#a86a30" stroke="#5a3210" stroke-width="4" stroke-linejoin="round"/><path d="M40 32 46 6l50 14-6 26Z" fill="#b97a3c" stroke="#5a3210" stroke-width="4" stroke-linejoin="round"/><ellipse cx="46" cy="52" rx="20" ry="9" fill="#ffcf5a" stroke="#c0661a" stroke-width="3"/><g fill="#d63a1f"><circle cx="38" cy="50" r="3.5"/><circle cx="50" cy="55" r="3.5"/><circle cx="54" cy="48" r="3"/></g></svg>`,
  fedora: `<svg viewBox="0 0 100 90"><ellipse cx="50" cy="64" rx="44" ry="14" fill="#1b1b22" stroke="#000" stroke-width="4"/><path d="M24 60c0-24 6-40 26-40s26 16 26 40Z" fill="#2a2a33" stroke="#000" stroke-width="4"/><path d="M24 52h52v8H24Z" fill="#d8202e"/><path d="M44 22c-2 10 0 20 6 30" stroke="#fff" stroke-opacity=".25" stroke-width="4" fill="none"/><path d="M62 46l12-6 4 12-12 2Z" fill="#ffcf3a" stroke="#7a4a00" stroke-width="2.5"/></svg>`,
  toque: `<svg viewBox="0 0 100 100"><path d="M26 60C8 56 10 26 28 26c2-14 20-20 28-10 10-10 30-4 30 12 16 4 12 32-4 32Z" fill="#e8222f" stroke="#5a0a10" stroke-width="5" stroke-linejoin="round"/><rect x="26" y="58" width="52" height="30" rx="5" fill="#c81e2e" stroke="#5a0a10" stroke-width="5"/><path d="M40 82l4-14 8 8 8-8 4 14Z" fill="#ffcc33" stroke="#7a4a00" stroke-width="3" stroke-linejoin="round"/></svg>`,
  ginger: `<svg viewBox="0 0 100 100"><path d="M50 6a14 14 0 0 1 12 22l22 8a8 8 0 0 1-4 14l-14-4 8 34a8 8 0 0 1-14 6l-10-20-10 20a8 8 0 0 1-14-6l8-34-14 4a8 8 0 0 1-4-14l22-8A14 14 0 0 1 50 6Z" fill="#b5692c" stroke="#5a2a08" stroke-width="4" stroke-linejoin="round"/><circle cx="45" cy="18" r="2.5" fill="#fff"/><circle cx="55" cy="18" r="2.5" fill="#fff"/><path d="M44 25q6 4 12 0" stroke="#fff" stroke-width="2.5" fill="none"/><circle cx="50" cy="42" r="3.5" fill="#2fbf46"/><circle cx="50" cy="54" r="3.5" fill="#e8282b"/></svg>`,
  penguin: `<svg viewBox="0 0 100 100"><ellipse cx="50" cy="56" rx="30" ry="38" fill="#1a1b22" stroke="#000" stroke-width="4"/><ellipse cx="50" cy="62" rx="19" ry="27" fill="#f4f4f6"/><circle cx="42" cy="34" r="5" fill="#fff"/><circle cx="58" cy="34" r="5" fill="#fff"/><circle cx="43" cy="35" r="2.5"/><circle cx="57" cy="35" r="2.5"/><path d="M44 42h12l-6 8Z" fill="#ff9a1a"/><path d="M34 92h12l-4-6Zm20 0h12l-8-6Z" fill="#ff9a1a"/></svg>`,
  anomaly: `<svg viewBox="0 0 100 100"><path d="M50 6c16 0 24 12 24 26 0 10-4 16-8 20l12 40H22l12-40c-4-4-8-10-8-20C26 18 34 6 50 6Z" fill="#08080c" stroke="#000" stroke-width="4"/><ellipse cx="41" cy="30" rx="5" ry="3" fill="#ff2236"/><ellipse cx="59" cy="30" rx="5" ry="3" fill="#ff2236"/><path d="M38 40q12 8 24 0" stroke="#9a0f1a" stroke-width="3" fill="none"/></svg>`,
}
const pct = (n) => `${n >= 1 ? +n.toFixed(2) : +n.toFixed(2)}%`
const money = (c) => `+${Math.round(((c.cash || 1) - 1) * 100)}% money`
const fmt = (n) => n.toLocaleString()

// --- The studio (white tiles, soft lights, a rarity disc and a burst behind the character) ------
function tiles(color, line) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = color
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = line
  g.fillRect(0, 0, 128, 4)
  g.fillRect(0, 0, 4, 128)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 4
  return t
}
function radial(stops) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [k, col] of stops) gr.addColorStop(k, col)
  g.fillStyle = gr
  g.fillRect(0, 0, 256, 256)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
function rays() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')
  g.translate(256, 256)
  for (let i = 0; i < 18; i++) {
    g.rotate((Math.PI * 2) / 18)
    const gr = g.createLinearGradient(0, 0, 0, -256)
    gr.addColorStop(0, 'rgba(255,255,255,0.95)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(-22, -256)
    g.lineTo(22, -256)
    g.fill()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function buildStudio() {
  const scene = new Scene()
  scene.background = new Color('#d9e1ee')
  const floorTex = tiles('#e4eaf4', '#ffffff')
  floorTex.repeat.set(16, 16)
  const floor = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ map: floorTex, roughness: 0.55 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.z = -6
  const wallTex = tiles('#d5dceb', '#f6f8fc')
  wallTex.repeat.set(16, 6)
  const wall = new Mesh(new PlaneGeometry(40, 15), new MeshStandardMaterial({ map: wallTex, roughness: 0.7 }))
  wall.position.set(0, 7.5, -7)
  scene.add(floor, wall)
  scene.add(new HemisphereLight('#ffffff', '#b8c2d8', 1.9))
  const key = new DirectionalLight('#ffffff', 1.6)
  key.position.set(-3, 6, 8)
  const rim = new DirectionalLight('#dfe8ff', 0.7)
  rim.position.set(4, 4, -5)
  scene.add(key, rim)
  const shadow = new Mesh(new CircleGeometry(0.9, 32), new MeshBasicMaterial({ map: radial([[0, 'rgba(20,30,60,0.42)'], [1, 'rgba(20,30,60,0)']]), transparent: true, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.012
  const disc = new Mesh(new CircleGeometry(2.1, 48), new MeshBasicMaterial({ map: radial([[0, 'rgba(255,255,255,0.85)'], [0.75, 'rgba(255,255,255,0.7)'], [0.86, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false, toneMapped: false }))
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 0.01
  disc.visible = false
  const burst = new Mesh(new PlaneGeometry(7, 7), new MeshBasicMaterial({ map: rays(), transparent: true, depthWrite: false, opacity: 0, toneMapped: false }))
  burst.position.set(0, PLAYER_DIMS.height * 0.55, -0.6)
  scene.add(shadow, disc, burst)
  const camera = new PerspectiveCamera(28, 1, 0.1, 100)
  return { scene, camera, disc, burst }
}

export function createClassScreen({ renderer, makeAvatar, net, onChanged, openTitles, toast }) {
  const studio = buildStudio()
  let avatar = null
  let animator = null
  let avatarGen = 0
  let spinT = 0 // drag-rotate of the preview
  let yaw = 0

  const root = document.createElement('div')
  root.id = 'cls'
  root.innerHTML = `
    <div class="drag" id="cls-drag"></div>
    <div class="top">
      <div class="wins"><span class="t" id="cls-wins"></span>${coin}</div>
      <div class="cur t">Current Class:</div>
      <div class="curname t" id="cls-cur"></div>
    </div>
    <div class="side left">
      <div class="tab t orange">Your Class</div>
      <div class="box">
        <div class="row big" id="cls-card"></div>
        <div class="ability"><div class="an t" id="cls-an"></div><div class="ad t" id="cls-ad"></div></div>
        <div class="stats"><span class="money t" id="cls-money"></span><span class="start t" id="cls-start"></span></div>
        <div class="act" id="cls-act"></div>
        <button class="titles hit t" id="cls-titles">🌙 Night titles</button>
      </div>
    </div>
    <div class="side right">
      <div class="tab t purple" id="cls-rtab">Classes</div>
      <div class="box"><div class="list" id="cls-list"></div><div class="foot t" id="cls-foot"></div></div>
    </div>
    <div class="bottom" id="cls-bottom"></div>
    <div class="reveal" id="cls-reveal"><div class="rname t" id="cls-rname"></div><div class="rsub t" id="cls-rsub"></div></div>
    <div class="result" id="cls-result"></div>`
  document.body.appendChild(root)
  const $ = (id) => root.querySelector(`#${id}`)
  root.addEventListener('keydown', (e) => e.stopPropagation())

  let open = false
  let mode = 'main' // main | exclusive | spinning | result
  let sel = P.role

  // --- the preview character ---------------------------------------------------------------------
  function setAvatar(next) {
    if (avatar) studio.scene.remove(avatar)
    disposeAnimator(animator)
    avatar = next
    avatar.position.set(0, 0, 0)
    avatar.rotation.set(0, yaw, 0)
    dressOutfit(avatar, '') // reads the bind pose before the animator moves it
    studio.scene.add(avatar)
    animator = makeAnimator(avatar)
    showPreview(sel)
  }
  async function loadAvatar() {
    const mine = ++avatarGen
    try {
      const g = await makeAvatar()
      if (mine === avatarGen && g) setAvatar(g)
    } catch (err) {
      console.warn('[classes] preview avatar failed', err)
    }
  }
  setAvatar(buildDefaultCharacter())

  // What the middle character wears for class `id`: its outfit (none for your equipped class with
  // "Wear outfit" off), a black silhouette for an exclusive you do not own yet.
  function showPreview(id, { forceOutfit = false } = {}) {
    if (!avatar) return
    const c = progress.classOf(id)
    const locked = !c.chance && !progress.ownsClass(id)
    silhouette(avatar, false)
    dressHat(avatar, P.cosm.hat)
    dressOutfit(avatar, !forceOutfit && id === P.role && P.outfitOn === false ? '' : id)
    if (locked && mode !== 'spinning') silhouette(avatar, true)
    setDisc(c.rarity === 'common' && mode !== 'spinning' ? null : CLASS_RARITY[c.rarity].glow)
  }
  function setDisc(color) {
    studio.disc.visible = !!color
    if (color) studio.disc.material.color.set(color)
  }

  // --- panels ----------------------------------------------------------------------------------------
  const rowHtml = (c, { big = false } = {}) => {
    const r = CLASS_RARITY[c.rarity]
    const owned = progress.ownsClass(c.id)
    const tag = c.id === P.role ? 'EQUIPPED' : owned ? (c.chance ? 'YOURS' : 'OWNED') : c.chance ? '' : 'LOCKED'
    const right = big ? '' : c.chance ? `<span class="pct t">${pct(c.chance)}</span>` : `<span class="price t">${owned ? '' : `${coin}${fmt(c.price)}`}</span>`
    return `<div class="ico">${ICONS[c.icon] || ''}</div><div class="nm"><span class="t n">${c.id}</span><span class="t r" style="color:${r.color}">${r.name}</span></div>${right}${tag ? `<span class="tag t ${tag.toLowerCase()}">${tag}</span>` : ''}`
  }
  function paint() {
    const c = progress.classOf(sel)
    const r = CLASS_RARITY[c.rarity]
    $('cls-wins').textContent = fmt(P.wins)
    $('cls-cur').textContent = P.role
    const card = $('cls-card')
    card.innerHTML = rowHtml(c, { big: true })
    card.style.setProperty('--a', r.bg[0])
    card.style.setProperty('--b', r.bg[1])
    card.classList.toggle('dim', !progress.ownsClass(c.id) && !c.chance)
    $('cls-an').textContent = c.ability
    $('cls-ad').textContent = c.perk
    $('cls-money').textContent = money(c)
    $('cls-start').textContent = `Start: $${fmt(c.start || 0)}`
    // the action under it
    const act = $('cls-act')
    const owned = progress.ownsClass(c.id)
    if (c.id === P.role) act.innerHTML = `<button class="wear hit t ${P.outfitOn !== false ? 'on' : ''}" id="cls-wear"><span class="sw"><span></span></span>Wear outfit</button>`
    else if (owned) act.innerHTML = `<button class="equip hit t" id="cls-equip">EQUIP</button>`
    else if (c.chance) act.innerHTML = `<div class="hint t">Spin for a ${pct(c.chance)} chance!</div>`
    else act.innerHTML = `<div class="hint t">Buy it with Wins: yours forever</div>`
    $('cls-wear')?.addEventListener('click', () => {
      progress.setOutfitOn(P.outfitOn === false)
      sfx.click()
      onChanged?.()
      showPreview(sel)
      paint()
    })
    $('cls-equip')?.addEventListener('click', () => equip(c.id))

    // the list on the right
    const ex = mode === 'exclusive'
    const rtab = $('cls-rtab')
    rtab.textContent = ex ? 'Exclusive' : 'Classes'
    rtab.className = `tab t ${ex ? 'pink' : 'purple'}`
    $('cls-foot').textContent = ex ? 'Yours forever once you get one' : `Spin ${fmt(CLASS_SPIN.price)} Wins · every class you roll is yours`
    const list = CLASSES.filter((x) => (ex ? !x.chance : x.chance))
    $('cls-list').innerHTML = list
      .map((x) => {
        const rr = CLASS_RARITY[x.rarity]
        return `<button class="row hit ${x.id === sel ? 'sel' : ''} ${!x.chance && !progress.ownsClass(x.id) ? 'dim' : ''}" data-id="${x.id}" style="--a:${rr.bg[0]};--b:${rr.bg[1]}">${rowHtml(x)}</button>`
      })
      .join('')
    $('cls-list')
      .querySelectorAll('.row')
      .forEach((b) =>
        b.addEventListener('click', () => {
          sel = b.dataset.id
          sfx.click()
          showPreview(sel)
          paint()
        }),
      )

    // bottom buttons
    const bottom = $('cls-bottom')
    if (ex) {
      const owned2 = progress.ownsClass(c.id)
      const big =
        c.chance
          ? `<button class="bigbtn gray t" disabled>PICK ONE</button>`
          : owned2
            ? c.id === P.role
              ? `<button class="bigbtn gray t" disabled>EQUIPPED</button>`
              : `<button class="bigbtn green hit t" id="cls-big">EQUIP</button>`
            : P.wins >= c.price
              ? `<button class="bigbtn green hit t" id="cls-big">BUY ${coin}<span>${fmt(c.price)}</span></button>`
              : `<button class="bigbtn gray hit t" id="cls-big">LOCKED ${coin}<span>${fmt(c.price)}</span></button>`
      bottom.innerHTML = `<div class="r1">${big}</div><div class="r2"><button class="back blue hit t" id="cls-back">&lt; Back</button></div>`
      $('cls-big')?.addEventListener('click', () => {
        if (owned2) return equip(c.id)
        if (!progress.buyClass(c.id)) {
          sfx.click()
          return toast?.(`You need ${fmt(c.price - P.wins)} more Wins`)
        }
        sfx.cheer()
        toast?.(`${c.id} is yours forever!`)
        equip(c.id)
      })
      $('cls-back').addEventListener('click', () => setMode('main'))
    } else {
      bottom.innerHTML = `<div class="r1"><button class="spin green hit t" id="cls-spin">${coin}<span>SPIN</span><span class="p">${fmt(CLASS_SPIN.price)}</span></button><button class="spin3 blue hit t" id="cls-spin3"><span>x3</span><span class="p">${coin}${fmt(CLASS_SPIN.triplePrice)}</span></button><button class="excl pink hit t" id="cls-excl">EXCLUSIVE CLASSES</button></div><div class="r2"><button class="leave red hit t" id="cls-leave">✕ Leave</button></div>`
      $('cls-spin').addEventListener('click', () => spin(1))
      $('cls-spin3').addEventListener('click', () => spin(3))
      $('cls-excl').addEventListener('click', () => setMode('exclusive'))
      $('cls-leave').addEventListener('click', close)
    }
  }
  $('cls-titles').addEventListener('click', () => {
    close()
    openTitles?.()
  })

  function setMode(m) {
    mode = m
    root.dataset.mode = m
    if (m === 'exclusive') sel = !progress.classOf(P.role).chance ? P.role : CLASSES.find((c) => !c.chance).id
    else if (m === 'main') sel = P.role
    sfx.click()
    showPreview(sel)
    paint()
  }

  function equip(id) {
    if (!progress.equipClass(id)) return
    sfx.equip?.() ?? sfx.coin()
    toast?.(`${id}: ${progress.classOf(id).ability}`)
    onChanged?.()
    sel = id
    showPreview(sel)
    paint()
  }

  // --- spinning -----------------------------------------------------------------------------------
  let spinId = 0
  const waiting = new Map()
  net?.on('classSpinResult', (m) => {
    const w = waiting.get(m?.id)
    if (w) {
      waiting.delete(m.id)
      w(m.rolls)
    }
  })
  const valid = (rolls, n) => Array.isArray(rolls) && rolls.length === n && rolls.every((r) => progress.spinnable().some((c) => c.id === r))
  // The lobby server rolls (published odds); offline / no answer in time: rolled here.
  function requestRolls(count) {
    const local = () => Array.from({ length: count }, progress.rollClassLocal)
    if (!net?.online || net.kind !== 'lobby') return Promise.resolve(local())
    return new Promise((res) => {
      const id = ++spinId
      const t = setTimeout(() => {
        waiting.delete(id)
        res(local())
      }, 2500)
      waiting.set(id, (rolls) => {
        clearTimeout(t)
        res(valid(rolls, count) ? rolls : local())
      })
      net.send('classSpin', { id, count })
    })
  }

  let busy = false
  async function spin(count) {
    if (busy) return
    const price = count === 3 ? CLASS_SPIN.triplePrice : CLASS_SPIN.price
    if (P.wins < price) {
      sfx.click()
      return toast?.(`You need ${fmt(price - P.wins)} more Wins to spin`)
    }
    busy = true
    progress.paySpin(count)
    const before = P.role
    mode = 'spinning'
    root.dataset.mode = 'spinning'
    sfx.start?.()
    const rollsP = requestRolls(count)
    // cycle outfits, slowing down, while the server answers
    const pool = progress.spinnable()
    let steps = 0
    const total = 18
    const name = $('cls-rname')
    const sub = $('cls-rsub')
    $('cls-reveal').classList.add('on')
    $('cls-reveal').classList.remove('final')
    let last = ''
    const shown = (c) => {
      const r = CLASS_RARITY[c.rarity]
      name.textContent = c.id
      name.style.setProperty('--c', r.glow)
      sub.textContent = ''
      dressOutfit(avatar, c.id)
      setDisc(r.glow)
    }
    const rolls = await new Promise((res) => {
      let got = null
      rollsP.then((r) => (got = r))
      const tick = () => {
        steps++
        let c
        do c = pool[Math.floor(Math.random() * pool.length)]
        while (c.id === last && pool.length > 1)
        last = c.id
        shown(c)
        sfx.click()
        if (steps >= total && got) return res(got)
        const k = Math.min(1, steps / total)
        setTimeout(tick, 60 + k * k * 260)
      }
      tick()
    })
    const best = progress.bestRoll(rolls)
    const grant = progress.grantRolls(rolls)
    const c = progress.classOf(best)
    const r = CLASS_RARITY[c.rarity]
    shown(c)
    name.textContent = c.id.toUpperCase()
    sub.textContent = `${r.name[0]}${r.name.slice(1).toLowerCase()} - ${pct(c.chance)}${count === 3 ? `  ·  best of ${rolls.length}` : ''}`
    sub.style.color = r.glow
    $('cls-reveal').classList.add('final')
    studio.burst.material.color.set(r.glow)
    burstT = 1.8
    ;(c.rarity === 'legendary' || c.rarity === 'mythic' ? sfx.cheer : sfx.chime)()
    await new Promise((res) => setTimeout(res, 1700))
    $('cls-reveal').classList.remove('on', 'final')
    showResult(best, before, grant, rolls)
    busy = false
  }

  function showResult(id, before, grant, rolls) {
    mode = 'result'
    root.dataset.mode = 'result'
    const c = progress.classOf(id)
    const r = CLASS_RARITY[c.rarity]
    const better = id !== before && progress.classBetter(id, before)
    const isNew = grant.fresh.includes(id)
    const others = rolls.length > 1 ? `<div class="also t">Rolled: ${rolls.join(', ')}</div>` : ''
    const refund = grant.refund ? `<div class="also t">Duplicates: +${fmt(grant.refund)} Wins back</div>` : ''
    const el = $('cls-result')
    if (better || (isNew && id !== before)) {
      el.innerHTML = `<div class="rtab t">${better ? 'Upgrade!' : 'New class!'}</div><div class="rbody"><div class="ico">${ICONS[c.icon]}</div><div class="txt"><div class="n t" style="color:${r.glow}">${c.id}</div><div class="d t" style="color:${r.glow}">${r.name} - ${c.ability}</div><div class="d t" style="color:${r.glow}">${better ? `Better than ${before}!` : 'Yours forever'}</div>${others}${refund}</div><div class="yours"><div class="ico">${ICONS[progress.classOf(before).icon]}</div><span class="t">YOURS</span></div></div><div class="rbtns"><button class="green hit t" id="cls-new">EQUIP NEW</button><button class="gray hit t" id="cls-keep">KEEP ${before.toUpperCase()}</button></div>`
      $('cls-new').addEventListener('click', () => {
        el.classList.remove('on')
        setMode('main')
        equip(id)
      })
      $('cls-keep').addEventListener('click', () => {
        el.classList.remove('on')
        setMode('main')
      })
    } else {
      el.innerHTML = `<div class="rtab t gray">${id === before ? 'Same class' : 'Already yours'}</div><div class="rbody"><div class="ico">${ICONS[c.icon]}</div><div class="txt"><div class="n t" style="color:${r.glow}">${c.id}</div><div class="d t">${grant.refund ? `+${fmt(grant.refund)} Wins back for duplicates` : 'Keep spinning for a better class!'}</div>${others}</div></div><div class="rbtns"><button class="green hit t" id="cls-ok">OK</button></div>`
      $('cls-ok').addEventListener('click', () => {
        el.classList.remove('on')
        setMode('main')
      })
    }
    el.classList.add('on')
    paint()
  }

  // --- drag to turn the character ------------------------------------------------------------------
  let dragX = null
  const drag = $('cls-drag')
  drag.addEventListener('pointerdown', (e) => {
    dragX = e.clientX
    drag.setPointerCapture?.(e.pointerId)
  })
  drag.addEventListener('pointermove', (e) => {
    if (dragX == null) return
    yaw += (e.clientX - dragX) * 0.012
    dragX = e.clientX
    spinT = 2.5
  })
  const endDrag = () => (dragX = null)
  drag.addEventListener('pointerup', endDrag)
  drag.addEventListener('pointercancel', endDrag)

  window.addEventListener('keydown', (e) => {
    if (!open || e.repeat) return
    if (e.code === 'Escape' && !busy) {
      if (mode === 'exclusive') setMode('main')
      else if (mode === 'main') close()
    }
  })

  // --- frame -----------------------------------------------------------------------------------------
  let burstT = 0
  let lastW = 0
  let lastH = 0
  function frame(dt) {
    const w = window.innerWidth
    const h = window.innerHeight
    const cam = studio.camera
    if (w !== lastW || h !== lastH) {
      lastW = w
      lastH = h
      const portrait = w / h < 0.9
      // the character fills `f` of the screen height, centred at `yc` (0 = top)
      const f = portrait ? 0.3 : 0.5
      const yc = portrait ? 0.33 : 0.47
      const span = PLAYER_DIMS.height * 1.45
      const vh = span / f
      const dist = vh / 2 / Math.tan(((cam.fov / 2) * Math.PI) / 180)
      cam.aspect = w / h
      cam.position.set(0, PLAYER_DIMS.height * 0.6, dist)
      cam.lookAt(0, PLAYER_DIMS.height * 0.6, 0)
      cam.setViewOffset(w, h, 0, (0.5 - yc) * h, w, h)
      cam.updateProjectionMatrix()
    }
    if (spinT > 0) spinT -= dt
    else yaw += (0 - yaw) * Math.min(1, dt * 2) // settle back to facing you
    if (avatar) avatar.rotation.y = yaw
    animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
    const b = studio.burst
    if (burstT > 0) burstT -= dt
    b.material.opacity += ((burstT > 0 ? 0.9 : 0) - b.material.opacity) * Math.min(1, dt * 8)
    b.visible = b.material.opacity > 0.01
    b.rotation.z += dt * 0.6
    const s = 1 + Math.sin(performance.now() / 300) * 0.04
    b.scale.set(s, s, 1)
    const exposure = renderer.toneMappingExposure
    renderer.toneMappingExposure = 1
    renderer.setRenderTarget(null)
    renderer.render(studio.scene, cam)
    renderer.toneMappingExposure = exposure
  }

  function openScreen() {
    if (open) return
    open = true
    root.classList.add('on')
    document.body.classList.add('cls-open')
    $('cls-result').classList.remove('on')
    $('cls-reveal').classList.remove('on', 'final')
    yaw = 0
    loadAvatar() // your current look (sign-in / customizer changes since last time)
    setMode('main')
    sfx.open()
  }
  function close() {
    if (!open || busy) return
    open = false
    root.classList.remove('on')
    document.body.classList.remove('cls-open')
    mode = 'main'
  }

  return {
    open: openScreen,
    close,
    get isOpen() {
      return open
    },
    render: frame,
    refresh() {
      if (open && mode !== 'spinning') paint()
    },
  }
}
