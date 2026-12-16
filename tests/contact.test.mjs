import test from 'node:test'
import assert from 'node:assert/strict'
import { atHeight, contactLayout, dayLayout, dayWindow } from '../src/contactLayout.ts'

test('contact sheet preserves order, full proportions and direct access to the last print', () => {
  for (const n of [0, 1, 5, 13, 240, 6053]) {
    const prints = Array.from({ length: n }, (_, i) => ({
      width: [4, 4, 9, 21, 1, 4, 3][i % 7],
      height: [3, 5, 16, 9, 1, 3, 2][i % 7],
    }))
    for (const width of [296, 390, 728, 1280, 2700]) {
      const gap = 7
      const { rows, height } = contactLayout(prints, width, width * 0.2, gap, 35)
      let cursor = 0
      rows.forEach((row, index) => {
        assert.equal(cursor, row.start)
        assert.ok(row.end > row.start)
        const occupied = row.widths.reduce((sum, w) => sum + w, 0) + gap * (row.widths.length - 1)
        assert.ok(occupied <= width + 0.001)
        row.widths.forEach((w, i) => {
          const p = prints[cursor + i]
          assert.ok(Math.abs(w / row.height - p.width / p.height) < 0.001)
        })
        assert.equal(atHeight(rows, row.y + row.height * 0.5), index)
        cursor = row.end
      })
      assert.equal(cursor, n)
      assert.equal(atHeight(rows, height), Math.max(0, rows.length - 1))
    }
  }
})

test('isolated portraits, a group of three and five thousand frames of the same day', () => {
  const portrait = { width: 3, height: 4 }
  const wide = { width: 16, height: 9 }
  assert.ok(dayLayout([portrait], 1290, 900, false).height <= 600)
  assert.equal(dayLayout([wide, wide, wide], 1290, 900, false).rows.length, 1)
  const burst = Array.from({ length: 5000 }, (_, i) => (i % 5 ? wide : portrait))
  for (const [w, h] of [
    [362, 844],
    [1310, 900],
    [702, 390],
  ]) {
    for (const compact of [true, false]) {
      const { rows, height } = dayLayout(burst, w, h, compact)
      assert.equal(rows.at(-1).end, 5000)
      assert.equal(rows.at(-1).y + rows.at(-1).height, height)
      for (const y of [0, height * 0.5, height - h]) {
        const { start, end } = dayWindow(rows, y, h)
        assert.ok(rows[start].y <= y)
        assert.ok(end === rows.length || rows[end].y > y + h)
        assert.ok(rows[end - 1].end - rows[start].start < 200)
      }
    }
  }
})
