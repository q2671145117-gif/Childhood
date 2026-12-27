import test from 'node:test'
import { strict as assert } from 'node:assert'
import { composeCover } from '../src/coverComposition.ts'
function negative(draw) {
  const pixels = new Uint8ClampedArray(64 * 48 * 4)
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 64; x++) {
      const i = (64 * y + x) * 4
      pixels.fill(draw(x / 64, y / 48, ((x + y) % 2) * 195 + 30), i, i + 3)
      pixels[i + 3] = 255
    }
  return pixels
}
test('ink avoids a busy side and prefers the left when both sides are quiet', () => {
  const leftBusy = negative((x, y, pattern) => (x < 0.54 ? pattern : 100))
  const rightBusy = negative((x, y, pattern) => (x > 0.46 ? pattern : 100))
  assert.ok(composeCover(leftBusy, 64, 48, 1.33, 1.63).left > 0.5)
  assert.ok(composeCover(rightBusy, 64, 48, 1.33, 1.63).left < 0.2)
  assert.ok(
    composeCover(
      negative(() => 95),
      64,
      48,
      1.33,
      1.63,
    ).left < 0.2,
  )
})
test('portrait crops retain off-centre texture and place the title in clear sky', () => {
  const left = negative((x, y, pattern) => (x < 0.36 && y > 0.41 && y < 0.85 ? pattern : 104))
  const right = negative((x, y, pattern) => (x > 0.64 && y > 0.41 && y < 0.85 ? pattern : 104))
  const l = composeCover(left, 64, 48, 1.33, 0.46),
    r = composeCover(right, 64, 48, 1.33, 0.46)
  assert.ok(l.cropX < 0.4 && r.cropX > 0.6)
  assert.ok(l.middle < 0.36 && r.middle < 0.36)
})
test('ink and crop stay inside the image in landscape, square and portrait orientations', () => {
  const image = negative((x, y) => (y < 0.48 ? 248 : 70))
  for (const canvas of [0.38, 0.6, 0.93, 1, 1.2, 1.8, 2.2, 3.1]) {
    for (const ratio of [0.5, 1, 1.5, 3]) {
      const p = composeCover(image, 64, 48, ratio, canvas)
      assert.ok(p.cropX >= 0 && p.cropX <= 1 && p.cropY >= 0 && p.cropY <= 1)
      assert.ok(p.left > 0 && p.left + p.width < 1)
      assert.ok(p.middle + p.width * 0.23 * canvas < 0.83 && p.middle - p.width * 0.23 * canvas > 0.13)
    }
  }
})

test('a warm foreground still holds the eye next to bright, busy latticework', () => {
  const frame = negative((x, y, pattern) => (x < 0.44 ? 156 + 0.4 * pattern : 86))
  for (let y = 8; y < 35; y++) {
    for (let x = 33; x < 51; x++) {
      frame.set([164, 95, 62], (y * 64 + x) * 4)
    }
  }
  const desktop = composeCover(frame, 64, 48, 4 / 3, 1.6)
  const phone = composeCover(frame, 64, 48, 4 / 3, 0.46)
  assert.ok(desktop.left + desktop.width < 0.5)
  assert.ok(phone.cropX > 0.55)
  assert.equal(phone.field, 'high')
})
