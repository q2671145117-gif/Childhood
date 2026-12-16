// A horizon lit by a low sun. Paint the sky and relief once. Only the
// shallow strip of water needs refreshing, and only while the letter is closed.
import { next, noise, billow, smooth, clip, mix } from './atmosphere'

type Setting = {
  width: number
  height: number
  aspect: number
  sun: number
  horizon: number
  elevation: number
}
const sq = (x: number) => x * x
function sky({ width, height, aspect, sun, horizon, elevation }: Setting) {
  const image = new Uint8ClampedArray(width * height * 4)
  const r = aspect < 0.94 ? 0.036 : 0.041
  const distant = new Float32Array(width)
  const shore = new Float32Array(width)
  for (let i = 0; i < width; i++) {
    const x = (i / width - sun) * aspect
    const side = clip(Math.abs(x) * 2.65)
    const ridge = Math.max(0, 0.48 + billow(x * 9.2, 39) * 0.77 + noise(x * 140, 16) * 0.07)
    distant[i] = side * (0.023 + ridge * 0.068)
    shore[i] =
      Math.max(0, side - 0.18) * (0.034 + 0.117 * billow(x * 6.3, 82) + 0.015 * noise(x * 167, 13)) + 0.001
  }
  for (let j = 0; j < height; j++) {
    const v = (1 - j / height) * horizon
    const rest = v / horizon
    const low = smooth(clip(rest * 2.05))
    const high = smooth(clip(rest * 1.77 - 0.62))
    const band = Math.max(0, 1 - rest * 0.9)
    for (let i = 0; i < width; i++) {
      const x = (i / width - sun) * aspect
      const dist = Math.sqrt(x * x + sq(v - elevation))
      const direction = Math.atan2(v - elevation, x)
      const haze = Math.exp(-sq(x * 1.17))
      const light = Math.exp(-dist * 3.5)
      const corona = Math.exp(-dist * 13.2)
      const spread = Math.exp(-dist * 28)
      const ray = noise(direction * 6.2, 17) + 0.6 * noise(direction * 12.8, 14)
      const lum = light * (1 + ray * 0.08)
      const film = (next() + next() - 1) * 6
      const foam = billow(x * 2.45 + 1.1, v * 4.4 + 6.7)
      const vapor = noise(x * 2.2, v * 6.8 + 29)
      const cloud = billow(x * 4.3 + foam * 0.28, v * 21 + x * 0.88 + foam * 0.78)
      const tuft =
        smooth(clip((cloud + vapor * 0.32 + 0.22 * foam - 0.11) * 3.5)) * clip((dist - r - 0.004) * 6.9)
      const tracer = smooth(clip((cloud + vapor * 0.26 + 0.72 * foam + 0.12) * 1.8))
      const edge = clip((0.19 - Math.abs(cloud + vapor * 0.32 + 0.22 * foam - 0.08)) * 5.4)
      const hit = band * edge * tracer * (0.2 + lum * 1.05) * clip((dist - r) * 12)
      const smoke = clip(0.6 + foam + 0.38 * vapor)
      let red = mix(mix(210, 211, low), 55, high) + band * haze * 30 + film
      let green = mix(mix(117, 135, low), 75, high) + band * haze * 24 + film
      let blue = mix(mix(107, 139, low), 108, high) + band * haze * 4 + film
      // High haze catches more of the cool pink light than the ridges do.
      red += smoke * 16 + tracer * 13 - tuft * 35 + hit * 72 + lum * 74 + corona * 82
      green += smoke * 8 + tracer * 2 - tuft * 27 + hit * 42 + lum * 53 + corona * 100 + spread * 89
      blue += smoke * 8 - tracer * 5 - tuft * 11 + hit * 25 + lum * 10 + corona * 60 + spread * 125
      const disc = clip(((r - dist) * width) / aspect + 0.5)
      red = mix(red, 255, disc)
      green = mix(green, 255, disc)
      blue = mix(blue, 236 + film, disc)
      const fog = Math.exp(-v * 32)
      if (v < distant[i]) {
        red = 124 + fog * 68 + lum * 95 + film
        green = 93 + fog * 22 + lum * 44 + film
        blue = 107 + fog * 14 + lum * 11 + film
      }
      if (v < shore[i]) {
        red = 78 + fog * 61 + lum * 108 + film
        green = 65 + fog * 29 + lum * 41 + film
        blue = 83 + fog * 15 + lum * 17 + film
      }
      const k = (j * width + i) * 4
      image[k] = red
      image[k + 1] = green
      image[k + 2] = blue
      image[k + 3] = 255
    }
  }
  return image
}

