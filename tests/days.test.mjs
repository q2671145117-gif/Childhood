import assert from 'node:assert/strict'
import test from 'node:test'
import { dateCover, moonAt, yearPages, diaryIndex, markedDates } from '../src/days.ts'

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

test('a chosen day moves between editions without reordering the archive or reviving an unpublished day', () => {
  const days = ['2026-02-03', '2026-01-22', '2026-01-18', '2026-01-14', '2025-03-11']
  const original = days.slice()
  const state = { diaryDay: '2026-01-18' }
  const calendar = diaryIndex(days, '#/dates/calendar', state)
  const year = diaryIndex(days, '#/dates/year', state)
  assert.equal(year.annualPage, calendar.archiveView.filter)
  assert.equal(year.annualPage, '2026-01')
  assert.deepEqual(markedDates(days, year.annualPage, year.dateMarker), {
    visible: ['2026-01-18', '2026-01-22', '2026-01-14'],
    marker: '2026-01-18',
  })
  assert.deepEqual(markedDates(days, '', year.dateMarker), { visible: original, marker: undefined })
  assert.equal(diaryIndex(days, '#/dates', { diaryPeriod: '2026-01' }).diaryDay, '2026-01-22')
  assert.equal(diaryIndex(days, '#/dates/year', { diaryDay: '2026-01-23' }).dateMarker, undefined)
  assert.deepEqual(original, days)
})
