import test from 'node:test'
import assert from 'node:assert/strict'
import { pageWidth, pageHeight, typeset, newLetter } from '../src/parcel/writing.ts'
import { panels, origami, camera, overWater, takeoff, endOfFlight } from '../src/parcel/dart.ts'
import { layers } from '../src/parcel/folds.ts'

const near = (a: number, b: number, tolerance = 1e-6) => assert(Math.abs(a - b) < tolerance, a + ' ≠ ' + b)
const size = { x: 28, y: 72, width: 334, height: (334 * 297) / 210 }

test('Letter dates use the local day and the four stationery seasons cross the calendar boundary', () => {
  assert.deepEqual(
    Array.from({ length: 12 }, (_, m) => newLetter(new Date(2025, m, 1, 0, 1)).season),
    [3, 3, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3],
  )
  assert.equal(newLetter(new Date(2028, 1, 29, 23, 59)).written, '2028.02.29')
  const existing = newLetter()
  assert.notEqual(existing.strokes, newLetter().strokes)
})

test('The proof retains blank lines, signatures, grapheme clusters and the last overflowing line', () => {
  const measure = (s: string) =>
    [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(s)].length * 19
  const a = '朝'.repeat(17)
  const b = '霞'
  assert.deepEqual(typeset(a + b + '。', measure), [a, b + '。'])
  assert.deepEqual(typeset(a + '「心」', measure), [a, '「心」'])
  assert.deepEqual(typeset(a + '👩🏾‍🚀☀️', measure), [a + '👩🏾‍🚀', '☀️'])
  assert.deepEqual(typeset('亲爱的我，\r\n\r\n\t风筝\r', measure), ['亲爱的我，', '', '  风筝', ''])
  assert.deepEqual(typeset('记得那天的海风真温柔呀！ Blue sky', measure), [
    '记得那天的海风真温柔呀！ Blue ',
    'sky',
  ])
  assert.equal(typeset('雨'.repeat(163), measure).length, 10)
  for (const phrase of ['思念。'.repeat(38), 'x'.repeat(150), 'La vie est belle. '.repeat(3)]) {
    const lines = typeset(phrase, measure)
    assert.equal(lines.join(''), phrase)
    assert(lines.every((l) => measure(l) <= 344 && l !== ''))
  }
})

test('A single unbroken sheet folds along shared edges without stretching or losing any material', () => {
  near(
    panels.reduce((area, p) => area + Math.abs(p.a.x * p.b.y - p.b.x * p.a.y) / 2, 0),
    pageWidth * pageHeight,
  )
  for (let ms = 0; ms < takeoff + 50; ms += 47) {
    const pose = origami(ms)
    for (const side of [-1, 1]) {
      const row = panels.filter((p) => p.side === side)
      let shared
      for (const f of row) {
        const a = pose(f, f.a.x, f.a.y),
          b = pose(f, f.b.x, f.b.y)
        near(Math.hypot(a.x, a.y, a.z), Math.hypot(f.a.x, f.a.y))
        near(Math.hypot(b.x, b.y, b.z), Math.hypot(f.b.x, f.b.y))
        near(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y))
        if (shared) near(Math.hypot(a.x - shared.x, a.y - shared.y, a.z - shared.z), 0)
        shared = b
      }
    }
  }
})

test('Covers and corners draw in physical fold order, with no lines over unfolded text', () => {
  const stack = (ms: number) => layers(camera(390, 844, size, ms), ms).stack
  for (const time of [0, 32, 200, 339]) assert.equal(stack(time).length, 1)
  assert.deepEqual(
    stack(1060).map((f) => f.layer),
    [0, 1, 1],
  )
  assert.deepEqual(
    stack(1920).map((f) => f.layer),
    [0, 1, 2, 3, 0, 1, 2, 3],
  )
  for (let ms = 0; ms < endOfFlight; ms += 73) {
    const faces = stack(ms)
    assert(faces.length && faces.length <= panels.length)
    for (const f of faces) near(Math.hypot(f.nx, f.ny, f.nz), 1)
  }
})

test('The plane lifts from the exact letter bounds and glides into the same setting sun as the sea', () => {
  for (const [w, h, u, v] of [
    [390, 844, 0.675, 0.308],
    [1440, 900, 0.741, 0.472],
    [568, 320, 0.741, 0.472],
    [940, 1000, 0.675, 0.308],
  ]) {
    const start = camera(w, h, size, 0)
    near(start.x, size.x + size.width / 2)
    near(start.y, size.y + size.height / 2)
    near(start.scale, size.width / pageWidth)
    for (const t of [1 / 3, 2 / 3]) {
      const a = overWater(w, h, t - 1e-8),
        b = overWater(w, h, t + 1e-8)
      near(a.x, b.x, 0.001)
      near(a.y, b.y, 0.001)
      near(Math.sin(a.yaw), Math.sin(b.yaw), 0.001)
    }
    const end = camera(w, h, size, endOfFlight + 1)
    near(end.x, w * u)
    near(end.y, h * v)
    near(end.scale, 0)
  }
})
