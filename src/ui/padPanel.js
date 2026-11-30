// The team panel shown while you stand on a lobby team pad: CHAPTER 1, Team size 1-4 (the pad's
// owner picks; sizes below who is already in are locked), Friends only, the countdown bar and
// Leave. Other team members see who they are waiting for. DOM, styled like the HUD (padPanel.css).
import './padPanel.css'
import { NET } from '../config.js'

export function createPadPanel({ onSize, onFriends, onLeave }) {
  const el = document.createElement('div')
  el.id = 'padpanel'
  el.innerHTML = `
    <div class="chapter t">${NET.chapter}</div>
    <div class="box">
      <div class="head t">Team size</div>
      <div class="sizes">${NET.teamSizes.map((n) => `<button class="size t" data-n="${n}">${n}</button>`).join('')}</div>
      <div class="wait t"></div>
      <button class="friends"><span class="knob"></span><span class="t">Friends only</span></button>
    </div>
    <div class="bar"><i></i></div>
    <button class="leave t"><span class="x">✕</span> Leave</button>`
  document.body.appendChild(el)
  const $ = (s) => el.querySelector(s)
  const sizes = [...el.querySelectorAll('.size')]
  const friendsBtn = $('.friends')
  const waitEl = $('.wait')
  const barEl = $('.bar i')

  // pointerup so a touch never also lands on the canvas behind; one handler for mouse and touch.
  const tap = (node, fn) =>
    node.addEventListener('pointerup', (e) => {
      e.stopPropagation()
      if (!node.disabled) fn(e)
    })
  for (const b of sizes) tap(b, () => onSize(Number(b.dataset.n)))
  tap(friendsBtn, () => onFriends(!friendsBtn.classList.contains('on')))
  tap($('.leave'), () => onLeave())
  el.addEventListener('pointerdown', (e) => e.stopPropagation())

  let shownKey = ''
  return {
    // view = pads.view(i) for the pad you are on, or null to hide.
    update(view) {
      if (!view || !view.mine || view.phase === 'idle') {
        if (shownKey) {
          el.classList.remove('on')
          document.body.classList.remove('on-pad')
        }
        shownKey = ''
        return
      }
      const key = `${view.phase}|${view.size}|${view.count}|${view.seconds}|${view.friendsOnly}|${view.owner}`
      if (key === shownKey) return
      shownKey = key
      el.classList.add('on')
      document.body.classList.add('on-pad')
      el.classList.toggle('owner', view.owner)
      el.classList.toggle('starting', view.phase === 'starting')
      for (const b of sizes) {
        const n = Number(b.dataset.n)
        b.classList.toggle('sel', n === view.size)
        b.disabled = !view.owner || n < view.count || view.phase === 'starting'
      }
      friendsBtn.classList.toggle('on', view.friendsOnly)
      friendsBtn.disabled = !view.owner || view.phase === 'starting'
      waitEl.textContent =
        view.phase === 'starting' ? 'Starting!' : view.phase === 'picking' ? 'The host is picking...' : `Waiting for team ${view.count}/${view.size}`
      const frac = view.total > 0 ? Math.max(0, Math.min(1, view.seconds / view.total)) : 0
      barEl.style.width = `${(view.phase === 'starting' ? 1 : frac) * 100}%`
    },
    get visible() {
      return !!shownKey
    },
  }
}
