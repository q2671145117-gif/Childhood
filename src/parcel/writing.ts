export const pageWidth = 420
export const pageHeight = 594
export const lineHeight = 35
export const maxLines = 9
export const writingSize = 19
export const writingWidth = 344
export const margin = (pageWidth - writingWidth) / 2
export const bodyTop = 121
export const pencils = [
  ['靛蓝', '#28538b'],
  ['朱红', '#cd483b'],
  ['金黄', '#e99a17'],
  ['草绿', '#2d8661'],
  ['墨黑', '#303037'],
]

export type Point = { x: number; y: number; pressure: number }
export type Stroke = { color: number; points: Point[] }
export type Letter = {
  text: string
  season: number
  written: string
  strokes: Stroke[]
  undone: Stroke[]
  pencil: number
}
export type Draft = { current: Letter | null }

export function newLetter(date = new Date()): Letter {
  return {
    text: '',
    season: Math.floor(((date.getMonth() + 10) % 12) / 3),
    written: [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('.'),
    strokes: [],
    undone: [],
    pencil: 0,
  }
}
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : undefined
const glyphs = (s: string) => (segmenter ? Array.from(segmenter.segment(s), (v) => v.segment) : Array.from(s))
const closing = /^[、。；！？，：」』》】）.,:?!;”’]/
const opening = /^[「『《【（“‘]/

// Keep deliberate blank lines and measure the exact printed face. Break
// before a pair of glyphs rather than leaving punctuation alone on a line.
export function typeset(text: string, measure: (text: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n')) {
    if (!paragraph) {
      lines.push('')
      continue
    }
    const cells = glyphs(paragraph)
    let from = 0
    while (from < cells.length) {
      let end = from + 1
      let line = cells[from]
      while (end < cells.length && measure(line + cells[end]) <= writingWidth) line += cells[end++]
      if (end < cells.length && end > from + 1) {
        if (closing.test(cells[end]) || opening.test(cells[end - 1])) end--
        else if (/[a-zA-Z]/.test(cells[end - 1]) && /[a-zA-Z]/.test(cells[end])) {
          // Keep short words intact. A URL or a very long token may wrap.
          let start = end
          while (start > from && /[a-zA-Z]/.test(cells[start - 1])) start--
          if (start > from && end - start <= 10) end = start
        }
      }
      lines.push(cells.slice(from, end).join(''))
      from = end
    }
  }
  return lines
}
