import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstCut, crop, timeline, place, travel, durationMs, totalLimit } from '../src/splice/timeline.ts'
import { Takes } from '../src/montage/takes.ts'

test('the film never pads a short clip or slides past the last full tenth', () => {
  for (const invalid of [0, 0.999, NaN, Infinity]) assert.throws(() => firstCut(invalid))
  assert.deepEqual(firstCut(1.05), { start: 0, end: 1 })
  assert.deepEqual(firstCut(999), { start: 0, end: 3.5 })
  const reel = { clip: { start: 4.3, end: 6 }, duration: 184.492 }
  assert.deepEqual(crop(reel, 'start', 11), { start: 5, end: 6 })
  assert.deepEqual(crop(reel, 'end', 11), { start: 4.3, end: 11 })
  assert.deepEqual(crop(reel, 'end', 84.9), { start: 4.3, end: 34.3 })
  assert.deepEqual(crop(reel, 'move', -1), { start: 0, end: 1.7 })
  assert.deepEqual(crop(reel, 'move', 184.48), { start: 182.7, end: 184.4 })
  assert.equal(crop(reel, 'end', NaN), reel.clip)
  const last = { clip: { start: 170, end: 180 }, duration: 184.492 }
  assert.deepEqual(crop(last, 'start', 1), { start: 150, end: 180 })
})

test('typing a distant time takes the other mark along, bounded by the recording', () => {
  const reel = { clip: { start: 4.3, end: 6 }, duration: 184.492 }
  assert.deepEqual(crop(reel, 'start', 112.1, true), { start: 112.1, end: 113.8 })
  assert.deepEqual(crop(reel, 'end', 3, true), { start: 1.3, end: 3 })
  assert.deepEqual(crop(reel, 'end', 120, true), { start: 118.3, end: 120 })
  assert.deepEqual(crop(reel, 'start', 184, true), { start: 183.4, end: 184.4 })
  assert.deepEqual(crop(reel, 'end', 1, true), { start: 0, end: 1 })
  assert.deepEqual(crop(reel, 'start', 4.5, true), { start: 4.5, end: 6 })
})

test('each dissolve continues on the next shot including the last-to-first join', () => {
  const shots = [{ clip: { start: 7, end: 12 } }, { clip: { start: 0.4, end: 2.8 } }]
  const joined = timeline(shots, true)
  assert.equal(joined.duration, 6400)
  assert.equal(joined.overlap, 500)
  assert.deepEqual(joined.at(0), { front: { index: 0, ms: 7500 }, alpha: 0 })
  assert.deepEqual(joined.at(4250), {
    front: { index: 0, ms: 11750 },
    back: { index: 1, ms: 650 },
    alpha: 0.5,
  })
  assert.deepEqual(joined.at(4500), { front: { index: 1, ms: 900 }, alpha: 0 })
  assert.deepEqual(joined.at(6150), {
    front: { index: 1, ms: 2550 },
    back: { index: 0, ms: 7250 },
    alpha: 0.5,
  })
  assert.equal(joined.at(-1).back!.ms, 7499)
  assert.deepEqual(joined.at(6400), joined.at(0))
  const plain = timeline(shots, false)
  assert.equal(plain.duration, 7400)
  assert.deepEqual(plain.at(5000), { front: { index: 1, ms: 400 }, alpha: 0 })
  assert.equal(timeline(shots.slice(0, 1), true).overlap, 0)
  assert.throws(() => timeline([], true).at(0))
})

test('all cut frames stay inside their own marks and an untouched batch fits', () => {
  for (const blend of [false, true]) {
    const clips = Array.from({ length: 8 }, (_, i) => ({ clip: firstCut(15 + i) }))
    assert(timeline(clips, blend).duration <= totalLimit)
    clips[0].clip = { start: 2.1, end: 3.1 }
    clips[1].clip = { start: 9, end: 39 }
    const movie = timeline(clips, blend)
    assert(movie.duration > totalLimit)
    assert.equal(movie.overlap, blend ? 300 : 0)
    for (let i = 0; i < movie.duration; i += 7) {
      const { front, back, alpha } = movie.at(i)
      for (const cue of back ? [front, back] : [front]) {
        const { clip } = clips[cue.index]
        const from = cue.ms - clip.start * 1000
        assert(from >= 0 && from < durationMs(clip))
      }
      assert(alpha >= 0 && alpha <= 1)
    }
  }
})

