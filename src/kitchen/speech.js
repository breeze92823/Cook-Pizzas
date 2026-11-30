import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three'

// World-space speech bubbles (the intro cutscene, The Boss in the kitchen).
// Speech bubble with a title over it (the speaker's name), typed letter by letter.
export function bubble(title, titleColors) {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 300
  const x = c.getContext('2d')
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  let text = ''
  const draw = () => {
    x.clearRect(0, 0, 640, 300)
    x.font = '700 64px Fredoka, "Arial Black", sans-serif'
    let size = 64
    while (x.measureText(text || ' ').width > 560 && size > 26) {
      size -= 2
      x.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
    }
    const w = Math.max(220, Math.min(600, x.measureText(text).width + 90))
    const l = (640 - w) / 2
    // body + tail (drop shadow first)
    const shape = (dy) => {
      x.beginPath()
      x.roundRect(l, 62 + dy, w, 150, 44)
      x.moveTo(296, 210 + dy)
      x.lineTo(320, 250 + dy)
      x.lineTo(344, 210 + dy)
      x.closePath()
    }
    x.fillStyle = 'rgba(30,24,50,0.85)'
    shape(10)
    x.fill()
    x.fillStyle = '#ffffff'
    x.strokeStyle = '#1b1230'
    x.lineWidth = 8
    shape(0)
    x.fill()
    x.stroke()
    x.fillStyle = '#ffffff'
    x.fillRect(300, 200, 40, 14)
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillStyle = '#1b1230'
    x.fillText(text, 320, 140)
    // title
    x.font = '700 60px Fredoka, "Arial Black", sans-serif'
    x.lineJoin = 'round'
    x.lineWidth = 12
    x.strokeStyle = '#0f1a3a'
    x.strokeText(title, 320, 52)
    const tg = x.createLinearGradient(0, 22, 0, 82)
    tg.addColorStop(0, titleColors[0])
    tg.addColorStop(1, titleColors[1])
    x.fillStyle = tg
    x.fillText(title, 320, 52)
    tex.needsUpdate = true
  }
  const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }))
  sprite.renderOrder = 20
  sprite.center.set(0.5, 0)
  sprite.visible = false
  document.fonts?.load?.('700 64px Fredoka').then(draw).catch(() => {})
  return {
    sprite,
    set(next) {
      if (next === text) return
      text = next
      draw()
    },
  }
}

