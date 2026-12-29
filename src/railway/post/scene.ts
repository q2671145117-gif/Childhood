// The lens has no access to exhibition photographs, the screen or a camera.
// The source plates are the same local gouaches as the train window.
import sky from '../art/sky.webp'
import clouds from '../art/clouds.webp'
import hills from '../art/hills.webp'
import bay from '../art/bay.webp'
import lanterns from '../art/lanterns.webp'
import glitter from '../art/glitter.webp'
import water from '../art/water.webp'
import { brush, seasonFor } from '../Seasons'

type Paint = CanvasRenderingContext2D
export type Framing = { portrait: boolean; focus: number; night: boolean }
export type Scene = Awaited<ReturnType<typeof scenery>>
const tau = 2 * Math.PI

function develop(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('plate'))
    img.src = url
  })
}
export async function scenery(day: string, night: boolean) {
  const season = seasonFor(Number(day.slice(5, 7)))
  const [land, mountains, ocean, silver, vapour, grass, lights, stars] = await Promise.all([
    develop(bay),
    develop(hills),
    develop(water),
    develop(glitter),
    develop(clouds),
    develop(brush[season]),
    night ? develop(lanterns) : undefined,
    night ? develop(sky) : undefined,
  ])
  return { season, land, mountains, ocean, silver, vapour, grass, lights, stars }
}

function stops<G extends CanvasGradient>(g: G, colors: [number, string][]) {
  for (const [at, c] of colors) g.addColorStop(at, c)
  return g
}

