import { dyes, outline, plate, roll, type Plate, type Tint } from './inks'
import { rail } from './rail'
import { theatre } from './theatre'
import { books } from './books'
import { gallery } from './gallery'
import { garden } from './garden'
import { post } from './post'
import { star } from './land'

const leaves = [
  [gallery, 'Through my eyes'],
  [garden, 'Little artists'],
  [rail, 'The Memory Line'],
  [books, 'Growing up'],
  [theatre, 'Little cinema'],
  [post, 'Dear future'],
] as const
export const ticketW = 448
export const ticketH = 688
const stub = 578
const masthead = '500 31px "Caveat Labels"'
const serial = '600 48px "Cormorant Numerals"'
const song = '"Noto Serif CJK SC","Songti SC",SimSun,serif'
const harbour =
  'M0 395V168Q0 38 122 17Q169 10 200 0Q231 10 278 17Q400 38 400 168V395Q400 400 395 400H5Q0 400 0 395Z'
const paper = new Path2D(
  'M17 2H431Q446 2 446 17V565A13 13 0 0 0 446 591V671Q446 686 431 686H17Q2 686 2 671V591A13 13 0 0 0 2 565V17Q2 2 17 2Z',
)

export async function loadType() {
  if (!document.fonts) return
  let timer = 0
  try {
    await Promise.race([
      Promise.allSettled([
        document.fonts.load(masthead, 'Childhood in Light'),
        document.fonts.load(serial, '0123456'),
      ]),
      new Promise<void>((ok) => {
        timer = window.setTimeout(ok, 1400)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

function inscription(p: Plate, index: number, name: string) {
  const { ctx, tone, line, shape, dot, group } = p
  function label(text: string, x: number, y: number, font: string, tint: Tint, width: number, tracking = 0) {
    ctx.font = font
    ctx.fillStyle = p.mask === outline ? '#343b3c' : tone(tint)
    ctx.textAlign = 'center'
    if (!tracking) return ctx.fillText(text, x, y, width)
    const span = ctx.measureText(text).width + (text.length - 1) * tracking
    ctx.save()
    ctx.translate(x, y)
    if (span > width) ctx.scale(width / span, 1)
    let pos = -span / 2
    for (const glyph of text) {
      const w = ctx.measureText(glyph).width
      ctx.fillText(glyph, pos + w / 2, 0)
      pos += w + tracking
    }
    ctx.restore()
  }
  label('童年漫游', 224, 45, '600 23px ' + song, 'ink', 181, 11)
  label(name, 224, 516, '600 44px ' + song, 'ink', 255, 7)
  group(224, 550, 1, () => label(leaves[index][1], 0, 0, masthead, 'rust', 296), -3)
  for (const dir of [1, -1])
    group(
      dir === 1 ? 0 : 448,
      0,
      1,
      () => {
        line('M34 33H115M42 39H102', 'ink', 1.6)
        star(p, 127, 35, 8, 'red')
        shape('M28 63V176Q32 98 128 63Z', 'ink')
        shape('M31 66V127Q49 85 94 66Z', 'water')
        star(p, 46, 83, 13, 'paper')
        star(p, 63, 75, 5, 'sun')
        line('M35 154Q42 94 120 66', 'paper', 1.2)
        line('M28 500H60M34 506H63', 'teal', 1.8)
        star(p, 74, 502, 13, 'red')
      },
      0,
      dir,
    )
  label('No.', 53, 641, '500 32px "Caveat Labels", cursive', 'ink', 55)
  label('0' + (index + 1), 105, 644, serial, 'red', 64, 2)
  line('M157 604V658', 'ink', 1.25)
  label('Childhood in Light', 268, 644, masthead, 'ink', 196)
  for (const [i, c] of dyes.entries())
    dot(390 + (i % 2) * 15, 624 + Math.floor(i / 2) * 15, 6, c, p.mask === outline ? 'ink' : undefined, 1.5)
}

function grain() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 220
  const g = canvas.getContext('2d')
  if (!g) return
  const rand = roll(37291)
  const pixels = g.createImageData(220, 220)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const bright = rand() > 0.44
    pixels.data[i] = bright ? 255 : 52
    pixels.data[i + 1] = bright ? 246 : 38
    pixels.data[i + 2] = bright ? 214 : 30
    pixels.data[i + 3] = Math.floor(rand() ** 2 * (bright ? 45 : 26))
  }
  g.putImageData(pixels, 0, 0)
  return canvas
}
let fibres: HTMLCanvasElement | undefined
export function ticket(
  canvas: HTMLCanvasElement,
  index: number,
  name: string,
  mask: number,
  scale = 2,
  texture = true,
) {
  canvas.width = ticketW * scale
  canvas.height = ticketH * scale
  const g = canvas.getContext('2d')
  if (!g || g.isContextLost?.()) throw Error('paper')
  g.save()
  g.scale(scale, scale)
  const p = plate(g, mask)
  const { box, group, crop, line } = p
  g.clip(paper)
  box(0, 0, ticketW, ticketH, 'paper')
  g.lineWidth = 2.1
  g.strokeStyle = mask === outline ? '#777' : '#baa674'
  g.stroke(paper)
  const border =
    'M27 14H421Q434 14 434 27V548Q417 556 417 578Q417 600 434 608V661Q434 674 421 674H27Q14 674 14 661V608Q31 600 31 578Q31 556 14 548V27Q14 14 27 14Z'
  line(border, 'ink', 2)
  g.setLineDash([6, 6])
  line('M23 ' + stub + 'H425', 'dusk', 1.55)
  g.setLineDash([])
  group(24, 61, 1, () => {
    crop(harbour, () => leaves[index][0](p))
    line(harbour, 'ink', 3.2)
  })
  inscription(p, index, name)
  // A separate high-frequency stock pattern avoids per-pixel work on the
  // 4.9 megapixel souvenir. Ink and lettering stay sharp on the final sheet.
  // A4 already has its own grain. Keeping the proof untextured makes the
  // page much smaller and spares ink when printing at home.
  if (texture && mask !== outline) fibres ??= grain()
  const pattern = texture && mask !== outline && fibres && g.createPattern(fibres, 'repeat')
  if (pattern) {
    g.scale(0.58, 0.58)
    g.fillStyle = pattern
    g.fillRect(0, 0, ticketW * 2, ticketH * 2)
  }
  g.restore()
}
