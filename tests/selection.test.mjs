import test from 'node:test'
import assert from 'node:assert/strict'
import { selectionTray } from '../src/selection.ts'

test('a screening keeps only this visit’s available identifiers, in pick order', () => {
  const tray = selectionTray()
  const photos = [
    { id: 'a', published: true, cloud: true },
    { id: 'b', published: true, cloud: true },
    { id: 'draft', cloud: true, published: false },
    { id: 'cover', homeOnly: true },
    { id: 'pending', pending: true },
    { id: 'trash', deleted: true },
    { id: 'c', published: true, cloud: true },
  ]
  let changes = 0
  const stop = tray.listen(() => changes++)
  tray.catalog(photos)
  for (const id of ['draft', 'cover', 'pending', 'trash', 'missing']) assert.equal(tray.toggle(id), undefined)
  assert.equal(changes, 0)
  for (const id of ['c', 'b', 'a']) tray.toggle(id)
  assert.deepEqual(tray.read(), ['c', 'b', 'a'])
  tray.move('a', 0)
  tray.move('c', -1)
  tray.move('missing', 2)
  assert.deepEqual(tray.read(), ['a', 'c', 'b'])
  assert.deepEqual(tray.toggle('c'), { add: false, count: 2 })
  tray.catalog([photos[1]])
  assert.deepEqual(tray.read(), ['b'])
  tray.catalog(photos)
  assert.deepEqual(tray.read(), ['b'])
  assert.deepEqual(selectionTray().read(), [])
  stop()
  tray.clear()
  assert.equal(changes, 6)
  assert.deepEqual(tray.read(), [])
})

test('a return visit remembers the current mount, even when earlier slides are removed', () => {
  const tray = selectionTray()
  tray.catalog(['a', 'b', 'c', 'd'].map((id) => ({ id })))
  for (const id of ['a', 'b', 'c', 'd']) tray.toggle(id)
  assert.equal(tray.position(), 'a')
  tray.select(2)
  tray.toggle('b')
  assert.equal(tray.position(), 'c')
  tray.move('c', 2)
  tray.select(100)
  assert.equal(tray.position(), 'c')
  tray.toggle('c')
  assert.equal(tray.position(), 'd')
  tray.clear()
  assert.equal(tray.position(), undefined)
})

test('an unavailable catalogue hides the tray until a new read confirms its order and position', () => {
  const tray = selectionTray()
  const photos = ['a', 'b', 'c', 'd'].map((id) => ({ id, cloud: true, published: true }))
  tray.catalog(photos)
  for (const id of ['b', 'c', 'a']) tray.toggle(id)
  tray.move('a', 0)
  tray.select(1)
  const changes = []
  tray.listen(() => changes.push([tray.read(), tray.position()]))

  tray.catalog(undefined)
  const hidden = tray.read()
  assert.deepEqual(hidden, [])
  assert.equal(tray.position(), undefined)
  assert.equal(tray.available('b'), false)
  assert.equal(tray.toggle('d'), undefined)
  tray.select(2)
  tray.move('a', 2)
  tray.catalog(undefined)
  assert.equal(tray.read(), hidden)
  assert.deepEqual(changes, [[[], undefined]])

  tray.catalog(photos.toReversed())
  assert.deepEqual(changes, [
    [[], undefined],
    [['a', 'b', 'c'], 'b'],
  ])
  assert.equal(tray.available('b'), true)
})

test('only a successful read can withdraw hidden picks, including the last one', () => {
  const tray = selectionTray()
  const photos = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, cloud: true, published: true }))
  tray.catalog(photos)
  for (const id of ['b', 'e', 'a', 'd', 'c']) tray.toggle(id)
  tray.select(3)
  tray.catalog(undefined)
  tray.catalog([photos[2], photos[3], { ...photos[0], published: false }, { ...photos[1], pending: true }])
  assert.deepEqual(tray.read(), ['d', 'c'])
  assert.equal(tray.position(), 'd')
  tray.catalog(undefined)
  tray.catalog([photos[2]])
  assert.equal(tray.position(), 'c')
  tray.catalog(photos)
  assert.deepEqual(tray.read(), ['c'])
  tray.catalog(undefined)
  tray.catalog([])
  tray.catalog(photos)
  assert.deepEqual(tray.read(), [])
  assert.equal(tray.position(), undefined)
})
test('one reversible edit keeps the previous order, skips withdrawn prints and cannot be replayed', () => {
  const tray = selectionTray()
  const prints = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, cloud: true, published: true }))
  tray.catalog([...prints, { id: 'draft', cloud: true, published: false }, { id: 'deleted', deleted: true }])
  let changes = 0
  tray.listen(() => changes++)
  tray.toggle('c')
  tray.toggle('a')
  tray.select(1)
  const add = tray.batch(['e', 'd', 'c', 'b', 'c', 'd', 'draft', 'deleted', 'unknown'], 'add')
  assert.equal(add.count, 3)
  assert.equal(changes, 4)
  assert.equal(tray.position(), 'a')
  assert.deepEqual(tray.read(), ['c', 'a', 'e', 'd', 'b'])
  assert.equal(tray.batch(['c', 'a'], 'add'), undefined)
  assert.equal(tray.batch(['draft'], 'remove'), undefined)
  assert.equal(add.valid(), true)
  add.undo()
  assert.deepEqual(tray.read(), ['c', 'a'])
  assert.equal(add.valid(), false)
  add.undo()
  assert.equal(changes, 5)
  const remove = tray.batch(['a', 'b', 'c'], 'remove')
  assert.equal(remove.count, 2)
  assert.deepEqual(tray.read(), [])
  remove.undo()
  assert.equal(tray.position(), 'a')
  assert.deepEqual(tray.read(), ['c', 'a'])
  const cleared = tray.batch(['a', 'c'], 'remove')
  tray.toggle('e')
  tray.toggle('e')
  cleared.undo()
  assert.deepEqual(tray.read(), [])
  tray.toggle('c')
  const last = tray.batch(['c'], 'remove')
  tray.catalog(undefined)
  assert.equal(tray.batch(['e'], 'add'), undefined)
  tray.catalog(prints.filter((p) => p.id !== 'c'))
  last.undo()
  assert.deepEqual(tray.read(), [])
})

test('a large range issues one signal and keeps only current public identifiers', () => {
  const tray = selectionTray()
  const all = Array.from({ length: 50000 }, (_, i) => ({ id: 'p' + i, cloud: true, published: i % 5 !== 0 }))
  tray.catalog(all)
  let changes = 0
  tray.listen(() => changes++)
  const result = tray.batch(
    all.map((p) => p.id),
    'add',
  )
  assert.equal(result.count, 40000)
  assert.equal(changes, 1)
  assert.equal(tray.read()[0], 'p1')
  assert.equal(tray.position(), 'p1')
  result.undo()
  assert.equal(changes, 2)
  assert.equal(tray.position(), undefined)
})