// Orthogonal phase fields for the capillary ripples and the much slower
// swell. Rows close to the horizon are compressed in viewing distance.
function tide({ width, height, aspect, sun, horizon }: Setting) {
  const n = width * height
  const waves = new Float32Array(n * 4)
  const base = new Uint8ClampedArray(n * 4)
  const shine = new Float32Array(n)
  for (let j = 0; j < height; j++) {
    const v = j / height
    const depth = v * (1 - horizon)
    const near = Math.sqrt(v)
    const z = 10.8 * Math.log(0.035 + depth)
    const lens = 1 / (0.18 + depth)
    for (let i = 0; i < width; i++) {
      const x = (i / width - sun) * aspect
      const u = x * lens
      const k = j * width + i
      const wide = noise(u * 1.95, z * 1.7)
      const f = 2.7 * z + 0.47 * wide + 0.72 * noise(u * 2, z) + 0.12 * u
      const a = u * 4.1
      const q = noise(a * 11, f * 7) * 1.84
      waves[k * 4] = noise(a, f) * 0.96 + 0.48 * noise(a * 2, f * 1.92)
      waves[k * 4 + 1] = noise(a + 8.1, f + 6.3) * 0.95 + 0.47 * noise(a * 2 + 2, f * 1.92 + 2)
      waves[k * 4 + 2] = noise(a * 4, f * 3.17) * 0.76 + q * 0.16
      waves[k * 4 + 3] = noise(a * 4 + 42, f * 3.17 + 95) * 0.76 + noise(a * 13, f * 7 + 1) * 0.32
      const distance = x + 0.058 * near * (0.24 * wide + noise(u * 12, z * 7))
      const vertical = Math.exp(-sq(distance / (0.028 + 0.105 * near)))
      const glow = Math.exp(-sq(x / (0.23 + 0.21 * near)))
      const warmth = glow * (1 - 0.3 * near)
      const deep = near * (1 + v) * 0.5
      const rough = wide * 32 + q * 8
      base[k * 4] = 183 - 141 * deep + 55 * warmth + vertical * 59 + rough
      base[k * 4 + 1] = 110 - 68 * deep + 31 * warmth + vertical * 24 + rough * 0.78
      base[k * 4 + 2] = 111 - 36 * deep - 7 * warmth + rough * 0.66
      base[k * 4 + 3] = 255
      shine[k] = vertical * (1.01 - near * 0.23) + 0.12 * glow
    }
  }
  return (out: Uint8ClampedArray, t: number) => {
    const a = Math.cos(t * 1.35),
      b = Math.sin(t * 1.35)
    const c = Math.cos(t * 2.6),
      d = Math.sin(t * 2.6)
    for (let k = 0, j = 0; k < n; k++, j += 4) {
      const normal = a * waves[j] + b * waves[j + 1] + c * waves[j + 2] + d * waves[j + 3]
      const sun = shine[k]
      const light = clip((sun * (normal + 1.18) - 0.81) * 3.6)
      const sparkle = light * light * light
      const reflected = normal * (79 + sun * 46)
      out[j] = base[j] + reflected + sparkle * 194 + sun * 32
      out[j + 1] = base[j + 1] + reflected * 0.74 + sparkle * 115 + sun * 16
      out[j + 2] = base[j + 2] + reflected * 0.56 + sparkle * 73
      out[j + 3] = 255
    }
    return out
  }
}

let frame: ReturnType<typeof tide>
self.onmessage = ({ data }) => {
  if (data.settings) {
    const { settings } = data
    if (data.first) {
      // Establish light and colour promptly even on a slow phone. The same
      // noise field is then developed at the display resolution.
      const width = Math.ceil(settings.width * 0.26),
        height = Math.ceil(settings.height * 0.26)
      const waterWidth = Math.ceil(data.water.width * 0.3),
        waterHeight = Math.ceil(data.water.height * 0.3)
      const top = sky({ ...settings, width, height })
      const small = tide({ ...settings, width: waterWidth, height: waterHeight })
      const surface = small(new Uint8ClampedArray(waterWidth * waterHeight * 4), 0)
      self.postMessage(
        { preview: { width, height, waterWidth, waterHeight }, top, surface },
        { transfer: [top.buffer, surface.buffer] },
      )
    }
    const top = sky(settings)
    self.postMessage({ top }, { transfer: [top.buffer] })
    frame = tide({ ...settings, ...data.water })
  }
  if (data.surface) {
    const surface = frame(data.surface, data.t)
    self.postMessage({ surface }, { transfer: [surface.buffer] })
  }
}
