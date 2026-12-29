import { breeze, coast, type Framing, type Scene } from './scene'

export type Point = { x: number; y: number; turn: number }
export type Picture = { view: Framing; at: number; art: Scene }
export const place = (x: number, y: number, turn: number): Point => ({
  x: Math.max(0.13, Math.min(0.87, x)),
  y: Math.max(0.14, Math.min(0.86, y)),
  turn,
})
export const corner = place(0.846, 0.849, -13)
export const stock = (portrait: boolean) =>
  portrait ? { width: 1536, height: 2352 } : { width: 2256, height: 1632 }
export const sealSize = 352
const sign = '400 55px "Caveat Labels"'
const numerals = '500 46px "Cormorant Numerals"'
const title = 'Childhood in Light'

// A phone opening the train directly may not have seen the handwritten
// masthead yet. Give the same typefaces time to arrive before inking paper.
export async function lettering() {
  if (!document.fonts) return
  let timer = 0
  try {
    await Promise.race([
      Promise.allSettled([document.fonts.load(sign, title), document.fonts.load(numerals, '0123456789 .')]),
      new Promise<void>((ok) => {
        timer = window.setTimeout(ok, 1600)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

function pen(canvas: HTMLCanvasElement, w: number, h: number) {
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('print')
  return ctx
}

export function frame(canvas: HTMLCanvasElement, { art, view, at }: Picture) {
  const { width: w, height: h } = stock(view.portrait)
  const ctx = pen(canvas, w, h)
  ctx.fillStyle = '#fffaeb'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ebdfc7'
  ctx.strokeStyle = '#dfd0b7'
  ctx.strokeRect(20, 20, w - 40, h - 40)
  const photoW = w - 96,
    photoH = h - 192
  ctx.save()
  ctx.translate(48, 48)
  ctx.beginPath()
  ctx.rect(0, 0, photoW, photoH)
  ctx.clip()
  ctx.scale(photoH / 1000, photoH / 1000)
  coast(ctx, art, view)
  breeze(ctx, art, view, at)
  ctx.restore()
  // A dry paper grain, applied once to the card rather than every
  // animation frame. No live image data is sampled to generate it.
  const dot = document.createElement('canvas')
  const g = pen(dot, 180, 180)
  const dust = g.createImageData(180, 180)
  let seed = 23
  for (let n = 0; n < dust.data.length; n += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0
    const tint = seed & 0x400000 ? 225 : 24
    dust.data.set([tint + 22, tint + 7, tint, Math.floor((seed / 4294967296) * 12)], n)
  }
  g.putImageData(dust, 0, 0)
  ctx.fillStyle = ctx.createPattern(dot, 'repeat')!
  ctx.fillRect(0, 0, w, h)
  dot.width = dot.height = 0
  const y = h - 78
  ctx.fillStyle = '#4f493e'
  ctx.textBaseline = 'middle'
  ctx.font = sign + ', "Caveat Variable", cursive'
  ctx.fillText(title, 68, y, 426)
  const label = ctx.measureText(title).width
  ctx.beginPath()
  const x = 68 + Math.min(426, label)
  ctx.moveTo(x - 195, y + 35)
  ctx.quadraticCurveTo(x - 122, y + 16, x + 5, y + 29)
  ctx.quadraticCurveTo(x - 109, y + 29, x - 195, y + 38)
  ctx.fillStyle = '#e9b34c'
  ctx.fill()
  ctx.fillStyle = '#796856'
  ctx.font = '400 32px "Noto Serif CJK SC", "Songti SC", serif'
  ctx.fillText('小 小 的 镜 头', x + 54, y + 2, 252)
}

export function impression(canvas: HTMLCanvasElement, day: string) {
  const s = sealSize
  const ctx = pen(canvas, s, s)
  ctx.translate(s / 2, s / 2)
  const red = '#9a3e26'
  const ring = (radius: number, width: number) => {
    ctx.beginPath()
    ctx.lineWidth = width
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.strokeStyle = ctx.fillStyle = red
  ctx.beginPath()
  ctx.arc(0, 0, 155, 0, Math.PI * 2)
  ctx.fillStyle = '#fff5daec'
  ctx.fill()
  ctx.fillStyle = red
  ring(151, 5.8)
  ring(138, 1.9)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 43px "Noto Serif CJK SC", "Songti SC", serif'
  for (const [i, c] of [...'童年号'].entries()) {
    ctx.save()
    ctx.rotate((i - 1) * 0.545)
    ctx.fillText(c, 0, -88)
    ctx.restore()
  }
  ctx.font = numerals + ', serif'
  ctx.fillText(day.replaceAll('-', ' . '), 0, -2, 243)
  ctx.lineCap = 'round'
  ctx.lineWidth = 3
  for (const y of [-35, 30]) {
    ctx.beginPath()
    ctx.moveTo(-132, y)
    ctx.lineTo(132, y)
    ctx.stroke()
  }
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * 98, -59)
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * i) / 5 - Math.PI / 2
      const r = i % 2 ? 6 : 13
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  // A little two-car train running on the lower edge of the date stamp.
  ctx.save()
  ctx.translate(-65, 46)
  const cars = new Path2D('M0 45V6H59V45Z M66 45V6H100Q128 8 132 45Z')
  ctx.fill(cars)
  ctx.fillRect(12, 0, 31, 6)
  ctx.fillRect(76, 0, 15, 6)
  ctx.save()
  ctx.fillStyle = '#fff3d8'
  for (const x of [8, 24, 40, 74, 90]) ctx.fillRect(x, 12, 11, 13)
  ctx.fill(new Path2D('M106 13Q117 17 121 25H106Z'))
  ctx.fillRect(0, 32, 135, 3)
  ctx.restore()
  for (const x of [13, 47, 83, 113]) {
    ctx.beginPath()
    ctx.arc(x, 47, 5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillRect(-4, 55, 139, 3)
  ctx.restore()
  // A little broken ink is part of the stamp, never the underlying scene.
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 3050; i++) {
    const x = Math.sin(i * 53.471) * 155,
      y = Math.cos(i * 7.61) * 155
    const t = 0.45 + (i % 13) * 0.114
    ctx.fillStyle = i % 7 === 0 ? '#000' : '#0007'
    ctx.fillRect(x, y, t * 1.55, t)
  }
}

export function stamp(ctx: CanvasRenderingContext2D, seal: HTMLCanvasElement, mark: Point) {
  const size = (sealSize * ctx.canvas.width) / stock(ctx.canvas.width < ctx.canvas.height).width
  ctx.save()
  ctx.translate(mark.x * ctx.canvas.width, mark.y * ctx.canvas.height)
  ctx.rotate((mark.turn * Math.PI) / 180)
  ctx.drawImage(seal, -size / 2, -size / 2, size, size)
  ctx.restore()
}
export async function printPng(paper: HTMLCanvasElement, seal: HTMLCanvasElement, mark?: Point) {
  const copy = document.createElement('canvas')
  try {
    const ctx = pen(copy, paper.width, paper.height)
    ctx.drawImage(paper, 0, 0)
    if (mark) stamp(ctx, seal, mark)
    const png = await new Promise<Blob | null>((done) => copy.toBlob(done, 'image/png'))
    if (!png) throw Error('print')
    return png
  } finally {
    copy.width = copy.height = 0
  }
}
