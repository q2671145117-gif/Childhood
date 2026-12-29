import landscape from './almanac.avif'
import fallback from './almanac.webp'
import { stroke } from './pigments'
import {
  pageHeight as H,
  pageWidth as W,
  bodyTop,
  lineHeight,
  margin,
  writingSize,
  writingWidth,
  maxLines,
  typeset,
  type Letter,
} from './writing'

type Pen = CanvasRenderingContext2D
export const seasons = [
  {
    name: '春',
    place: '花下书屋',
    position: 0.23,
    shade: '#9f493a',
    rule: '#ae6a56',
    hint: '等我长大了，我想记得……',
  },
  {
    name: '夏',
    place: '海边灯塔',
    position: 0.82,
    shade: '#216069',
    rule: '#62857e',
    hint: '今天的海风，闻起来像……',
  },
  {
    name: '秋',
    place: '红叶列车',
    position: 0.35,
    shade: '#9d4a26',
    rule: '#a17347',
    hint: '下一站，我想去……',
  },
  {
    name: '冬',
    place: '雪夜邮局',
    position: 0.8,
    shade: '#394f80',
    rule: '#747f9c',
    hint: '窗外下雪了。我想告诉你……',
  },
]
const song = '"Noto Serif CJK SC","Songti SC",SimSun,serif'
const hand = '500 35px "Caveat Labels","Caveat Variable",cursive'
const dateType = '600 15px "Cormorant Numerals",Georgia,serif'
const face = writingSize + 'px ' + song
const tau = Math.PI * 2

export async function supplies() {
  const text =
    document.fonts &&
    Promise.allSettled([
      document.fonts.load(hand, 'Dear future,'),
      document.fonts.load(dateType, '0123456789.'),
    ])
  const formats = document.createElement('picture')
  const avif = document.createElement('source')
  avif.type = 'image/avif'
  avif.srcset = landscape
  const picture = new Image()
  formats.append(avif, picture)
  picture.decoding = 'async'
  picture.src = fallback
  try {
    await picture.decode()
  } catch (error) {
    if (picture.currentSrc === picture.src) throw error
    avif.remove()
    picture.src = fallback
    await picture.decode()
  }
  await text
  return picture
}

function diagonal(g: Pen, length: number) {
  g.save()
  g.beginPath()
  g.rect(0, 0, length, 6)
  g.clip()
  g.lineWidth = 10
  for (let i = -1; i < length / 27; i++) {
    g.strokeStyle = i % 2 ? '#b6624e' : '#567b85'
    g.beginPath()
    g.moveTo(i * 27 - 5, 7)
    g.lineTo(i * 27 + 4, -1)
    g.stroke()
  }
  g.restore()
}

function mark(g: Pen) {
  // A broken double cancellation with a paper glider in the centre.
  g.save()
  g.translate(289, 89)
  g.rotate(-0.19)
  g.globalAlpha = 0.84
  g.strokeStyle = g.fillStyle = '#a45239'
  g.lineWidth = 0.9
  g.setLineDash([17.4, 0.3, 7.4, 0.4])
  for (const r of [33, 30.7, 21.2]) {
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    g.stroke()
  }
  g.lineWidth = 1.1
  for (let n = -2; n <= 2; n++) {
    const y = n * 5.5
    g.beginPath()
    g.moveTo(35, y)
    g.bezierCurveTo(59, y - 9, 63, y + 9, 83, y)
    g.stroke()
  }
  g.stroke(new Path2D('M-13 0L14 -11L1 14L-2 5L-13 0ZM-2 5L14 -11L-5 4L-6 10L-1 8'))
  g.font = '600 6.8px ' + song
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const [i, c] of [...'小小的镜头'].entries()) {
    g.save()
    g.rotate((i - 2) * 0.44)
    g.fillText(c, 0, -25.7)
    g.restore()
  }
  g.font = 'bold 5.7px Georgia,serif'
  for (const [i, c] of [...'AIR MAIL'].entries()) {
    g.save()
    g.rotate((3.5 - i) * 0.21)
    g.fillText(c, 0, 25.6)
    g.restore()
  }
  for (const x of [-26, 26]) {
    g.beginPath()
    g.arc(x, 0, 1.35, 0, tau)
    g.fill()
  }
  g.restore()
}

export function souvenir(g: Pen, art: HTMLImageElement, index: number, size: number) {
  const theme = seasons[index]
  g.save()
  g.scale(size / 78, size / 78)
  const edge = new Path2D()
  edge.rect(0, 0, 78, 96)
  // Keep the holes of the perforation isolated from the backing sheet.
  for (const x of [0, 78])
    for (let i = 3; i < 96; i += 6) {
      edge.moveTo(x + 1.55, i)
      edge.arc(x, i, 1.55, 0, tau)
    }
  for (const y of [0, 96])
    for (let i = 3; i < 78; i += 6) {
      edge.moveTo(i + 1.55, y)
      edge.arc(i, y, 1.55, 0, tau)
    }
  g.clip(edge, 'evenodd')
  g.fillStyle = '#fff8e7'
  g.fillRect(0, 0, 78, 96)
  g.strokeStyle = '#b8a98d'
  g.lineWidth = 0.85
  g.stroke(edge)
  g.fillStyle = theme.shade
  g.fillRect(5, 5, 68, 86)
  const w = art.naturalWidth,
    h = art.naturalHeight / 4
  g.drawImage(art, theme.position * w - h * 0.455, index * h + 0.045 * h, h * 0.91, h * 0.91, 7, 7, 64, 64)
  g.fillStyle = '#fff7df'
  g.font = '600 12.3px ' + song
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('童 年 · ' + theme.name, 39, 80)
  g.restore()
}

