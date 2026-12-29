import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blendSteps,
  canBlend,
  clock,
  initialClip,
  expectedSize,
  lighterProfile,
  lengthOfClip,
  type Profile,
  markFrame,
  moveMark,
  videoFile,
} from '../src/filmLab/clip.ts'
import { packClip } from '../src/filmLab/container.ts'
import { cameraAt, turnTime, centerOn, fits, original, viewBox } from '../src/filmLab/framing.ts'

test('reframing stays on the displayed image at each edge, at odd sizes and after repeated edits', () => {
  for (const sensor of [
    { width: 3840, height: 2160 },
    { width: 360, height: 640 },
    { width: 1777, height: 989 },
    { width: 198, height: 198 },
    { width: 820, height: 1640 },
  ]) {
    assert.deepEqual(viewBox(sensor, original), { x: 0, y: 0, ...sensor })
    for (const aspect of ['native', 'wide', 'square', 'tall'] as const)
      for (const zoom of [1, 1.01, 1.25, 1.334, 1.55, 2.49, 2.5])
        for (const cx of [-0.05, 0.41, 0.5, 1.5])
          for (const cy of [-0.2, 0.51, 0.713, 1.18]) {
            const aim = { aspect, zoom, cx, cy }
            const box = viewBox(sensor, aim)
            assert(fits(sensor, box))
            const save = centerOn(sensor, aim)
            assert.deepEqual(viewBox(sensor, save), box)
            assert.deepEqual(centerOn(sensor, save), save)
            if (aspect === 'native' && zoom === 1) continue
            assert.equal(box.width % 2, 0)
            assert.equal(box.height % 2, 0)
            if (cx < 0) assert.equal(box.x, 0)
            if (cx > 1) assert.equal(box.x + box.width, sensor.width)
            if (cy < 0) assert.equal(box.y, 0)
            if (cy > 1) assert.equal(box.y + box.height, sensor.height)
            if (aspect === 'square') assert.equal(box.width, box.height)
          }
  }
  const portrait = { width: 360, height: 640 }
  const bottom = viewBox(portrait, { ...original, aspect: 'square', zoom: 1.25, cy: 1 })
  assert.deepEqual(bottom, { x: 36, y: 352, width: 288, height: 288 })
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    for (const invalid of [-1, NaN, Infinity, 0.5, 9999])
      assert(!fits(portrait, { ...bottom, [key]: invalid }))
  }
})

test('pan starts and settles on exact marks, re-times after trimming and samples both sides of a dissolve', () => {
  const clip = { start: 0.5, end: 3.5 }
  const box = { x: 100, y: 0, width: 288, height: 288, to: { x: 0, y: 352 } }
  const begin = cameraAt(box, clip, 0)
  const end = cameraAt(box, clip, 5)
  assert.deepEqual(begin, { x: 100, y: 0, width: 288, height: 288 })
  assert.deepEqual(end, { x: 0, y: 352, width: 288, height: 288 })
  const t = (clip.start + markFrame(clip, 'end')) / 2
  const middle = cameraAt(box, clip, t)
  assert(Math.abs(middle.x - 50) < 1e-8 && Math.abs(middle.y - 176) < 1e-8)
  assert(Math.abs(cameraAt(box, clip, 0.51).x - begin.x) < 0.01)
  assert(cameraAt(box, { start: 1, end: 2 }, t).y > 340)
  for (const { head, tail } of blendSteps(clip)) {
    assert(cameraAt(box, clip, head / 1000).y < 30)
    assert(cameraAt(box, clip, tail / 1000).y > 322)
  }
  const loop = { ...box, roundTrip: true }
  assert.deepEqual(cameraAt(loop, clip, turnTime(clip)), end)
  assert.deepEqual(cameraAt(loop, clip, markFrame(clip, 'end')), begin)
  assert.deepEqual(cameraAt(loop, clip, clip.start), begin)
  for (let i = 1; i < 145; i++) {
    const a = cameraAt(loop, clip, clip.start + i / 100)
    const b = cameraAt(loop, clip, markFrame(clip, 'end') - i / 100)
    assert(Math.abs(a.x - b.x) < 1e-8 && Math.abs(a.y - b.y) < 1e-8)
  }
  let previous = begin
  for (let i = 0; i < 300; i++) {
    const frame = cameraAt(box, clip, clip.start + i / 100)
    assert(frame.y >= previous.y && frame.x <= previous.x)
    assert.equal(frame.width, 288)
    assert.equal(frame.height, 288)
    previous = frame
  }
})

test('phone picker fallback fills only a missing media type, without changing the original', async () => {
  const bytes = Uint8Array.of(0, 1, 255, 127)
  for (const [name, type] of [
    ['a.MP4', 'video/mp4'],
    ['a.mov', 'video/quicktime'],
    ['a.WebM', 'video/webm'],
  ]) {
    const typed = new File([bytes], name, { type })
    assert.equal(videoFile(typed), typed)
    for (const missing of ['', 'application/octet-stream']) {
      const original = new File([bytes], name, { type: missing, lastModified: 5 })
      const selected = videoFile(original)
      assert(selected)
      assert.equal(selected.type, type)
      assert.equal(selected.lastModified, 5)
      assert.deepEqual(new Uint8Array(await selected.arrayBuffer()), bytes)
      assert.equal(original.type, missing)
    }
  }
  assert.equal(videoFile(new File([], 'empty.mp4', { type: 'video/mp4' })), null)
  assert.equal(videoFile(new File([bytes], 'bad.mp4', { type: 'image/png' })), null)
  assert.equal(videoFile(new File([bytes], 'bad.mp4.txt')), null)
})

