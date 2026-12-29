import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawCrop, edgeStops, highlightLevel, coverCrop } from '../src/coverLight.ts'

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
test('the iris and meter align a srcset candidate by its whole image in CSS pixels', () => {
  const calls: unknown[][] = []
  const record =
    (op: string) =>
    (...values: unknown[]) =>
      calls.push([op, ...values])
  const image = { naturalWidth: 900, naturalHeight: 600 } as HTMLImageElement
  const ctx = Object.fromEntries(
    ['save', 'beginPath', 'rect', 'clip', 'drawImage', 'restore'].map((key) => [key, record(key)]),
  ) as unknown as CanvasRenderingContext2D
  drawCrop(ctx, image, 180, 60, 450, 300, 10, 12, 100, 80)
  assert.deepEqual(calls, [
    ['save'],
    ['beginPath'],
    ['rect', 10, 12, 100, 80],
    ['clip'],
    ['drawImage', image, -30, -4, 200, 160],
    ['restore'],
  ])
})

test('a cloud at one edge shades only nearby links and never double-counts the vignette', () => {
  const strip = new Uint8ClampedArray(64 * 6 * 4)
  const clear = Array(17).fill(0)
  assert.deepEqual(edgeStops(strip, 0.15), clear)
  strip.fill(255, 0, 4)
  assert.deepEqual(edgeStops(strip, 0.15), clear)
  for (let y = 0; y < 6; y++) strip.fill(255, (64 * y + 56) * 4, 64 * (y + 1) * 4)
  const top = edgeStops(strip, 0.15)
  assert.deepEqual(top.slice(0, 14), clear.slice(0, 14))
  assert.ok(top[15] > 0.45 && top[16] <= 0.61)
  const dusk = edgeStops(strip, 0.5)
  assert.ok(dusk[16] > 0 && dusk[16] < top[16])
  assert.deepEqual(edgeStops(strip, 0.7), clear)
})

test('the lettering responds to a small bright patch without tinting an unlit scene', () => {
  const field = new Uint8ClampedArray(1024)
  assert.equal(highlightLevel(field, true), 0)
  field.fill(245, 0, 64)
  assert.ok(highlightLevel(field, true) > highlightLevel(field))
  field.fill(255)
  assert.equal(highlightLevel(field, true), 1)
})
