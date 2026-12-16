// The clouds are a translucent relief, drawn once off the main thread.
// Layered noise sculpts the edges. A shifted height sample lights the folds.
let seed = 43617
function next() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}
const field = Float32Array.from({ length: 65536 }, next)
const smooth = (u: number) => u * u * (3 - 2 * u)
const mix = (a: number, b: number, t: number) => a + t * (b - a)
const clip = (x: number) => Math.min(1, Math.max(0, x))
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y)
  const k = (j & 255) << 8,
    l = ((j + 1) & 255) << 8
  const a = i & 255,
    b = (i + 1) & 255
  const u = smooth(x - i),
    v = smooth(y - j)
  return mix(mix(field[k + a], field[k + b], u), mix(field[l + a], field[l + b], u), v) - 0.5
}
function billow(x: number, y: number) {
  let h = 0,
    a = 1
  for (let i = 0; i < 7; i++) {
    h += a * noise(x, y)
    a *= 0.54
    const temp = x
    x = x * 1.64 - y * 1.24 - 2.51
    y = temp * 1.24 + y * 1.64 + 4.97
  }
  return h
}
function bank(width: number, height: number) {
  // Use the same drawing size for landscape and portrait: the sky wraps
  // around the prints while its weather stays at two different distances.
  const volume = new Float32Array(width * height)
  const image = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++) {
    const y = j / height
    for (let i = 0; i < width; i++) {
      const x = i / width
      const puff = billow(13 * x, 4.8 * y)
      const lift = 0.44 * Math.pow(Math.abs(2 * x - 1), 1.8)
      const rim = y + lift - 0.745 + 0.4 * puff + 0.09 * noise(x * 28, y * 10) + 0.012 * (next() - 0.5)
      volume[j * width + i] = rim
    }
  }
  const sample = (x: number, y: number) => Math.max(0, volume[(y < 0 ? 0 : y) * width + Math.max(0, x)])
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const n = width * j + i
      const v = volume[n]
      if (v < -0.09) continue
      const light = 0.7 * (v - sample(i - 7, j - 11)) + 0.3 * (v - sample(i - 33, j - 28))
      const shade = clip(0.22 + Math.max(0, v) * 1.58 - 3.8 * light + 0.03 * next())
      const chalk = next() * 2 - 1
      const fog = smooth(clip((v + 0.09) / 0.19)),
        edge = smooth(clip((v + 0.01) / 0.027))
      image[n * 4] = 255 - 67 * shade + chalk
      image[n * 4 + 1] = 254 - 40 * shade + chalk
      image[n * 4 + 2] = 250 - 9 * shade + chalk
      image[n * 4 + 3] = Math.round((0.55 * fog + 0.45 * edge) * 238)
    }
  return image
}
self.onmessage = () => {
  const width = 1280,
    height = 448
  const data = bank(width, height)
  self.postMessage({ width, height, data }, { transfer: [data.buffer] })
}
export {}
