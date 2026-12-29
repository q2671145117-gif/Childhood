import assert from 'node:assert/strict'
import test from 'node:test'
import { contactLayout, sheetWindow } from '../src/contactLayout.ts'

test('a short search viewport keeps the caption of a print scrolled just past the upper edge', () => {
  const prints = Array.from({ length: 150 }, () => ({ width: 3, height: 2 }))
  const legend = 78
  const { rows } = contactLayout(prints, 700, 120, 12, legend)
  const frame = rows[7]
  const top = frame.y + frame.height + legend - 2
  const previous = sheetWindow(rows, top - 4, 84, legend, { delta: 0 })
  const normal = sheetWindow(rows, top, 84, legend)
  const moving = sheetWindow(rows, top, 84, legend, { previous, delta: 4 })
  assert.equal(normal.start, 7)
  assert.equal(moving.start, 7)
  assert(moving.end >= 9 && moving.end <= normal.end)
})
