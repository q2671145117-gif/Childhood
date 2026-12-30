import { test } from 'node:test'
import assert from 'node:assert/strict'
import { programmes } from '../src/bill/lineup.ts'
import type { Photo } from '../src/types.ts'

function shot(n: number, category: Photo['category'] = 'teacher', fields: Partial<Photo> = {}): Photo {
  const date = new Date(Date.UTC(2025, 0, n + 1)).toISOString().slice(0, 10)
  return {
    id: category + n,
    category,
    date,
    width: 40,
    height: 50,
    title: '',
    child: '',
    src: '',
    thumb: '',
    caption: '',
    ...fields,
  }
}

test('an empty cinema does not invent a programme, even for the home cover', () => {
  assert.deepEqual(programmes([]), [])
  const one = shot(1)
  assert.deepEqual(
    programmes([
      one,
      one,
      shot(3, 'teacher', { homeOnly: true }),
      shot(5, 'kids', { cloud: true }),
      shot(6, 'kids', { cloud: true, pending: true, published: true }),
      shot(7, 'kids', { deleted: true }),
      shot(9, 'kids', { date: '' }),
    ]),
    [],
  )
  const second = shot(5, 'kids', { cloud: true, published: true })
  assert.deepEqual(programmes([second, one, one])[0].ids, [one.id, second.id])
})

test('a year of daily exhibitions keeps its bookends and changes the days inside', () => {
  const source = Array.from({ length: 365 }, (_, i) => shot(i)).reverse()
  const [one] = programmes(source)
  const [two] = programmes(source, 1)
  assert(one.more)
  assert.equal(one.ids.length, 8)
  assert.equal(one.from, '2025-01-01')
  assert.equal(one.until, '2025-12-31')
  assert.equal(one.ids[0], source.at(-1)!.id)
  assert.equal(one.ids.at(-1), source[0].id)
  assert.equal(source[0].date, '2025-12-31')
  for (let n = 1; n < 7; n++) assert.notEqual(one.ids[n], two.ids[n])
})

test('the two perspectives always travel together, even on an uneven day', () => {
  const left = Array.from({ length: 10 }, (_, n) => shot(n))
  const right = [shot(3, 'kids'), shot(3, 'kids', { id: 'extra' }), shot(7, 'kids'), shot(23, 'kids')]
  const [timeline, pair, kids, adult] = programmes([...right, ...left])
  assert.equal(timeline.ids.length, 8)
  assert.equal(pair.scene, 'pair')
  assert.deepEqual(pair.ids, ['teacher3', 'kids3', 'teacher7', 'kids7'])
  assert.equal(kids.ids.length, 4)
  assert.equal(adult.ids.length, 8)
  assert.equal(programmes([...right, ...left], 1).find((p) => p.scene === 'pair')!.ids[1], 'extra')
})

test('one day can fill the reel without duplicates and a new roll advances the visit', () => {
  const photos = Array.from({ length: 11 }, (_, n) => shot(1, 'kids', { id: String(n) }))
  const [r] = programmes(photos, 9)
  assert.deepEqual(r.ids, ['9', '10', '0', '1', '2', '3', '4', '5'])
  assert.equal(r.from, r.until)
  const [s] = programmes(photos.slice(0, 3))
  assert.equal(s.more, false)
  assert.deepEqual(s.ids, ['0', '1', '2'])
})
