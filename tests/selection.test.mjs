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
