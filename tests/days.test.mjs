import assert from 'node:assert/strict'
import test from 'node:test'
import { dateCover, moonAt, yearPages } from '../src/days.ts'

test('the three indexes use the published album cover if present and ignore a missing reference', () => {
  const list = [
    { id: 'a', width: 500, height: 800, category: 'kids', album: { coverId: 'c' } },
    { id: 'b', width: 900, height: 600, category: 'teacher' },
    { id: 'c', width: 450, height: 600, category: 'kids' },
  ]
  assert.equal(dateCover(list).id, 'c')
  assert.equal(dateCover(list.slice(0, 2)).id, 'b')
  assert.equal(dateCover(list.slice(0, 1)).id, 'a')
})

test('the stamp index keeps occupied months, leap days and year boundaries', () => {
  const dates = ['2026-01-01', '2025-12-31', '2024-03-01', '2024-02-29', '2024-02-28']
  const pages = yearPages(dates)
  assert.deepEqual([...pages.keys()], ['2026', '2025', '2024'])
  assert.deepEqual(pages.get('2024').get('2024-02'), dates.slice(-2))
  assert.deepEqual(
    [...pages.values()].flatMap((p) => [...p.values()].flat()),
    dates,
  )
})

test('approximate lunar illustration uses a fixed sampling time independent of the viewing timezone', () => {
  assert.equal(moonAt('2024-04-08').name, '新月')
  assert.equal(moonAt('2024-04-24').name, '满月')
  assert.equal(moonAt('1999-08-11').name, '新月')
})