function heading(g: Pen, theme: number, date: string) {
  g.save()
  g.fillStyle = seasons[theme].shade
  g.font = hand
  g.translate(margin, 73)
  g.rotate(-0.049)
  g.fillText('Dear future,', 0, 0, 199)
  g.lineWidth = 1.25
  g.strokeStyle = '#d89b40'
  g.stroke(new Path2D('M63 7 Q103 0 141 5 Q100 5 84 11'))
  g.restore()
  g.save()
  g.font = dateType
  g.fillStyle = '#795f43'
  if (date) g.fillText(date.replaceAll('.', ' . '), margin, 101)
  else {
    g.strokeStyle = '#946344'
    g.lineWidth = 0.6
    for (const [offset, width] of [
      [0, 38],
      [50, 19],
      [80, 19],
    ]) {
      g.beginPath()
      g.moveTo(margin + offset, 101)
      g.lineTo(margin + offset + width, 101)
      g.stroke()
      if (offset < 80) g.fillText('.', margin + offset + width + 4, 101)
    }
  }
  g.restore()
}

let grain: HTMLCanvasElement | undefined
function stock(g: Pen) {
  if (!grain) {
    grain = document.createElement('canvas')
    grain.width = grain.height = 192
    const ctx = grain.getContext('2d')
    if (!ctx) return
    const pixels = ctx.createImageData(192, 192)
    let noise = 54287
    for (let i = 0; i < pixels.data.length; i += 4) {
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
      const value = noise / 4294967296
      pixels.data[i] = value < 0.45 ? 59 : 255
      pixels.data[i + 1] = value < 0.45 ? 42 : 246
      pixels.data[i + 2] = value < 0.45 ? 29 : 217
      pixels.data[i + 3] = Math.abs(value - 0.45) * (value < 0.45 ? 42 : 74)
    }
    ctx.putImageData(pixels, 0, 0)
  }
  const pattern = g.createPattern(grain, 'repeat')
  if (!pattern) return
  g.save()
  g.scale(0.4, 0.4)
  g.fillStyle = pattern
  g.fillRect(0, 0, W * 2.5, H * 2.5)
  g.restore()
}

export function linesOf(g: Pen, text: string) {
  g.save()
  g.font = face
  const lines = typeset(text, (s) => g.measureText(s).width)
  g.restore()
  return lines
}

export function words(g: Pen, lines: string[]) {
  g.save()
  g.font = face
  g.fillStyle = '#323845'
  g.textBaseline = 'middle'
  lines
    .slice(0, maxLines)
    .forEach((line, i) => g.fillText(line, margin, bodyTop + lineHeight * (i + 0.5) + 1, writingWidth))
  g.restore()
}

export function paper(canvas: HTMLCanvasElement, scale: number) {
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const pen = canvas.getContext('2d')
  if (!pen || pen.isContextLost?.()) throw Error('canvas')
  pen.scale(canvas.width / W, canvas.height / H)
  return pen
}

export function border(g: Pen, back = false) {
  g.save()
  g.fillStyle = '#fff9e9'
  g.fillRect(0, 0, W, H)
  g.save()
  g.translate(3, 3)
  for (let n = 0; n < 4; n++) {
    const length = (n % 2 ? H : W) - 6
    diagonal(g, length)
    g.translate(length, 0)
    g.rotate(Math.PI / 2)
  }
  g.restore()
  g.strokeStyle = back ? '#bcae87' : '#b9a388'
  g.lineWidth = 0.6
  g.strokeRect(12.3, 12.3, W - 24.6, H - 24.6)
  stock(g)
  g.restore()
}

export function ground(g: Pen, art: HTMLImageElement, { season, written }: Letter) {
  border(g)
  g.save()
  g.lineWidth = 0.65
  g.strokeStyle = seasons[season].rule
  g.globalAlpha = 0.54
  for (let n = 1; n <= maxLines; n++) {
    const y = bodyTop + lineHeight * n - 2
    g.beginPath()
    g.moveTo(margin, y)
    g.lineTo(W - margin, y)
    g.stroke()
  }
  g.restore()
  g.save()
  g.globalCompositeOperation = 'multiply'
  const band = art.naturalHeight / 4
  g.drawImage(art, 0, band * season + 1, art.naturalWidth, band - 2, 14, 480, W - 28, 97)
  g.restore()
  heading(g, season, written)
  g.save()
  g.translate(320, 24)
  g.rotate(0.056)
  souvenir(g, art, season, 70)
  g.restore()
  mark(g)
  g.save()
  g.strokeStyle = seasons[season].shade
  g.lineWidth = 0.86
  g.globalAlpha = 0.76
  g.setLineDash([2, 3])
  g.stroke(new Path2D('M21 469 C47 445 92 479 109 461 C124 445 83 443 94 460 C107 479 142 451 181 463'))
  g.setLineDash([])
  g.stroke(new Path2D('M180 460 L198 459 L183 469 L184 464 L180 460 M184 464 L198 459'))
  g.font = '500 17px "Caveat Labels","Caveat Variable",cursive'
  g.textAlign = 'right'
  g.fillStyle = seasons[season].shade
  g.fillText('Childhood in Light', W - margin, 467)
  g.restore()
}

export function keepsake(
  art: HTMLImageElement,
  draft: Letter,
  scale = 5,
  reverse = false,
  page = document.createElement('canvas'),
) {
  const pen = paper(page, scale)
  if (reverse) border(pen, true)
  else {
    // Leave room for a handwritten date on blank take-home sheets.
    ground(pen, art, draft.text.trim() || draft.strokes.length ? draft : { ...draft, written: '' })
    const lines = linesOf(pen, draft.text)
    if (lines.length > maxLines) throw Error('overflow')
    words(pen, lines)
    for (const item of draft.strokes) stroke(pen, item)
  }
  return page
}