test('an upright phone recording can fit in full or be framed in a wide film', () => {
  const out = { width: 1280, height: 720 }
  const scene = { width: 720, height: 1280, fill: false, focus: { x: 0.3, y: 0, zoom: 1.2 } }
  assert.deepEqual(place(scene, out), [437.5, 0, 405, 720])
  const [x, y, w, h] = place({ ...scene, fill: true }, out)
  assert.equal(x, -76.8)
  assert.equal(Math.abs(y), 0)
  assert.equal(w, 1536)
  assert(h > out.height)
})

test('a still has a precise dwell, a direction and a smooth return when alone', () => {
  const shot = { clip: firstCut(30), duration: 30 }
  assert.deepEqual(shot.clip, { start: 0, end: 3.5 })
  for (const [seconds, end] of [
    [0, 1],
    [2.47, 2.5],
    [33, 30],
  ]) {
    assert.deepEqual(crop(shot, 'end', seconds), { start: 0, end })
  }
  for (const alone of [false, true]) {
    const at = (still: 'steady' | 'push' | 'pull' | undefined, ms: number) =>
      travel({ ...shot, still }, ms, alone)
    for (let ms = -1; ms <= 3501; ms++) {
      assert.equal(at('steady', ms), 0)
      assert.equal(at(undefined, ms), 0)
      const focus = at('push', ms)
      assert(focus >= 0 && focus <= 1)
      assert.equal(focus + at('pull', ms), 1)
      if (alone) assert(Math.abs(focus - at('push', 3500 - ms)) < 1e-12)
    }
    assert.equal(at('push', 0), 0)
    assert.equal(at('push', 1750), alone ? 1 : 0.5)
    assert.equal(at('push', 3500), alone ? 0 : 1)
  }
})
test('every edge stays visible in full frame, every corner covered in fill throughout a move', () => {
  for (const [width, height] of [
    [1920, 1080],
    [540, 960],
    [720, 720],
  ]) {
    const out = { width, height }
    for (const [w, h] of [
      [300, 300],
      [2500, 400],
      [550, 2900],
      [720, 1280],
    ]) {
      for (const fill of [false, true])
        for (const x of [0, 0.27, 1])
          for (const zoom of [1, 1.8]) {
            const scene = { width: w, height: h, focus: { x, y: 1 - x, zoom }, fill, still: 'push' as const }
            let last = 0
            for (let i = 0; i <= 100; i++) {
              const [l, t, a, b] = place(scene, out, i / 100)
              assert(a > last)
              last = a
              assert(Math.abs(a / b - w / h) < 1e-10)
              const d = fill ? -1 : 1
              assert(l * d >= -1e-8 && t * d >= -1e-8)
              assert((width - l - a) * d >= -1e-8 && (height - t - b) * d >= -1e-8)
            }
            if (!fill) assert.deepEqual(place(scene, out, 1), place({ ...scene, still: 'steady' }, out))
          }
    }
  }
})

test('moving a mark many times is one undo and never duplicates the video', () => {
  const held: number[] = []
  const reel = new Takes<{ id: number; file: object; start: number }, { blend: boolean }>((s) =>
    held.push(s.id),
  )
  const shot = { id: 12, file: {}, start: 0 }
  const original = { prints: [shot], at: 0, index: 0, settings: { blend: true } }
  reel.imported([shot])
  let current = original
  for (let i = 1; i <= 93; i++) {
    reel.remember(current, '入点', 'in')
    current = { ...current, prints: [{ ...shot, start: i / 10 }] }
  }
  assert.equal(reel.step(current, true), original)
  assert(!reel.labels.undo)
  assert.equal(reel.step(original, false)?.prints[0].file, shot.file)
  reel.close()
  assert.deepEqual(held, [12])
})
