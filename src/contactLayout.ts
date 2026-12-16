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

// A single portrait has its own height budget. Small groups can occupy a
// complete spread. A long roll is justified by aspect ratio at a gentler size.
export function dayLayout(items: PrintSize[], width: number, viewport: number, dense: boolean) {
  const compact = width < 680
  const gap = dense ? 4 : compact ? 6 : Math.max(7, Math.round(width * 0.0065))
  const count = items.length
  if (count === 1) {
    const ratio = ratioOf(items[0])
    const height = Math.min(width / ratio, viewport * (compact ? 0.68 : 0.64))
    return { rows: [{ y: 0, height, start: 0, end: 1, widths: [ratio * height] }], height, gap }
  }
  const short = count <= 4
  const scale = dense ? (compact ? 0.23 : 0.139) : compact ? (short ? 0.69 : 0.442) : short ? 0.365 : 0.234
  const span =
    short && count && !compact
      ? (width - gap * (count - 1)) / items.reduce((sum, p) => sum + ratioOf(p), 0)
      : Infinity
  // Three broad frames read better side by side than as a pair and a
  // larger, unrelated final frame. Portraits remain height-limited.
  const target = Math.min(width * scale, viewport * (compact ? 0.63 : 0.57), Math.max(width * 0.155, span))
  const sheet = contactLayout(items, width, Math.max(1, target), gap, 0)
  return { rows: sheet.rows, height: Math.max(0, sheet.height - gap), gap }
}

export function dayWindow(rows: Row[], top: number, height: number) {
  return { start: atHeight(rows, top - height * 0.85), end: atHeight(rows, top + height * 1.85) + 1 }
}
