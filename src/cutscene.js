import { MathUtils, Vector3 } from 'three'
import { INTRO, KITCHEN } from './config.js'
import { pose, updateFace } from './kitchen/human.js'
import { BOSS_HUG } from './kitchen/coldroom.js'
import { bubble } from './kitchen/speech.js'
import './cutscene.css'

// The intro cutscene (INTRO in config.js), played when a run starts from the lobby pads: the
// street and the storefront, the "now hiring" poster's RULE #1, The Boss trapped in the cold room,
// the dough plugging its door, then you: "LET'S COOK!". Letterbox bars, black dips between shots
// and a SKIP n/N button (every chef in the kitchen has to vote; offline / solo = just you).
//
// main.js: `play({ name, team, onVote, onDone })` after the fade into the kitchen; `update(dt)`
// every frame while `active` (it owns the camera then: main skips camera.js); `votes(n, total)`
// from the server's `introSkip`; `skip()` ends it at once.

const ease = (k) => k * k * (3 - 2 * k)
const v3 = (a, O) => new Vector3(a[0] + O.x, a[1], a[2] + O.z)

export function createIntro({ camera, kitchen, playerGroup, getAvatar, sfx }) {
  const O = KITCHEN.origin
  const cold = kitchen.coldRoom
  const boss = cold.boss

  // --- DOM: letterbox, fade, skip -------------------------------------------------------------
  const root = document.createElement('div')
  root.className = 'intro'
  root.innerHTML = '<div class="intro-bar intro-top"></div><div class="intro-fade"></div><div class="intro-bar intro-bottom"><button type="button" class="intro-skip">SKIP <span>0/1</span></button></div>'
  document.body.appendChild(root)
  root.style.setProperty('--bar', `${INTRO.bars * 100}vh`)
  const fadeEl = root.querySelector('.intro-fade')
  const skipBtn = root.querySelector('.intro-skip')
  const skipCount = skipBtn.querySelector('span')

  // --- bubbles ------------------------------------------------------------------------------------
  const bossBubble = bubble(INTRO.bossName, ['#8ff0ff', '#2c8cff'])
  bossBubble.sprite.scale.set(1.9, 0.89, 1)
  bossBubble.sprite.position.set(boss.position.x, cold.headY + 0.05, boss.position.z)
  cold.bossGroup.add(bossBubble.sprite)
  let playerBubble = null

  let state = null // { shot index, t, ... } while playing
  const look = new Vector3()
  const pos = new Vector3()
  const hidden = [] // camera children we hid (first-person hands)

  function setSkip(n, total) {
    skipCount.textContent = `${n}/${Math.max(1, total)}`
  }

  function begin(i) {
    state.i = i
    state.t = 0
    state.said = ''
    const s = state.shots[i]
    bossBubble.sprite.visible = s.id === 'boss'
    boss.visible = s.id !== 'dough' // the dough close-up is shot from where he stands
    if (s.id === 'boss') bossBubble.set('')
    // you: visible only in your own shot
    playerGroup.visible = s.id === 'player'
    if (playerBubble) playerBubble.sprite.visible = s.id === 'player'
    if (s.id === 'player') playerBubble?.set('')
    if (s.id === 'dough') sfx.squish?.(0.8)
    if (s.id === 'street') sfx.whoosh?.(0, 0.5)
  }

  function finish() {
    if (!state) return
    const done = state.onDone
    camera.fov = state.fov
    camera.updateProjectionMatrix()
    state = null
    root.classList.remove('on')
    document.body.classList.remove('cutscene')
    fadeEl.style.opacity = '0'
    bossBubble.sprite.visible = false
    boss.visible = true
    if (playerBubble) {
      playerBubble.sprite.parent?.remove(playerBubble.sprite)
      playerBubble = null
    }
    for (const o of hidden) o.visible = true
    hidden.length = 0
    if (!cold.freed) pose(boss, BOSS_HUG)
    done?.()
  }

  skipBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (!state || state.voted) return
    state.voted = true
    skipBtn.classList.add('voted')
    sfx.click?.()
    if (state.team > 1 && state.onVote?.()) setSkip(Math.max(1, state.votes), state.team)
    else finish() // alone (or offline): skip now
  })

  // Typewriter: how many characters of `lines` (one after another, a pause between) show at t.
  function typed(lines, t) {
    let left = t * INTRO.cps
    for (const line of lines) {
      if (left < line.length) return line.slice(0, Math.floor(left))
      left -= line.length + INTRO.cps * 0.9 // ~0.9 s on a finished line before the next
      if (left < 0) return line
    }
    return lines[lines.length - 1]
  }

  return {
    get active() {
      return !!state
    },
    // name: the speaker title over your bubble; team: chefs in this kitchen (votes needed);
    // onVote(): send your skip vote, true when it went to the server (else skip locally).
    play({ name = 'You', team = 1, onVote, onDone } = {}) {
      if (state) finish()
      // Once The Boss is free (rescue.js) he greets you from the doorway and there is no dough shot.
      const freed = cold.freed
      const shots = freed ? INTRO.shots.filter((s) => s.id !== 'dough').map((s) => (s.id === 'boss' ? { ...s, ...INTRO.freedShot, lines: INTRO.freedLines } : s)) : INTRO.shots
      state = { i: 0, t: 0, fov: camera.fov, team, votes: 0, voted: false, onVote, onDone, said: '', shots, freed }
      bossBubble.sprite.position.set(boss.position.x, cold.headY + 0.05, boss.position.z)
      skipBtn.classList.remove('voted')
      setSkip(0, team)
      root.classList.add('on')
      document.body.classList.add('cutscene')
      for (const o of camera.children)
        if (o.visible) {
          o.visible = false
          hidden.push(o)
        }
      playerBubble = bubble(name, ['#ffe36a', '#ff9a1a'])
      playerBubble.sprite.scale.set(2.1, 0.98, 1)
      playerBubble.sprite.position.set(0, 2.55, 0)
      playerGroup.add(playerBubble.sprite)
      begin(0)
    },
    // the server counted skip votes in this kitchen
    votes(n, total) {
      if (!state) return
      state.votes = n
      state.team = Math.max(1, total)
      setSkip(n, state.team)
      if (n >= state.team) finish()
    },
    skip: finish,
    update(dt, elapsed) {
      if (!state) return false
      const s = state.shots[state.i]
      state.t += dt
      const k = Math.min(1, state.t / s.t)
      const e = ease(k)
      pos.copy(v3(s.from, O)).lerp(v3(s.to, O), e)
      look.copy(v3(s.look, O)).lerp(v3(s.lookTo ?? s.look, O), e)
      camera.position.copy(pos)
      camera.lookAt(look)
      // Tall screens (portrait phones): keep at least a square frame's width in view.
      let fov = s.fov ?? state.fov
      if (camera.aspect < 1) fov = Math.min(95, MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fov) / 2) / camera.aspect)))
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      // black dips: fade in at the start of each shot, out at its end
      const f = INTRO.fade
      const left = s.t - state.t
      const last = state.i === state.shots.length - 1
      fadeEl.style.opacity = String(Math.max(0, state.t < f ? 1 - state.t / f : 0, !last && left < f ? 1 - left / f : 0))

      // The Boss shivers with his arms wrapped round himself and his teeth chattering.
      const b = boss.nodes
      if (!state.freed && (s.id === 'boss' || s.id === 'dough')) {
        pose(boss, BOSS_HUG)
        const sh = Math.sin(elapsed * 55) * 0.035
        if (b.Spine2) b.Spine2.rotation.z = sh
        if (b.Neck1) b.Neck1.rotation.y = Math.sin(elapsed * 47) * 0.05
        updateFace(boss, dt, elapsed)
      }
      if (state.freed && s.id === 'boss') updateFace(boss, dt, elapsed)
      if (s.lines) {
        const txt = typed(s.lines, Math.max(0, state.t - 0.35))
        if (txt !== state.said) {
          if (txt.length > state.said.length && txt.length % 2 === 0) sfx.pop?.()
          state.said = txt
          bossBubble.set(txt)
        }
      }
      if (s.say && playerBubble) {
        const txt = state.t > 0.35 ? s.say.slice(0, Math.floor((state.t - 0.35) * INTRO.cps * 1.4)) : ''
        if (txt !== state.said) {
          state.said = txt
          playerBubble.set(txt)
        }
        // wave with the right arm
        const av = getAvatar()
        const arm = av?.nodes?.ArmR1
        if (arm) {
          arm.rotation.x = -2.7
          arm.rotation.z = Math.sin(elapsed * 9) * 0.35
        }
      }
      // street traffic keeps driving in the street shot (the kitchen itself waits)
      kitchen.street?.update(dt, { x: -999, z: -999 })

      if (state.t >= s.t) {
        if (last) finish()
        else begin(state.i + 1)
      }
      return true
    },
  }
}