function disc(ctx: Paint, x: number, y: number, r: number, fill: CanvasGradient | string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}
function glow(ctx: Paint, x: number, y: number, rx: number, ry: number, c: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  const g = stops(ctx.createRadialGradient(0, 0, 0, 0, 0, 1), [
    [0, c],
    [1, c.slice(0, 7) + '00'],
  ])
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function composition({ portrait, focus }: Framing) {
  const w = portrait ? 2000 / 3 : 1500
  const turn = (focus - 50) / 100
  const horizon = portrait ? 622 : 594
  const span = portrait ? 2560 : 3130
  const sun = w * (0.686 - turn * 0.42)
  const lamp = w * (0.225 - turn * 1.53)
  const sx = lamp - (span * 365) / 3000
  return { w, turn, sun, lamp, sx, horizon, span, beam: horizon - (0.049 - 95 / 3000) * span }
}

// Render in a space 1,000 units high. The parallel strips slide by different
// amounts as the reader frames the bay. Only redraw this layer on a turn.
export function coast(ctx: Paint, art: Scene, view: Framing, angle = 0) {
  const { night, portrait } = view
  const { w, turn, sun, sx, horizon, span } = composition(view)
  const skyY = horizon - (portrait ? 173 : 181)
  const wash = (start: number, colors: [number, string][]) => {
    ctx.fillStyle = stops(ctx.createLinearGradient(0, start, 0, 1000), colors)
    ctx.fillRect(0, start, w, 1000 - start)
  }
  const strip = (img: HTMLImageElement, x: number, y: number, size: number, h: number, alpha = 1) => {
    ctx.save()
    ctx.globalAlpha = alpha
    const left = ((x % size) + size) % size
    ctx.drawImage(img, left - size, y, size + 0.35, h)
    if (left < w) ctx.drawImage(img, left, y, size + 0.35, h)
    ctx.restore()
  }
  ctx.save()
  if (night) {
    wash(0, [
      [0, '#0d1b37'],
      [0.22, '#284d79'],
      [0.44, '#967699'],
      [0.62, '#ffa483'],
    ])
    glow(ctx, sun, horizon, w * 0.62, 440, '#fcbaa585')
    if (art.stars) {
      ctx.globalCompositeOperation = 'screen'
      const span = Math.max(w, 1850)
      ctx.drawImage(art.stars, (w - span) * 0.51 - turn * 125, 0, span, 485)
      ctx.globalCompositeOperation = 'source-over'
    }
  } else {
    wash(0, [
      [0, '#4384b0'],
      [0.25, '#a6cfd8'],
      [0.475, '#ffe7c9'],
      [0.64, '#f9b89b'],
    ])
    glow(ctx, sun, horizon, w, 675, '#ffc476cc')
  }
  strip(
    art.vapour,
    -274 - turn * 344 + 34 * Math.sin(angle),
    portrait ? 42 : -35,
    2670,
    665,
    night ? 0.28 : 0.94,
  )
  if (night) {
    ctx.fillStyle = stops(ctx.createLinearGradient(0, 0, 0, horizon), [
      [0, '#10182e00'],
      [0.59, '#2426440e'],
      [1, '#0d1c3781'],
    ])
    ctx.fillRect(0, 0, w, horizon)
  }
  glow(ctx, sun, skyY, night ? 179 : 380, night ? 179 : 350, night ? '#cab8ff79' : '#ffdb62dd')
  glow(ctx, sun, skyY, night ? 91 : 138, night ? 91 : 138, night ? '#fff2dfab' : '#fff3b9f1')
  disc(ctx, sun, skyY, night ? 42 : 58, night ? '#fff8e6' : '#fffde4')
  if (night) {
    glow(ctx, sun - 11, skyY - 6, 24, 17, '#e4b87e66')
    glow(ctx, sun + 13, skyY + 15, 12, 14, '#dab68a45')
    glow(ctx, sun + 12, skyY - 20, 13, 16, '#e9be8870')
  }
  strip(art.mountains, -438 - turn * w * 0.42, horizon - 252, 2330, 253, night ? 0.95 : 0.91)
  if (night) {
    const y = horizon - 232
    ctx.fillStyle = stops(ctx.createLinearGradient(0, y, 0, horizon), [
      [0, '#1f214000'],
      [1, '#092341a6'],
    ])
    ctx.fillRect(0, y, w, horizon - y)
  }
  if (night)
    wash(horizon, [
      [0, '#5c7da2'],
      [0.34, '#2d496f'],
      [0.8, '#182d50'],
      [1, '#162645'],
    ])
  else
    wash(horizon, [
      [0, '#8cbecb'],
      [0.32, '#418ba3'],
      [0.66, '#28677b'],
      [1, '#163752'],
    ])
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, horizon, w, 1000)
  ctx.clip()
  glow(ctx, sun, horizon, portrait ? 420 : 675, 474, night ? '#dd9886ad' : '#ffc580ee')
  ctx.globalCompositeOperation = 'overlay'
  strip(
    art.ocean,
    -130 - turn * w * 0.65 + 19 * Math.sin(angle * 2),
    horizon,
    1825,
    1000 - horizon + 9 * (1 - Math.cos(angle * 3)),
    night ? 0.38 : 0.82,
  )
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = night ? 0.63 : 0.93
  const r = portrait ? 228 : 302
  ctx.drawImage(art.silver, sun - r + 6 * Math.sin(angle * 3), horizon, 2 * r, 348 + 10 * Math.sin(angle * 4))
  ctx.restore()
  const bayY = horizon - span * 0.049
  strip(art.land, sx, bayY, span, span * 0.12)
  if (night) {
    ctx.fillStyle = stops(ctx.createLinearGradient(0, bayY, 0, 915), [
      [0, '#0f213d00'],
      [0.44, '#0e203568'],
      [1, '#0f294a18'],
    ])
    ctx.fillRect(0, bayY, w, 1000 - bayY)
    if (art.lights) strip(art.lights, sx, bayY, span, span * 0.12)
  }
  ctx.globalCompositeOperation = 'screen'
  glow(ctx, sun, skyY, night ? 400 : 768, night ? 306 : 514, night ? '#ffcc850e' : '#ffb16183')
  ctx.globalCompositeOperation = 'source-over'
  strip(art.grass, -421 - turn * w * 1.62 + 5 * Math.sin(angle * 4), 810, 2070, 200, night ? 0.83 : 1)
  if (night) {
    ctx.fillStyle = stops(ctx.createLinearGradient(0, 803, 0, 947), [
      [0, '#10264b00'],
      [1, '#0d203fa8'],
    ])
    ctx.fillRect(0, 803, w, 200)
  }
  const shade = stops(
    ctx.createRadialGradient(w * 0.48, 452, 160, w * 0.48, 452, Math.hypot(w * 0.57, 614)),
    [
      [0, '#32171400'],
      [0.45, '#32171400'],
      [1, '#2e132a4d'],
    ],
  )
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, w, 1000)
  ctx.restore()
}