test('clip marks stay in the source, including the final tenth of a long recording', () => {
  assert.deepEqual(initialClip(32), { start: 0, end: 8 })
  assert.deepEqual(initialClip(29.985), { start: 0, end: 29.9 })
  assert.deepEqual(initialClip(30), { start: 0, end: 30 })
  assert.deepEqual(initialClip(120, 40.6), { start: 40.6, end: 48.6 })
  assert.deepEqual(initialClip(120, 119), { start: 112, end: 120 })
  assert.equal(clock(3599.98), '60:00.0')

  const cut = moveMark(initialClip(3600), 'start', 192.3, 3600)
  assert.deepEqual(cut, { start: 192.3, end: 200.3 })
  assert.deepEqual(moveMark(cut, 'start', 194.6, 3600), { start: 194.6, end: 200.3 })
  assert.deepEqual(moveMark(cut, 'end', 600, 3600), { start: 192.3, end: 222.3 })
  assert.deepEqual(moveMark(cut, 'start', 3600, 3600), { start: 3599.9, end: 3600 })
  for (const duration of [0.1, 1.04, 7.91, 30, 30.04, 5000]) {
    let range = initialClip(duration)
    for (const s of [-1, 0.01, 0.6, 5.31, 30.1, 124, Infinity, NaN, -1, 24000]) {
      for (const mark of ['start', 'end'] as const) {
        range = moveMark(range, mark, s, duration)
        assert(range.start >= 0 && range.end <= duration)
        const ticks = Math.round((range.end - range.start) * 10)
        assert(ticks >= 1 && ticks <= 300)
        const position = markFrame(range, mark)
        assert(position >= range.start && position < range.end)
        assert.deepEqual(moveMark(range, mark, position, duration), range)
      }
    }
  }
})

test('optional small copies stay in frame and the size estimate follows the actual timeline', () => {
  const normal: Profile = {
    format: 'MP4',
    config: { codec: 'avc1.42E01F', width: 1280, height: 720, bitrate: 1658880 },
  }
  assert.equal(lengthOfClip({ start: 10.9, end: 26.2 }, true), 14.8)
  assert.equal(expectedSize(normal, 8), '1.6 MB')
  assert.equal(expectedSize(normal, 0.1), '21 KB')
  for (const portrait of [true, false]) {
    const profile: Profile = portrait
      ? { ...normal, config: { ...normal.config, width: 720, height: 1280 } }
      : normal
    for (let tick = 1; tick <= 300; tick++) {
      const seconds = tick / 10
      const copy = lighterProfile(profile, seconds)
      assert(copy)
      const { width, height, bitrate, codec } = copy.config
      assert.equal(codec, profile.config.codec)
      assert.equal(width / height, portrait ? 9 / 16 : 16 / 9)
      assert.equal(Math.min(width, height), seconds <= 15 ? 540 : seconds <= 24 ? 432 : 360)
      assert(bitrate && (bitrate * seconds) / 8 < 1800000)
    }
  }
  assert.equal(normal.config.width, 1280)
  const small: Profile = {
    format: 'WebM',
    config: { codec: 'vp8', width: 320, height: 180, bitrate: 240000 },
  }
  assert.equal(lighterProfile(small, 30), null)
})

test('a missing keyframe or a damaged, unordered or oversized timeline cannot become a copy', () => {
  const first = { time: 0, key: true, data: Uint8Array.of(1) }
  const last = { time: 960, key: false, data: Uint8Array.of(2) }
  for (const frames of [
    [],
    [{ ...first, key: false }],
    [last],
    [first, first],
    [first, last, { ...last, time: 120 }],
    [first, { ...last, time: 1000 }],
    [first, { ...last, time: NaN }],
    [first, { ...last, data: new Uint8Array() }],
  ])
    assert.throws(() => packClip(320, 180, 1000, frames))
  assert.throws(() => packClip(320, 180, 30001, [first, last]))
})

test('a half-second overlap advances both moving ends on the same 24 fps clock', () => {
  assert(!canBlend({ start: 51.1, end: 54 }))
  assert(canBlend({ start: 51.1, end: 54.1 }))
  const seam = blendSteps({ start: 51.1, end: 54.1 })
  assert.equal(seam.length, 12)
  assert.deepEqual(seam[0], { head: 51100, tail: 53600, offset: 0, alpha: 0 })
  assert.deepEqual(seam[6], { head: 51350, tail: 53850, offset: 250, alpha: 0.5 })
  assert.equal(seam.at(-1)?.tail, 54058)
  for (let i = 1; i < seam.length; i++) {
    assert(seam[i].head > seam[i - 1].head && seam[i].tail > seam[i - 1].tail)
    assert(seam[i].alpha > seam[i - 1].alpha && seam[i].alpha < 1)
  }
})
