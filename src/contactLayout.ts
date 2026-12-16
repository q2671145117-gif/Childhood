export type PrintSize = { width: number; height: number }
export type Row = { start: number; end: number; y: number; height: number; widths: number[] }

export function ratioOf({ width, height }: PrintSize) {
  return width > 0 && height > 0 && Number.isFinite(width / height) ? width / height : 1
}

// Choose breaks for the entire sheet, not just the next row. A bounded
// number of candidates keeps the work linear on large collections. The last
// line may breathe, but never stretches an isolated portrait across the page.
export function contactLayout(
  prints: PrintSize[],
  width: number,
  target: number,
  gap: number,
  legend: number,
) {
  const rows: Row[] = []
  const n = prints.length
  if (!width || !n) return { rows, height: 0 }
  const ratios = prints.map(ratioOf)
  const cost = new Float64Array(n + 1)
  const breaks = new Uint32Array(n)
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0
    cost[i] = Infinity
    for (let j = i; j < Math.min(n, i + 18); j++) {
      sum += ratios[j]
      const available = width - (j - i) * gap
      if (available <= 0) break
      const h = available / sum
      const scale = h / target
      const last = j === n - 1
      const loss = last && scale > 1 ? 0.29 * (1 - 1 / scale) ** 2 : Math.log(scale) ** 2
      const score = loss + 0.036 + cost[j + 1]
      if (score < cost[i]) {
        cost[i] = score
        breaks[i] = j + 1
      }
      if (scale < 0.64) break
    }
  }
  let y = 0
  for (let start = 0; start < n;) {
    const end = breaks[start]
    const line = ratios.slice(start, end)
    const h = (width - (line.length - 1) * gap) / line.reduce((sum, x) => sum + x, 0)
    const height = Math.min(h, target * (end === n ? 1.1 : 1.55))
    rows.push({ start, end, y, height, widths: line.map((r) => r * height) })
    y += height + legend + gap
    start = end
  }
  return { rows, height: y }
}

// First row whose bottom crosses the requested y coordinate.
export function atHeight(rows: Row[], y: number) {
  let low = 0,
    high = rows.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (rows[mid].y + rows[mid].height >= y) high = mid
    else low = mid + 1
  }
  return Math.min(low, Math.max(0, rows.length - 1))
}
