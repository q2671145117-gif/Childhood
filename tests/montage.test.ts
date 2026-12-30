import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  centre,
  cutAt,
  dimensions,
  gate,
  grip,
  hold,
  limit,
  project,
  reframe,
  shift,
  start,
} from '../src/montage/sequence.ts'

const near = (a: number, b: number, epsilon = 1e-7) => assert(Math.abs(a - b) < epsilon, a + ' vs ' + b)
test('every cut shares one continuous pose with its incoming frame, including across the loop', () => {
  for (let n = 1; n <= limit; n++) {
    for (let seconds = start(n); seconds <= 30; seconds++) {
      for (let i = 0; i < n; i++) {
        const moment = (i * seconds) / n
        const prior = project(n, seconds, moment - 1e-9)
        const after = project(n, seconds, moment + 1e-9)
        assert.equal(prior.current, i)
        assert.equal(after.current, i)
        assert.equal(after.front, i)
        near(after.mix, 0)
        near(n === 1 ? prior.move : prior.enter, after.move)
        if (n > 1) near(prior.mix, 1)
        const cut = project(n, seconds, cutAt(n, seconds, i))
        assert.equal(cut.current, i)
        assert.equal(cut.mix, 0)
      }
      assert.deepEqual(project(n, seconds, seconds), project(n, seconds, 0))
    }
  }
})

test('the camera always covers the gate on every turn, at all corners', () => {
  for (const shape of ['wide', 'tall', 'square'] as const)
    for (const short of [540, 720]) {
      const [width, height] = dimensions(shape, short)
      assert(!(width % 2 || height % 2))
      assert(width * height <= 1280 * 720)
      for (const ratio of [0.15, 0.56, 1, 4 / 3, 2.7, 8.27])
        for (let step = 0; step <= 100; step++) {
          for (const x of [0, 0.3, 1])
            for (const y of [0, 0.71, 1]) {
              const g = gate(width, height, ratio, { x, y, zoom: 1 }, step / 100, false)
              assert(g.x <= 0 && g.y <= 0)
              assert(g.x + g.w >= width - 1e-7)
              assert(g.y + g.h >= height - 1e-7)
            }
        }
    }
})
test('a pinch keeps the same source pixel under the moving centre, then one finger can continue', () => {
  const a = grip([
    { x: 225, y: 481 },
    { x: 435, y: 541 },
  ])
  const b = grip([
    { x: 168, y: 395 },
    { x: 488, y: 581 },
  ])
  const start = centre()
  const p = gate(720, 1280, 1.6, start, 0.5, false)
  const focus = reframe(720, 1280, 1.6, start, 0.5, false, a, b)
  const q = gate(720, 1280, 1.6, focus, 0.5, false)
  near((a.x - p.x) / p.w, (b.x - q.x) / q.w)
  near((a.y - p.y) / p.h, (b.y - q.y) / q.h)
  const edge = reframe(
    720,
    1280,
    1.6,
    focus,
    0.5,
    false,
    grip([{ x: 340, y: 380 }]),
    grip([{ x: 410, y: 301 }]),
  )
  const r = gate(720, 1280, 1.6, edge, 0.5, false)
  near(r.x - q.x, 70)
  near(r.y - q.y, -79)
  near(r.w, q.w)
  assert.equal(hold(1e5), 1)
})

test('dragging one negative changes its place, never its private framing or other prints', () => {
  const list = [centre(), { ...centre(), x: 0.6 }, centre()]
  const moved = shift(list, 1, 2)
  assert.deepEqual(moved, [list[0], list[2], list[1]])
  assert.equal(list[1].x, 0.6)
  assert.equal(moved[2], list[1])
})
import { Takes, type Take } from '../src/montage/takes.ts'
function mock(...ids: number[]): Take {
  return {
    prints: ids.map((id) => ({ id, focus: centre() }) as Take['prints'][number]),
    at: 0,
    index: 0,
    settings: { shape: 'square', style: 'halo', compact: false, seconds: 12 },
  }
}

