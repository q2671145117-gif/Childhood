// One small print travels as a unit, including the glimmers around it.
// No image sampling, frame loop or full-viewport canvas.
type Lettering = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
type Point = { x: number; y: number; angle: number; scale: number; opacity: number }
type Grain = { x: number; y: number; radius: number; opacity: number }
type Track = {
  kind: 'seed' | 'star' | 'glow' | 'dust'
  size: number
  radius: number
  grains: Grain[]
  points: Point[]
  duration: number
  phase: number
}
const tau = Math.PI * 2
const unit = (n: number) => n - Math.floor(n)
const smooth = (n: number) => {
  const t = Math.min(1, Math.max(0, n))
  return t * t * (3 - 2 * t)
}

// Divide the two margins around the actual masthead. On a portrait print
// the lettering is often at the top. On a desktop it can move to either side.
export function windTracks(w: number, h: number, ink: Lettering) {
  const tracks: Track[] = []
  if (w < 250 || h < 310) return tracks
  const narrow = w < 700 || h < 490
  const count = narrow ? 10 : 18
  const vertical = w <= h
  const centre = (ink.left + ink.right) * 0.5
  const top = Math.min(h * 0.29, Math.max(91, h * 0.145))
  const bottom = h - Math.min(h * 0.32, Math.max(110, h * 0.164))
  const reach = Math.min(31, w * 0.043, h * 0.049)
  const flutter = Math.min(w * 0.017, h * 0.024, 23)
  for (let i = 0; i < count; i++) {
    const seed = i === 2 || (!narrow && i === 9)
    const star = i === 1 || i === 6 || i === 11 || i === 14
    const glow = !seed && !star && i % 4 === 0
    const west = i % 2 === 0
    // Let the brightest marks stay near the words or below the scene.
    // A portrait crop leaves less sky on both sides.
    const far = west ? centre > w * 0.51 : centre < w * 0.49
    const reserved = far || vertical
    const low = reserved && (star || seed)
    const drift = unit(i * 0.618034 + 0.11)
    const weight = unit(i * 0.381966 + 0.62)
    const lean = unit(i * 0.78945 + 0.43)
    const sparkle = unit(i * 0.25143 + 0.21)
    const turn = tau * drift
    const size = seed
      ? narrow
        ? Math.min(23, w * 0.062)
        : i === 2
          ? 32
          : 24
      : star
        ? Math.min(w * 0.047, 15 + 9 * weight)
        : glow
          ? 12 + 14 * weight
          : 3.6 + 4.8 * weight
    const grains: Grain[] = []
    if (!seed) {
      const dots = 1 + Number(i % 3 === 0)
      for (let j = 0; j < dots; j++) {
        const a = turn + 2.6 * j
        const d = reach * (0.56 + 0.28 * j + 0.1 * sparkle)
        grains.push({
          x: d * Math.cos(a),
          y: d * Math.sin(a),
          radius: glow ? 2.2 + lean * 2.5 : 1.4 + weight * 1.22,
          opacity: glow ? 0.94 : 0.76 - j * 0.12,
        })
      }
    }
    const radius =
      Math.ceil(
        1.17 * Math.max(size * (seed ? 0.84 : 0.5), ...grains.map((g) => Math.hypot(g.x, g.y) + g.radius)),
      ) + 1
    const space = west ? ink.left : w - ink.right
    const minX = radius + 2
    let maxX = w * (reserved ? (low ? 0.197 : 0.147) : 0.24) - radius
    if (maxX <= minX) continue
    const above = vertical && west && star && ink.top > top + radius * 2 + 22
    // Even in a short landscape, do not send the brighter points back
    // across the middle of a portrait to make room for a long arc.
    const floor = Math.max(top, Math.min(h * 0.61, bottom - 2 * radius - 14))
    let from = (low && !above ? floor : top) + radius
    const to = (above ? ink.top - 11 : bottom) - radius
    const close = space < maxX + radius + 10
    let limit = close ? Math.min(to, ink.top - radius - 12) : to
    let resume = close ? Math.max(from, ink.bottom + radius + 12) : to
    // In short landscapes only the narrow outer margin may be free.
    if (limit - from < 11 && to - resume < 11) {
      maxX = Math.min(maxX, space - 12 - radius)
      if (maxX <= minX) continue
      from = top + radius
      limit = resume = to
    }
    const first = limit - from,
      second = to - resume
    // Keep a whole arc on one side of the title, including soft halos.
    const upper =
      first > 10 &&
      (second < 11 || (seed ? first > second : unit(i * 0.43 + 0.32) < first / (first + second)))
    const start = upper ? from : resume
    const end = upper ? limit : to
    if (end - start < 8) continue
    const base = seed
      ? narrow
        ? 0.79
        : west
          ? 0.36
          : 0.68
      : unit(0.71 + Math.floor(i / 2) * 0.618034 + (west ? 0 : 0.39))
    const y0 = start + (end - start) * (0.14 + base * 0.72)
    const x0 = minX + (maxX - minX) * (seed ? 0.47 : 0.2 + 0.58 * lean)
    const current = Math.min(flutter * (seed ? 1 : 0.35 + 0.65 * weight), (end - start) * 0.09)
    const span = Math.min((maxX - minX) * 0.65, w * (seed ? 0.113 : 0.03 + 0.069 * weight))
    const rise = Math.min(h * (seed ? 0.14 : 0.095 + 0.093 * lean), (end - start) * 0.48)
    const steps = seed ? 28 : 16
    const points: Point[] = []
    for (let j = 0; j <= steps; j++) {
      const time = j / steps
      const wind = tau * (seed ? 1.12 : 0.8 + drift * 0.5) * time
      const horizontal = span * (time - 0.5) + current * Math.sin(wind + turn)
      const vertical =
        current * (0.76 * Math.sin(wind * 0.87 + turn) + 0.44 * Math.sin(wind * 1.53 + turn * 0.4))
      const x = Math.min(maxX, Math.max(minX, x0 + (west ? 1 : -1) * horizontal))
      const y = Math.min(end, Math.max(start, y0 + (seed ? 1 : -1) * rise * (time - 0.5) + vertical))
      const angle = seed
        ? 14 + 18 * Math.cos(wind + turn) + 9 * Math.sin(wind * 1.71 + turn)
        : 9 * Math.sin(wind + turn)
      const pulse = 0.5 + 0.5 * Math.cos(wind + turn)
      const strength = seed ? 0.84 : star ? 0.98 : glow ? 0.35 : 0.62 + 0.36 * sparkle
      const opacity =
        (reserved && !low ? 0.55 : 1) *
        strength *
        smooth(time / 0.19) *
        smooth((1 - time) / 0.23) *
        (seed ? 0.86 + 0.14 * pulse : star ? 0.56 + 0.44 * pulse : 0.42 + 0.58 * pulse * pulse)
      const scale = seed ? 0.94 + 0.09 * pulse : star ? 0.72 + 0.42 * pulse : 0.77 + 0.39 * pulse
      points.push({ x: west ? x : w - x, y, angle, scale, opacity })
    }
    tracks.push({
      kind: seed ? 'seed' : star ? 'star' : glow ? 'glow' : 'dust',
      size,
      radius,
      grains,
      points,
      duration: seed ? 19800 : 9500 + 8850 * drift,
      phase: unit(0.49 + 0.38347 * i),
    })
  }
  return tracks
}