// The viewfinder uses real time. A moving postcard starts at that same
// exposure and advances each motion by whole cycles in one turn.
export function breeze(ctx: Paint, art: Scene, view: Framing, time: number, angle = 0) {
  const { w, turn, sun, lamp, horizon, span, beam } = composition(view)
  const { night } = view
  ctx.save()
  if (night) {
    const direction = Math.cos(time * 0.89 + angle)
    ctx.save()
    ctx.translate(lamp, beam)
    ctx.scale(direction || 0.001, 1)
    ctx.fillStyle = stops(ctx.createLinearGradient(0, 0, 0.218 * span, 0), [
      [0, '#fff18f9c'],
      [0.4, '#fff4bc44'],
      [1, '#ffebbc00'],
    ])
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(span * 0.216, -71)
    ctx.lineTo(span * 0.216, 71)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    glow(ctx, lamp, beam, 61, 61, '#ffbb37c4')
    disc(ctx, lamp, beam, 7, '#fffbd5')
    // A lone meteor crosses the viewfinder occasionally, so the shutter
    // can catch it. Freezing the exposure freezes the trail too.
    const fraction = ((time + 6 + (10 * angle) / tau) % 10) / 1.06
    if (fraction < 1) {
      const x = w * (0.95 - fraction * 0.52 - turn * 0.13)
      const y = 48 + fraction * 175
      const dx = 0.175 * w
      ctx.save()
      ctx.globalAlpha = Math.sin(Math.PI * fraction)
      ctx.strokeStyle = stops(ctx.createLinearGradient(x, y, x + dx, y - 59), [
        [0, '#fffae5'],
        [1, '#ffdfb100'],
      ])
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dx, y - 59)
      ctx.stroke()
      glow(ctx, x, y, 16, 16, '#ffdc8e8a')
      disc(ctx, x, y, 3, '#fff9e6')
      ctx.restore()
    }
    for (let n = 0; n < 12; n++) {
      const x = w * ((0.241 + n * 0.699) % 1)
      const y = 16 + 275 * ((n * 0.382) % 1)
      const power = 0.5 + 0.5 * Math.sin(n * 8.23 + time * 1.2 + 2 * angle)
      ctx.globalAlpha = power
      glow(ctx, x, y, 11, 11, '#ffc979b0')
      ctx.fillStyle = '#ffebb9'
      ctx.fillRect(x - 0.7, y - 6 * power, 1.4, 12 * power)
      ctx.fillRect(x - 5 * power, y - 0.7, 10 * power, 1.4)
    }
  }
  ctx.globalCompositeOperation = 'screen'
  for (let n = 0; n < 38; n++) {
    const y = horizon + 14 + ((n * 79) % 251)
    const x = sun + Math.sin(n * 18.3) * (28 + (y - horizon) * 0.38)
    ctx.globalAlpha = (0.49 + 0.47 * Math.sin(time * 3 + n * 10 + angle * 5)) * (night ? 0.49 : 0.76)
    disc(ctx, x, y, n % 6 === 0 ? 3 : 1.7, '#ffffc6')
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = night ? 0.77 : 0.66
  const flock = w * (0.3 - turn * 0.27) + Math.sin(time * 0.245) * 127 + 81 * Math.sin(angle)
  for (let i = 0; i < 5; i++) {
    const x = flock + (i === 3 ? 109 : i * 46)
    const y =
      (view.portrait ? 327 : 274) -
      Math.sin(time * 0.37 + 1 + angle) * 23 +
      [6, -15, 14, 39, 48][i] +
      7 * Math.sin(time * 0.6 + i * 0.54 + angle * 2)
    const wing = (1 - i * 0.11) * (6 + Math.sin(time * 2.71 + i + angle * 4) * 5)
    ctx.fillStyle = '#382e35'
    ctx.beginPath()
    ctx.moveTo(x - 21, y - wing)
    ctx.quadraticCurveTo(x - 7, y - wing, x, y)
    ctx.quadraticCurveTo(x + 13, y - wing, x + 24, y - wing * 0.6)
    ctx.quadraticCurveTo(x + 10, y - wing * 0.62, x + 1, y + 4)
    ctx.quadraticCurveTo(x - 12, y - wing * 0.64, x - 21, y - wing)
    ctx.fill()
  }
  const winter = art.season === 'winter'
  const fill = winter
    ? '#fffdf1'
    : art.season === 'spring'
      ? '#ffcfdc'
      : art.season === 'autumn'
        ? '#ffbd62'
        : '#fff7c6'
  for (let i = 0; i < 17; i++) {
    const u =
      (i * 0.73 + time * (0.034 + (i % 6) * 0.005) + (angle + (i % 4) * 0.17 * Math.sin(angle)) / tau) % 1
    const x = w * (0.5 + Math.sin(i * 2.19) * 0.57 - turn * 0.39) + Math.cos(14 * u + i) * 111
    const y = (art.season === 'summer' ? 1 - u : u) * 980
    const r = 3 + (i % 4) * 1.3
    ctx.globalAlpha = Math.sin(u * Math.PI) * 0.87
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.ellipse(
      x,
      y,
      r,
      winter ? r * 0.78 : r * 0.38,
      Math.sin(time * 0.86 + i * 8.45 + angle * 2) * 2,
      0,
      tau,
    )
    ctx.fill()
  }
  ctx.restore()
}
