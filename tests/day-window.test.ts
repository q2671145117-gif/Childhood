import test from 'node:test'
import assert from 'node:assert/strict'
import { dayLayout, dayWindow } from '../src/contactLayout.ts'

const burst = Array.from({ length: 5000 }, (_, i) => ({
  width: [4, 9, 16, 3, 21][i % 5],
  height: [3, 16, 9, 4, 9][i % 5],
}))

test('metered day sheets cover the viewport without crossing the normal window', () => {
  for (const [width, viewport] of [
    [367, 844],
    [770, 390],
    [1292, 900],
  ]) {
    for (const dense of [true, false]) {
      const { rows, height } = dayLayout(burst, width, viewport, dense)
      const mid = height * 0.47
      let before = -2 * viewport
      let previous = dayWindow(rows, before, viewport, { delta: 0 })
      assert.deepEqual(previous, { start: 0, end: 0 })
      for (const y of [-335, 0, 67, 270, mid, mid + 60, mid + 127, mid - 19, height - viewport, 0]) {
        const normal = dayWindow(rows, y, viewport)
        const next = dayWindow(rows, y, viewport, { previous, delta: y - before })
        assert(next.start >= normal.start && next.end <= normal.end)
        assert(next.end > next.start)
        assert(next.start === 0 || rows[next.start - 1].y + rows[next.start - 1].height <= y)
        assert(next.end === rows.length || rows[next.end].y >= y + viewport)
        if (Math.abs(y - before) > viewport)
          assert.deepEqual(next, dayWindow(rows, y, viewport, { delta: 0 }))
        previous = next
        before = y
      }
    }
  }
})

test('the active edge gets a head start, a reversal keeps those prints and a ruler jump starts fresh', () => {
  const { rows } = dayLayout(burst, 367, 844, true)
  const still = dayWindow(rows, 12000, 844, { delta: 0 })
  const down = dayWindow(rows, 12040, 844, { delta: 40, previous: still })
  assert.equal(down.start, still.start)
  assert(down.end > still.end)
  const back = dayWindow(rows, 12000, 844, { delta: -40, previous: down })
  assert(back.start < still.start)
  assert.equal(back.end, down.end)
  const jumped = dayWindow(rows, 70000, 844, { delta: 0, previous: back })
  assert.deepEqual(jumped, dayWindow(rows, 70000, 844, { delta: 0 }))
  assert.deepEqual(dayWindow([], 0, 844, { delta: 0 }), { start: 0, end: 0 })
})
