import { abortable, deadline } from '../network'
import { pageHeight, pageWidth } from './writing'
import { keepsake } from './stationery'
import { endOfFlight } from './dart'
import type { Journey } from './Flight'
import { fly } from './launch'
import { birds, evening, skiff } from './sunset'

const length = 14000
const hold = 3780
const curve = (n: number) => {
  const p = Math.min(1, Math.max(0, n))
  return p * p * (3 - 2 * p)
}
type Pen = CanvasRenderingContext2D

function caption(g: Pen, x: number, y: number, words: string, date: string, progress: number, out: number) {
  if (progress <= 0 || out >= 1) return
  g.save()
  g.translate(x, y + 16 * out)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#fff8de'
  g.shadowColor = '#51111abf'
  g.shadowBlur = 7
  g.font = '400 31px "Noto Serif CJK SC","Songti SC",SimSun,serif'
  const line = words.length * 40
  Array.from(words, (c, i) => {
    const appear = curve((progress - i * 0.06) / 0.54)
    g.globalAlpha = (1 - out) * appear
    g.fillText(c, 40 * i - line / 2 + 20, 14 * (1 - appear))
  })
  const underscore = curve((progress - 0.2) * 1.9)
  g.strokeStyle = '#ffdb77'
  g.globalAlpha = (1 - out) * underscore
  g.lineWidth = 1.92
  g.lineCap = 'round'
  g.setLineDash([96 * underscore, 220])
  g.beginPath()
  g.moveTo(-49, 33)
  g.quadraticCurveTo(-14, 26, 47, 28)
  g.quadraticCurveTo(38, 28, 6, 32)
  g.stroke()
  g.setLineDash([])
  g.globalAlpha = (1 - out) * curve((progress - 0.45) * 1.96)
  g.font = '500 19px "Cormorant Numerals",Georgia,serif'
  g.fillText(date.replaceAll('.', '  .  '), 0, 57)
  g.restore()
}

function studio(g: Pen, trip: Journey, still: boolean, dispose: (fn: () => void) => void) {
  const { width, height } = g.canvas
  const tall = height > width
  const scale = Math.min(width, height) / 540
  const w = width / scale,
    h = height / scale
  const surf = evening(g, dispose)
  const front = keepsake(trip.art, trip.letter, still ? 1.75 : 2.5)
  dispose(() => {
    front.width = front.height = 0
  })
  const back = still ? front : keepsake(trip.art, trip.letter, 1.5, true)
  if (back !== front)
    dispose(() => {
      back.width = back.height = 0
    })

  return async (ms: number) => {
    const t = ms / 1000
    await surf(t)
    if (!front.width) throw Error('stopped')
    g.save()
    g.scale(scale, scale)
    const clock = ms - hold
    const close = curve((clock + 70) / 710)
    const end = clock - endOfFlight
    const arrival = curve((end + 280) / 940)
    const shade = g.createLinearGradient(0, h * 0.59, 0, h)
    shade.addColorStop(0, '#21182a00')
    shade.addColorStop(0.55, '#1e142c6e')
    shade.addColorStop(1, '#160c29e0')
    g.save()
    g.globalAlpha = 0.39 + 0.61 * (1 - close + arrival)
    g.fillStyle = shade
    g.fillRect(0, 0, w, h)
    g.restore()
    birds(g, w, h, t)
    skiff(g, w, h, t)
    const rise = 1 - curve(ms / hold)
    const pw = (tall ? w * 0.85 : (h * 0.859 * pageWidth) / pageHeight) * (1 - rise * 0.019)
    const ph = (pw * pageHeight) / pageWidth
    const x = (tall ? w * 0.5 : w * 0.326) - pw / 2
    const y = (tall ? h * 0.412 : h * 0.49) + 6 * rise - ph / 2
    if (clock < 150) {
      g.save()
      g.shadowBlur = 32 * scale
      g.shadowOffsetX = -7 * scale
      g.shadowOffsetY = 10 * scale
      g.shadowColor = '#33101fb0'
      g.fillStyle = '#693144'
      g.globalAlpha = 1 - curve((clock + 130) / 280)
      g.fillRect(x, y, pw, ph)
      g.restore()
    }
    if (clock <= 0) g.drawImage(front, x, y, pw, ph)
    else if (end < 720) fly(g, w, h, { x, y, width: pw, height: ph }, front, back, clock)
    const date = trip.letter.written
    caption(
      g,
      tall ? w * 0.5 : w * 0.734,
      tall ? h * 0.834 : h * 0.795,
      '写给未来',
      date,
      (ms + 430) / 1390,
      close,
    )
    caption(g, w * 0.5, tall ? h * 0.824 : h * 0.783, '愿风替你记得', date, (end + 210) / 1460, 0)
    g.restore()
  }
}

export async function proof(g: Pen, trip: Journey, signal: AbortSignal) {
  const dispose: (() => void)[] = []
  try {
    const draw = studio(g, trip, true, (fn) => dispose.push(fn))
    await abortable(draw(3000), deadline(12000, signal))
  } finally {
    for (const fn of dispose) fn()
  }
}
export async function makeFilm(
  trip: Journey,
  portrait: boolean,
  signal: AbortSignal,
  report: (value: number) => void,
) {
  const { animate } = await abortable(import('../filmLab/animation'), deadline(15000, signal))
  signal.throwIfAborted()
  const sizes: [number, number][] = [
    [1536, 864],
    [1280, 720],
    [960, 540],
  ]
  return animate(portrait ? sizes.map(([w, h]) => [h, w]) : sizes, length, signal, report, (g, dispose) =>
    studio(g, trip, false, dispose),
  )
}
