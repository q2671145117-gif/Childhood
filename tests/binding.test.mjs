import { strict as assert } from 'node:assert'
import test from 'node:test'
import { pageAt, paperBend, spreadAt } from '../src/binding.ts'

test('a frontispiece leaves room for a first single photo and all subsequent pairs', () => {
  for (const size of [1, 2, 3, 4, 7, 472, 5000]) {
    for (const double of [true, false]) {
      const visited = []
      for (let n = 0; n <= spreadAt(size - 1, double); n++) {
        const leaf = pageAt(n, double)
        assert.equal(spreadAt(leaf, double), n)
        visited.push(leaf)
        if (double && n > 0 && leaf + 1 < size) visited.push(leaf + 1)
      }
      assert.deepEqual(
        visited,
        Array.from({ length: size }, (_, i) => i),
      )
    }
  }
})

test('the page turn preserves hinges and length, exposing the reverse on the left', () => {
  for (const turn of [0, 0.12, 0.4, 0.54, 0.63, 0.88, 1]) {
    const strips = paperBend(465, turn)
    let x = 0,
      z = 0,
      length = 0
    for (const strip of strips) {
      assert.equal(strip.x, x)
      assert.equal(strip.z, z)
      assert.ok(strip.z >= 0)
      assert.ok(strip.shade >= 0 && strip.shade <= 1)
      length += strip.width
      x += strip.width * Math.cos(strip.angle)
      z += strip.width * Math.sin(strip.angle)
    }
    assert.ok(Math.abs(length - 465) < 1e-5)
    if (turn === 0 || turn === 1) {
      assert.ok(Math.abs(z) < 1e-5)
      assert.ok(Math.abs(x - (turn ? -465 : 465)) < 1e-5)
      assert.ok(strips.every((r) => r.reverse === !!turn))
    }
  }
})
