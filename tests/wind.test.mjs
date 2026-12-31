import assert from 'node:assert/strict'
import { test } from 'node:test'
import { windTracks } from '../src/windTracks.ts'

const sizes = [
  [250, 310],
  [320, 568],
  [375, 667],
  [390, 844],
  [430, 932],
  [844, 390],
  [692, 320],
  [768, 1024],
  [1080, 1080],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
]
test('the entire path including halos clears the words, centre and controls', () => {
  for (const [w, h] of sizes) {
    for (const [x, y, width, height] of [
      [0.1, 0.37, 0.34, 0.24],
      [0.56, 0.37, 0.34, 0.24],
      [0.14, 0.16, 0.72, 0.18],
      [0.09, 0.6, 0.55, 0.17],
      [0, 0.15, 1, 0.7],
      [0.15, 0.35, 0.7, 0.3],
    ]) {
      const ink = { left: x * w, top: y * h, right: (x + width) * w, bottom: (y + height) * h }
      const tracks = windTracks(w, h, ink)
      const narrow = w < 700 || h < 490
      assert(tracks.length <= (narrow ? 10 : 18))
      assert(tracks.reduce((n, t) => n + 1 + t.grains.length, 0) <= (narrow ? 23 : 39))
      for (const { points, grains, phase, duration, radius } of tracks) {
        assert.equal(points[0].opacity, 0)
        assert.equal(points.at(-1).opacity, 0)
        assert(phase >= 0 && phase < 1 && duration > 9000)
        const left = Math.min(...points.map((p) => p.x)) - radius
        const top = Math.min(...points.map((p) => p.y)) - radius
        const right = Math.max(...points.map((p) => p.x)) + radius
        const bottom = Math.max(...points.map((p) => p.y)) + radius
        assert(
          left >= 0 && right <= w && top >= Math.min(86, h * 0.28) && bottom <= h - Math.min(106, h * 0.31),
        )
        assert(right <= w * 0.25 || left >= w * 0.75)
        assert(
          right <= ink.left - 9 || left >= ink.right + 9 || bottom <= ink.top - 9 || top >= ink.bottom + 9,
        )
        for (const p of points) {
          assert(Object.values(p).every(Number.isFinite))
          assert(p.opacity >= 0 && p.opacity <= 1)
          for (const g of grains) assert((Math.hypot(g.x, g.y) + g.radius) * p.scale <= radius)
        }
      }
    }
  }
})
test('wind is stable across visits and uses the small budget when a phone turns', () => {
  for (const [w, h, total, seeds] of [
    [390, 844, 10, 1],
    [844, 390, 10, 1],
    [1440, 900, 18, 2],
  ]) {
    const ink = { left: w * 0.14, right: w * 0.86, top: h * 0.18, bottom: h * 0.31 }
    const tracks = windTracks(w, h, ink)
    assert.deepEqual(tracks, windTracks(w, h, ink))
    assert.equal(tracks.length, total)
    assert.equal(tracks.filter((t) => t.kind === 'seed').length, seeds)
    assert(tracks.some((t) => t.kind === 'star'))
  }
  assert.deepEqual(windTracks(0, 0, {}), [])
  assert.deepEqual(windTracks(480, 240, {}), [])
})
