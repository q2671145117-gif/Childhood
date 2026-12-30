import assert from 'node:assert/strict'
import test from 'node:test'
import { bearing, findTurn, offset, stops, twist, windows, wrap } from '../src/reel/dialMath.ts'

test('a finger crosses north and south without reversing the carousel', () => {
  assert.deepEqual(
    [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ].map(([x, y]) => bearing(x, y)),
    [0, 90, 180, -90],
  )
  for (const base of [-720, -185, -180, -5, 0, 170, 180, 720]) {
    for (const step of [-45, -9, -0.5, 0, 0.5, 9, 45]) {
      const start = wrap(base, 360) - 180
      const end = wrap(base + step, 360) - 180
      assert.equal(twist(start, end), step)
    }
  }
})

test('one label per slot, unique stops and a tap match throughout long rolls', () => {
  assert.deepEqual(stops(0, 0), [])
  for (const n of [1, 2, 3, 5, 7, 8, 9, 10, 11, 12, 13, 14, 18, 25, 99, 512, 4096, 25000]) {
    const count = windows(n)
    assert.equal(count, Math.min(12, n))
    for (let position = -3 * n - 2; position <= 3 * n + 2; position += Math.max(1, Math.floor(n / 41))) {
      const ring = stops(n, position)
      assert.equal(ring.length, count)
      assert.equal(new Set(ring.map((s) => s.index)).size, count)
      assert.equal(ring.filter((s) => s.step === 0).length, 1)
      assert.equal(ring[wrap(position, count)].index, wrap(position, n))
      for (const [i, { step, index }] of ring.entries()) {
        for (const edge of [-0.48, 0, 0.48]) {
          // Travel either way through the south seam.
          const angle = wrap(((i - position + edge) * 360) / count + 180, 360) - 180
          assert.equal(offset((angle * count) / 360, count), step)
          assert.equal(wrap(position + offset((angle * count) / 360, count), n), index)
        }
      }
    }
  }
})

test('the nearest unwrapped turn is stable across the first/last boundary', () => {
  for (const n of [2, 3, 4, 7, 8, 12, 13, 25, 100, 500, 4096]) {
    for (const start of [-2 * n, -n - 1, -1, 0, 1, n - 1, 3 * n + 1]) {
      for (let i = 0; i < n; i++) {
        const next = findTurn(start, i, n)
        assert(Math.abs(next - start) <= n / 2)
        assert.equal(wrap(next, n), i)
        assert.equal(findTurn(next, i, n), next)
      }
      assert.equal(findTurn(start, wrap(start, n), n), start)
    }
  }
})
