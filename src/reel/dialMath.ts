// A physical ring has a finite number of windows. For a long show the
// window opposite the needle changes its label as it turns past the back.
// Keep the motor angle unwrapped across the 12 o'clock seam.
export const wrap = (n: number, m: number) => ((n % m) + m) % m
export const windows = (length: number) => Math.min(12, length)
// A tap just to either side of six o'clock must pick the same label.
// This is important when the reel is longer than one revolution.
export function offset(distance: number, count: number) {
  const half = Math.floor(count / 2)
  return wrap(Math.round(distance) + half, count) - half
}

export function stops(length: number, at: number) {
  if (length < 1) return []
  const count = windows(length)
  const current = Math.round(at)
  return Array.from({ length: count }, (_, j) => {
    const step = offset(j - current, count)
    return { step, index: wrap(current + step, length) }
  })
}
export const bearing = (x: number, y: number) => (Math.atan2(x, -y) * 180) / Math.PI
export function twist(start: number, end: number) {
  return wrap(end - start + 180, 360) - 180
}
// An explicit destination takes the short arc, including first/last.
export function findTurn(from: number, to: number, length: number) {
  const by = to - wrap(from, length)
  return from + (Math.abs(by) <= length / 2 ? by : by - Math.sign(by) * length)
}
