import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryRoll, sequence } from '../src/homeSequence.ts'
import { seed } from '../src/seed.ts'

function photo(i: number, day: number, category: 'teacher' | 'kids' = 'kids') {
  return {
    ...seed[0],
    id: 'photo-' + i,
    cloud: true,
    category,
    date: '2026-03-' + String(day).padStart(2, '0'),
    width: 800,
    height: 600,
  }
}

test('one overlapping date can be explored without repeating either exposure or borrowing another day', () => {
  const photos = Array.from({ length: 12 }, (_, i) => photo(i, 4, i % 2 ? 'teacher' : 'kids'))
  photos.unshift(photo(99, 7))
  const { pairs } = sequence(photos, [])
  assert.equal(pairs.length, 4)
  const prints = pairs.flatMap(({ teacher, kids }) => [teacher, kids])
  assert.equal(new Set(prints).size, 8)
  assert.ok(prints.every((p) => p.date === '2026-03-04'))
})

test('the film strips keep distinct dates and rare portraits in a large landscape library', () => {
  const photos = Array.from({ length: 245 }, (_, i) => photo(i, 1 + (i % 13)))
  photos[162].width = photos[230].width = 400
  const { pairs, picks, ribbon } = sequence(photos, [photos[0].id])
  assert.equal(pairs.length, 0)
  assert.equal(ribbon.length, 24)
  assert.equal(new Set(ribbon).size, 24)
  assert.equal(new Set(ribbon.map((p) => p.date)).size, 13)
  assert.ok(ribbon.every((p) => !picks.includes(p) && p !== photos[0]))
  for (const row of [ribbon.slice(0, 12), ribbon.slice(12)]) assert.ok(row.some((p) => p.width < p.height))
})

test('a small library never invents a date match or adds demo work', () => {
  assert.deepEqual(sequence([], []).ribbon, [])
  const photos = [photo(1, 1, 'teacher'), photo(2, 2), photo(3, 2), photo(4, 3)]
  const { pairs, ribbon } = sequence(photos, [photos[0].id])
  assert.equal(pairs.length, 0)
  assert.deepEqual(ribbon, photos)
})

test('a small album never repeats an exposure in the four prints around the introduction', () => {
  const photos = [photo(1, 1), photo(2, 2), photo(3, 3)]
  for (const length of [1, 2, 3]) {
    const small = photos.slice(0, length)
    const { picks } = sequence(small, [small[0].id])
    assert.equal(picks.length, length)
    assert.deepEqual(new Set(picks), new Set(small))
    if (length > 1) assert.notEqual(picks[0], small[0])
  }
})

test('a paper plane brings four fresh prints at a time, without replacing the cover', () => {
  const all = Array.from({ length: 51 }, (_, i) => photo(i, 1 + Math.min(i, 13)))
  const covers = all.slice(0, 3)
  const picks = all.slice(3, 7)
  const roll = memoryRoll(all, picks, covers)
  assert.deepEqual(roll.slice(0, 4), picks)
  assert.deepEqual(new Set(roll), new Set(all.slice(3)))
  assert.equal(roll.length, all.length - 3)
  assert.equal(new Set(roll.slice(4, 8).map((p) => p.date)).size, 4)
  for (let i = 0; i < roll.length; i += 4) {
    const consecutive = Array.from({ length: 8 }, (_, j) => roll[(i + j) % roll.length])
    assert.equal(new Set(consecutive).size, 8)
  }
  assert.deepEqual(memoryRoll(all.slice(0, 10), picks, covers), picks)
  assert.deepEqual(memoryRoll(all.slice(0, 2), all.slice(0, 2), []), all.slice(0, 2))
})
