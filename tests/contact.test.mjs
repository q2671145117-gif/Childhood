import test from 'node:test'
import assert from 'node:assert/strict'
import { atHeight, contactLayout } from '../src/contactLayout.ts'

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
