import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import test from 'node:test'
import {
  prepareFirstPrint,
  firstPrint,
  releaseFirstPrint,
  discardFirstPrint,
  leaveCover,
} from '../src/cloud/firstCover.ts'

test('only the first visible, detached and settled print may outlive a route, for one short trip', (t) => {
  const win = new EventTarget(),
    doc = new EventTarget()
  const timeouts = new Map()
  Object.assign(win, {
    setTimeout: (fn, ms) => {
      assert.equal(ms, 15000)
      timeouts.set(1, fn)
      return 1
    },
    clearTimeout: (id) => timeouts.delete(id),
  })
  Object.assign(doc, { createElement: () => ({ append() {} }), hidden: false })
  const location = { hash: '#/' }
  const globals = {
    window: win,
    document: doc,
    history: { state: {} },
    location,
    Image: class {
      dataset = {}
      complete = true
      isConnected = false
      naturalWidth = 800
      removeAttribute(key) {
        delete this[key]
      }
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => (old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]))
  }
  const photo = {
    id: 'a',
    src: 'main',
    thumb: 'small',
    cloud: true,
    width: 800,
    height: 600,
    metadata: { srcSet: 'main 800w' },
  }
  function prepare() {
    doc.hidden = false
    location.hash = '#/'
    prepareFirstPrint([photo], ['a'])
    const current = firstPrint(photo)
    assert(current)
    releaseFirstPrint()
    const frame = current.detail
    frame.dataset.printSource = photo.id
    delete frame.srcset
    location.hash = '#/kids'
    return frame
  }
  function released() {
    assert.equal(timeouts.size, 0)
    for (const type of ['pagehide', 'resize', 'popstate', 'hashchange', 'cover-developed'])
      assert.equal(getEventListeners(win, type).length, 0)
    assert.equal(getEventListeners(doc, 'visibilitychange').length, 0)
    assert.equal(firstPrint(photo), undefined)
  }
  for (const setup of [
    (f) => (f.isConnected = true),
    (f) => (f.complete = false),
    (f) => (f.naturalWidth = 0),
    (f) => (f.srcset = 'other'),
    (f) => delete f.dataset.printSource,
    () => (doc.hidden = true),
    () => (location.hash = '#/'),
    () => (location.hash = '#/admin/photos'),
    () => discardFirstPrint(),
  ]) {
    const frame = prepare()
    setup(frame)
    leaveCover(frame)
    released()
  }
  const previous = prepare()
  leaveCover(previous)
  const latest = prepare()
  released()
  leaveCover(latest)
  assert.equal(timeouts.size, 1)
  discardFirstPrint()
  released()
  for (const stop of [
    () => timeouts.get(1)(),
    () => win.dispatchEvent(new Event('resize')),
    () => win.dispatchEvent(new Event('pagehide')),
    () => win.dispatchEvent(new Event('cover-developed')),
    () => doc.dispatchEvent(new Event('visibilitychange')),
    () => discardFirstPrint(),
    () => {
      location.hash = '#/admin'
      win.dispatchEvent(new Event('popstate'))
    },
    () => {
      location.hash = '#/admin/login'
      win.dispatchEvent(new Event('hashchange'))
    },
  ]) {
    const frame = prepare()
    leaveCover({ ...frame })
    released()
    leaveCover(frame)
    assert.equal(timeouts.size, 1)
    assert.equal(firstPrint(photo), undefined)
    // Even on return, the current authorised catalogue and browser must
    // decide what to fetch. There is no image source to replay here.
    location.hash = '#/'
    win.dispatchEvent(new Event('hashchange'))
    assert.equal(timeouts.size, 1)
    stop()
    released()
    leaveCover(frame)
    released()
  }
})
