import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aperture, glass, paper } from '../src/lensGeometry.ts'

const sizes = [
  [320, 568],
  [320, 320],
  [568, 320],
  [390, 844],
  [844, 390],
  [1024, 768],
  [1440, 900],
  [900, 1440],
]
const prints = [
  [16, 9],
  [9, 16],
  [3, 2],
  [1, 1],
  [9, 1],
  [1, 9],
]
test('the pixel under the finger stays in the glass, including the four corners of a panorama', () => {
  for (const [width, height] of sizes)
    for (const [w, h] of prints)
      for (const touch of [true, false]) {
        const stage = { width, height }
        const photo = { width: w, height: h }
        const print = paper(stage, photo)
        for (const power of [1.5, 2.5, 3, 5])
          for (const dx of [0, 0.09, 0.5, 0.9, 1])
            for (const dy of [0, 0.07, 0.5, 0.91, 1]) {
              const { x, y, cx, cy, radius, u, v } = glass(
                stage,
                photo,
                { x: dx * width, y: dy * height },
                touch,
                power,
              )
              assert(cx >= radius && cy >= radius && cx + radius <= width && cy + radius <= height)
              if (touch) assert(Math.hypot(x - cx, y - cy) >= radius + 10)
              const inside =
                Math.hypot(x - print.left - u * print.width, y - print.top - v * print.height) * power
              assert(inside <= radius * aperture, 'even near an edge the subject fits under the circular rim')
            }
      }
})
test('an upright phone keeps the whole horizontal photograph below the glass', () => {
  const photo = { width: 1672, height: 941 }
  for (const stage of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 375, height: 667 },
  ]) {
    const frame = paper(stage, photo)
    const middle = glass(stage, photo, { x: stage.width / 2, y: stage.height / 2 }, true)
    assert(middle.cy + middle.radius <= frame.top - 10)
    assert(Math.abs(middle.u - 0.5) < 1e-8 && Math.abs(middle.v - 0.5) < 1e-8)
    assert(middle.radius > 74)
    const desktop = glass(stage, photo, { x: middle.x, y: middle.y }, false)
    assert.equal(desktop.cx, middle.x)
    assert.equal(desktop.cy, middle.y)
  }
})
test('a pinned glass leaves the dial clear and can still inspect the bottom edge', () => {
  for (const [width, height] of sizes)
    for (const [w, h] of prints) {
      const stage = { width, height },
        photo = { width: w, height: h },
        available = height - 84
      const frame = paper(stage, photo)
      for (const touch of [true, false])
        for (let i = 0; i <= 40; i++) {
          const { x, y, cx, cy, radius } = glass(
            stage,
            photo,
            { x: width / 2, y: (i * height) / 40 },
            touch,
            3,
            available,
          )
          assert(cy + radius <= available - 10)
          if (touch) assert(Math.hypot(x - cx, y - cy) >= radius + 10)
          if (i === 40) assert.equal(y, height - frame.top)
        }
    }
})
test('letterbox space has no pixels and never stretches the sampled image', () => {
  const stage = { width: 390, height: 844 }
  const photo = { width: 3, height: 2 }
  const last = glass(stage, photo, { x: 130, y: 1000 }, true)
  assert.equal(last.y, (844 + 260) / 2)
  assert.equal(last.width / last.height, 3 / 2)
  assert.equal(last.u, 1 / 3)
})
