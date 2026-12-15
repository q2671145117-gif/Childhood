import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highlightLevel, coverCrop } from '../src/coverLight.ts'

test('the cover meter uses the visible crop and follows the focal point', () => {
  assert.deepEqual(coverCrop(1600, 900, 2, 0.65, 0.46), { left: 0, top: 46, width: 1600, height: 800 })
  assert.deepEqual(coverCrop(1600, 900, 0.5, 0.68, 0.5), { left: 782, top: 0, width: 450, height: 900 })
})

test('large highlights invite shade while a few glints do not dim a dark photograph', () => {
  const pixels = new Uint8ClampedArray(400)
  assert.equal(highlightLevel(pixels), 0)
  pixels.fill(255, 0, 4)
  assert.ok(highlightLevel(pixels) < 0.12)
  pixels.fill(255, 4, 200)
  assert.ok(highlightLevel(pixels) > 0.65)
  pixels.fill(255)
  assert.equal(highlightLevel(pixels), 1)
})
