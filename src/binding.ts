// Left page 0 is the frontispiece. Odd pages sit on the right. A phone
// shows only one photograph but should reopen on the same reading position.
export function spreadAt(index: number, double: boolean) {
  return double ? Math.floor((index + 1) / 2) : index
}
export function pageAt(spread: number, double: boolean) {
  return double ? Math.max(0, spread * 2 - 1) : spread
}

// Isometric strips along a flexible sheet. Each hinge inherits the exact
// position of its neighbour's free edge, preserving the length of the paper.
export function paperBend(width: number, turn: number, ribs = 9) {
  const fold = Math.sin(turn * Math.PI)
  const distance = width / ribs
  const perspective = width * 4.8
  let x = 0,
    z = 0
  return Array.from({ length: ribs }, (_, i) => {
    const t = (i + 0.5) / ribs
    const angle = turn * Math.PI + fold * 0.91 * (t - 0.44)
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    const reverse = x * sin + (perspective - z) * cos < 0
    const shade =
      fold * (0.09 + 0.19 * (1 - Math.abs(cos)) + 0.12 * Math.max(0, Math.sin(t * 5.3 + turn * 2.6)))
    const from = { x, z, angle, reverse, shade, offset: distance * i, width: distance }
    x += distance * cos
    z += distance * sin
    return from
  })
}
