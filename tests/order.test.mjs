import assert from 'node:assert/strict'
import test from 'node:test'
import { selectionTray } from '../src/selection.ts'
import { arranged, moveItem, orderHistory } from '../src/reel/order.ts'

const photos = Object.freeze(
  [
    { id: 'a', category: 'kids', date: '2025-04-09' },
    { id: 'b', category: 'kids', date: '2024-04-01' },
    { id: 'c', category: 'teacher', date: '2025-04-09' },
    { id: 'd', category: 'teacher', date: '2023-04-09' },
    { id: 'e', category: 'teacher', date: '2026-01-01' },
  ].map((x) => Object.freeze({ ...x, cloud: true, published: true })),
)
const list = (rows) => rows.map((p) => p.id).join('')
function begin() {
  const tray = selectionTray()
  tray.catalog([...photos, { id: 'other' }, { id: 'private', cloud: true, published: false }])
  tray.batch(
    photos.map((p) => p.id),
    'add',
  )
  return { tray, edits: orderHistory(tray) }
}

test('date order is stable even for ties in reverse. Each eye keeps its own order', () => {
  assert.equal(list(arranged(photos, 'old')), 'dbace')
  assert.equal(list(arranged(photos, 'recent')), 'eacbd')
  assert.equal(list(arranged(photos, 'mix')), 'acbde')
  assert.equal(list(arranged(photos.slice(2), 'mix')), 'cde')
  const reverse = arranged(photos, 'backwards')
  assert.equal(list(reverse), 'edcba')
  assert.equal(list(arranged(reverse, 'mix')), 'ebdac')
  assert.equal(list(moveItem(photos, 1, 4)), 'acdeb')
  assert.equal(list(moveItem(photos, 4, 0)), 'eabcd')
  for (const to of [-1, NaN, 0, 2.5, Infinity, photos.length]) {
    assert.equal(moveItem(photos, 0, to), photos)
    assert.equal(moveItem(photos, to, 0), photos)
  }
  assert.equal(list(photos), 'abcde')
})
test('no shuffle drops or duplicates a picture, including a 4,096-print show', () => {
  for (const size of [0, 1, 2, 4, 5, 27, 459, 4096]) {
    const batch = Array.from({ length: size }, (_, id) => ({ id: String(id) }))
    for (const r of [() => 0, () => 0.5, () => 0.999999, undefined]) {
      const shuffled = arranged(batch, 'shuffle', r)
      assert.equal(shuffled.length, batch.length)
      assert.deepEqual(new Set(shuffled), new Set(batch))
      if (size > 1) assert.notDeepEqual(shuffled, batch)
    }
    for (const key of ['mix', 'old', 'recent', 'backwards'])
      assert.deepEqual(new Set(arranged(batch, key)), new Set(batch))
  }
})

test('move, reorder and remove all undo down to the original position', () => {
  const { tray, edits } = begin()
  tray.select(2)
  assert.equal(edits.move(2, 0), true)
  assert.equal(edits.undo, '移动')
  assert.equal(tray.read().join(''), 'cabde')
  const reverse = ['e', 'd', 'b', 'a', 'c']
  assert.equal(edits.reorder(reverse, '倒放顺序', 'e'), true)
  reverse.length = 0
  assert.equal(tray.read().join(''), 'edbac')
  assert.equal(tray.position(), 'e')
  for (const id of ['e', 'd', 'b', 'a', 'c']) assert(edits.remove(id))
  assert.deepEqual(tray.read(), [])
  assert.equal(tray.position(), undefined)
  assert.equal(edits.undo, '移出')
  for (const id of ['c', 'a', 'b', 'd', 'e']) {
    assert(edits.step())
    assert.equal(tray.position(), id)
  }
  assert.equal(edits.undo, '倒放顺序')
  assert(edits.step())
  assert.equal(tray.position(), 'c')
  assert.equal(tray.read().join(''), 'cabde')
  assert(edits.step())
  assert.equal(tray.position(), 'c')
  assert.equal(tray.read().join(''), 'abcde')
  assert(!edits.step())
  for (let n = 0; n < 7; n++) assert(edits.step(true))
  assert(!edits.step(true))
  assert.deepEqual(tray.read(), [])
})

test('an editing session cannot inject, replace or duplicate selections', () => {
  const { tray, edits } = begin()
  const desk = tray.edition()
  for (const ids of [
    ['a', 'other'],
    ['a', 'private'],
    ['a', 'a'],
    ['a', 'z'],
  ])
    assert(!desk.apply(ids))
  assert(!desk.apply(['a'], 'b'))
  assert(!edits.reorder(['a', 'b', 'c', 'd', 'd'], 'dup', 'a'))
  assert(!edits.reorder(['a', 'b', 'c', 'd', 'other'], 'foreign', 'a'))
  assert(!edits.reorder(['a'], 'drop', 'a'))
  assert.equal(edits.undo, undefined)
  assert(!edits.remove('other'))
  assert(!edits.move(0, 5))
  assert(edits.remove('e'))
  assert(!edits.reorder(['a', 'b', 'c', 'd', 'e'], 'return', 'e'))
  assert(!desk.apply(['a']))
  assert.equal(tray.read().join(''), 'abcd')
})

test('undo expires on catalogue reprojection, withdrawal, a new edit, or clear', () => {
  for (const interrupt of [
    (tray) => tray.catalog(photos),
    (tray) => tray.catalog(photos.slice(1)),
    (tray) => tray.catalog(undefined),
    (tray) => tray.batch(['d'], 'remove'),
    (tray) => tray.move('d', 0),
    (tray) => tray.toggle('other'),
    (tray) => tray.clear(),
  ]) {
    const { tray, edits } = begin()
    edits.remove('a')
    edits.move(0, 1)
    edits.step()
    assert(edits.undo && edits.redo)
    interrupt(tray)
    const before = tray.read()
    assert(!edits.undo && !edits.redo)
    assert(!edits.step())
    assert(!edits.step(true))
    assert.equal(tray.read(), before)
    if (before.length >= 2) {
      assert(edits.move(1, 0))
      assert(edits.step())
      assert(!edits.step())
      assert.deepEqual(tray.read(), before)
    }
  }
  const { tray, edits } = begin()
  edits.remove('b')
  edits.clear()
  assert(!edits.undo && !edits.redo)
  assert(!edits.step())
  assert.equal(tray.read().length, 0)
})

test('undo keeps 24 edits at most and a new edit invalidates redo', () => {
  const { edits } = begin()
  for (let n = 0; n < 60; n++) assert(edits.move(1, 2))
  for (let n = 0; n < 24; n++) assert(edits.step())
  assert(!edits.step())
  assert(edits.step(true))
  assert(!edits.move(0, 0))
  assert(edits.redo)
  assert(edits.remove('e'))
  assert(!edits.redo)
})