test('one drag means one undo, redo keeps focus, a branch forgets the redo', () => {
  const closed: number[] = []
  const log = new Takes((print) => closed.push(print.id))
  const first = mock(1, 2)
  log.imported(first.prints)
  log.remember(first, 'crop', 'drag')
  for (let i = 0; i < 56; i++) log.remember(mock(1, 2), 'crop', 'drag')
  const second = mock(1, 2)
  second.prints[0].focus.zoom = 1.68
  log.separate()
  assert.equal(log.step(second, true), first)
  assert.deepEqual(log.labels, { undo: undefined, redo: 'crop' })
  assert.equal(log.step(first, false)?.prints[0].focus.zoom, 1.68)
  log.step(second, true)
  log.remember(first, 'move')
  assert.equal(log.step(first, false), undefined)
  log.close()
  log.close()
  assert.deepEqual(closed, [1, 2])
})

test('undo never keeps more than eight local photos after replacement imports', () => {
  const closed: number[] = []
  const log = new Takes((print) => closed.push(print.id))
  const roll = mock(1, 2, 3, 4, 5, 6, 7, 8)
  log.imported(roll.prints)
  log.remember(roll, 'remove')
  const short = mock(1, 2, 3, 4, 5, 6)
  log.remember(short, 'add')
  const next = mock(1, 2, 3, 4, 5, 6, 9, 10)
  log.imported(next.prints)
  assert.deepEqual(closed, [7, 8])
  assert.equal(log.step(next, true), short)
  assert.equal(log.step(short, true), undefined)
  log.remember(short, 'add')
  log.imported(mock(1, 2, 3, 4, 5, 6, 11).prints)
  assert.deepEqual(closed, [7, 8, 9, 10])
  log.close()
  assert.equal(closed.length, 11)
  assert.equal(new Set(closed).size, 11)
})
import { wind } from '../src/montage/reel.ts'

test('the film perforations, print positions and gaps meet at every cut in either orientation', () => {
  for (const ratios of [
    [1.6],
    [0.12, 5.7],
    [1.88, 0.62, 1, 0.92],
    [0.74, 1.95, 1.33, 0.4, 3.8, 0.31, 2, 0.67],
  ]) {
    const n = ratios.length
    const seconds = start(n)
    for (const length of [1, 16 / 9]) {
      for (let i = 0; i < n; i++) {
        const at = (seconds * i) / n
        const track = (when: number) => wind(ratios, length, project(n, seconds, when))
        const now = track(at + 1e-8)
        const before = track(at - 1e-8)
        near(
          Math.sin((2 * Math.PI * now.phase) / now.pitch),
          Math.sin((2 * Math.PI * before.phase) / before.pitch),
          1e-6,
        )
        for (const view of now.views) {
          if (Math.abs(view.x) > length / 2 + view.size / 2) continue
          const from = before.views.find((v) => v.index === view.index && Math.abs(v.x - view.x) < 1e-6)
          assert(from)
          near(from.size, view.size)
        }
        const frame = track(at - 1 / 24)
        const prior = frame.views.find((v) => v.index === i && Math.abs(v.x) < 0.08)
        assert(prior)
        assert(Math.abs(prior.x - now.views[0].x) < 0.011)
      }
      for (let it = 0; it < 300; it++) {
        const frames = wind(ratios, length, project(n, seconds, (it * seconds) / 300)).views.sort(
          (a, b) => a.x - b.x,
        )
        assert(frames[0].x - frames[0].size / 2 <= -length / 2)
        assert(frames.at(-1)!.x + frames.at(-1)!.size / 2 >= length / 2)
        for (let k = 1; k < frames.length; k++)
          near(frames[k].x - frames[k].size / 2, frames[k - 1].x + frames[k - 1].size / 2)
      }
    }
  }
})
