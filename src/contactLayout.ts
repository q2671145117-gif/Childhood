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

type RowRange = { start: number; end: number }
type Movement = { delta: number; previous?: RowRange }

export function dayWindow(rows: Row[], top: number, height: number, limited?: Movement): RowRange {
  if (!rows.length) return { start: 0, end: 0 }
  const start = atHeight(rows, top - height * 0.85)
  const end = atHeight(rows, top + height * 1.85) + 1
  if (!limited) return { start, end }

  // The date and story consume much of the opening viewport. Further
  // down, the toolbar covers the top edge, so allow more at the bottom.
  const edge = height * (top < 0 ? 0.08 : 0.31)
  return movingWindow(rows, top, height, { start, end }, limited, 0, edge)
}

// A contact sheet has its own unobstructed scroller. Keep the caption at
// its upper edge even when the photograph itself has just gone out of view.
export function sheetWindow(
  rows: Row[],
  top: number,
  height: number,
  legend: number,
  movement?: Movement,
): RowRange {
  if (!rows.length) return { start: 0, end: 0 }
  const start = atHeight(rows, top - Math.max(legend, height * 0.78))
  const end = atHeight(rows, top + height * 1.82) + 1
  if (!movement) return { start, end }
  const edge = height * 0.08
  return movingWindow(rows, top, height, { start, end }, movement, Math.max(legend, edge), edge)
}

function movingWindow(
  rows: Row[],
  top: number,
  height: number,
  { start, end }: RowRange,
  movement: Movement,
  before: number,
  after: number,
): RowRange {
  // A restored position or a long jump needs only the sheet around its
  // destination. During a scroll, extend the leading edge in its direction.
  const { delta } = movement
  const step = Math.abs(delta)
  const previous = step < height * 0.75 ? movement.previous : undefined
  const lead = previous && step > 1 ? Math.min(height * 0.65, height * 0.25 + step * 10) : 0
  const first = atHeight(rows, top - (delta < 0 ? Math.max(before, lead) : before))
  const bottom = top + height + (delta > 0 ? Math.max(after, lead) : after)
  const last = atHeight(rows, bottom)
  const stop = rows[last].y < bottom ? last + 1 : last
  // Keep nearby mounted prints for a reversal, without requesting any
  // additional ones behind the reader or growing past the normal window.
  if (!previous || previous.end <= first || previous.start >= stop) return { start: first, end: stop }
  return {
    start: Math.max(start, Math.min(first, previous.start)),
    end: Math.min(end, Math.max(stop, previous.end)),
  }
}
