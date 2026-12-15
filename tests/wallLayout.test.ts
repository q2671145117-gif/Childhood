import assert from 'node:assert/strict'
import test from 'node:test'
import { wallLayout } from '../src/wallLayout.ts'

test('every date jump lands in the same cell used to display its print, including ragged rows', () => {
  for (const count of [1, 2, 3, 5, 12, 13, 57, 234, 4999, 5000, 5001]) {
    const { cols, rows, row, center } = wallLayout(count)
    let seen = 0
    for (let r = 0; r < rows; r++) {
      const { first, length, spacing } = row(r)
      assert.equal(first, seen)
      assert.ok(length === cols || length === cols - 1)
      for (let c = 0; c < length; c++) {
        const { x, y } = center(seen++)
        assert.equal(Math.floor(y), r)
        assert.equal(Math.floor(x / spacing), c)
        assert.ok(x > 0 && x < cols)
      }
    }
    assert.equal(seen, count)
  }
})
