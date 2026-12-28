// Shared only by the two painting workers. No catalog data enters these fields.
let seed = 43617
export function next() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}
const field = new Float32Array(65536)
for (let i = 0; i < field.length; i++) field[i] = next()
export const smooth = (u: number) => u * u * (3 - 2 * u)
export const mix = (a: number, b: number, t: number) => a + t * (b - a)
export const clip = (x: number) => Math.min(1, Math.max(0, x))
export function noise(x: number, y: number) {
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
export function billow(x: number, y: number) {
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
