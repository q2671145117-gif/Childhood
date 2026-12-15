/** World coordinates are measured in cells at every zoom level. */
export function wallLayout(count: number) {
  const rows = Math.ceil(count / Math.round(Math.sqrt(count * 1.4)))
  const cols = Math.ceil(count / rows)
  // Distribute short rows across the wall rather than leaving an empty last corner.
  const start = (r: number) => Math.round((r * count) / rows)
  function row(r: number) {
    const first = start(r)
    const length = start(r + 1) - first
    return { first, length, spacing: cols / length }
  }
  function center(i: number) {
    // Invert the rounded row boundaries so a jump can address an unmounted photo.
    const r = Math.ceil(((i + 0.5) * rows) / count) - 1
    const { first, spacing } = row(r)
    return {
      x: (i - first + 0.5) * spacing + [-0.025, 0.02, -0.03, 0.02, 0.045, -0.035, 0.02][i % 7],
      y: r + 0.53 + [0, 0.105, -0.055, 0.07, -0.06, 0.065, -0.09, 0.03][i % 8],
    }
  }
  return { rows, cols, row, center }
}
