// Same player from the selection table through a dark projection. Never
// request cloud data, enable browser autoplay, or record the rendered samples.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const site = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-turntable-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await site.listen()
  const root = site.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const width of [390, 1440]) {
    const mobile = width === 390
    const p = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      isMobile: mobile && engine !== 'firefox',
      hasTouch: mobile,
      locale: 'zh-CN',
      reducedMotion: mobile ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(12000)
    const errors = []
    let imports = 0
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith(root + 'src/record/Deck.tsx')) imports++
      if (url.startsWith(root) || url.startsWith('blob:' + root)) return route.continue()
      errors.push('unexpected resource')
      return route.abort()
    })
    await p.addInitScript(() => {
      localStorage.setItem('childhood.sound.muted', '1')
      window.devices = []
      window.probes = new Set()
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          devices.push(this)
        }
      }
      const connect = AudioNode.prototype.connect
      const disconnect = AudioNode.prototype.disconnect
      AudioNode.prototype.connect = function (output, ...rest) {
        if (output === this.context.destination) window.master = this
        if (this === window.master && output instanceof AnalyserNode) probes.add(output)
        return connect.call(this, output, ...rest)
      }
      AudioNode.prototype.disconnect = function (...args) {
        if (this === window.master && args.length === 1) probes.delete(args[0])
        return disconnect.apply(this, args)
      }
    })
    const qa = (s) => p.locator(s)
    const sound = qa('.cil-sound')
    const deck = qa('.record-deck[open]')
    const button = qa('.deck-switch')
    const music = qa('.deck-level input').nth(0)
    const environment = qa('.deck-level input').nth(1)
    const option = (label) => deck.getByRole('button', { name: label, exact: true })
    const visible = async () => {
      await deck.waitFor()
      const layout = await deck.evaluate((node) => ({
        fit: node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1,
        active: node.contains(document.activeElement),
        history: !!history.state.turntable,
      }))
      assert.deepEqual(layout, { fit: true, active: true, history: true })
    }
    const playing = async () => {
      await qa('.record-deck[data-playing=true]').waitFor()
      await p.waitForFunction(
        () => devices.length === 1 && devices[0].state === 'running' && master.gain.value > 0,
      )
    }
    const enter = async (l) => (mobile ? l.tap() : l.click())
    const closed = async () => {
      await deck.waitFor({ state: 'detached' })
      await p.waitForFunction(() => !history.state?.turntable && !probes.size)
    }
    const hold = async () => {
      const bounds = await sound.boundingBox()
      await p.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5)
      await p.mouse.down()
      await deck.waitFor()
      await p.mouse.up()
      await visible()
    }
    await p.goto(root + '#/find/pick')
    const first = qa('.contact-line [data-place="0"]')
    await first.waitFor()
    await enter(first)
    await qa('.projection-link').waitFor()
    assert.equal(imports, 0)
    if (mobile) {
      await qa('.toggle').tap()
      await qa('.top.expanded').waitFor()
      await qa('.cil-levels').tap()
      await visible()
      await p.keyboard.press('Escape')
      await closed()
      await qa('.top.expanded').waitFor()
      await qa('.toggle').tap()
      await qa('.top:not(.expanded)').waitFor()
    }
    await enter(qa('.cil-levels'))
    await visible()
    await enter(option('窗雨'))
    await music.fill('32')
    await environment.fill('85')
    await music.press('ArrowRight')
    assert.equal(await music.inputValue(), '33')
    assert.equal(await p.evaluate(() => devices.length), 0)
    await enter(button)
    await playing()
    if (mobile) {
      assert.equal(await p.evaluate(() => probes.size), 0)
      assert.equal(
        await deck.evaluate(
          (d) => d.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
        0,
      )
      for (const [width, height] of [
        [320, 568],
        [568, 320],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height })
        await visible()
      }
    } else {
      await p.waitForFunction(() => {
        const meter = [...probes][0]
        if (!meter) return false
        const buffer = new Uint8Array(meter.frequencyBinCount)
        meter.getByteFrequencyData(buffer)
        return buffer.some((n) => n > 32)
      })
    }
    for (const label of ['树梢', '海边', '夏夜', '窗雨']) {
      await enter(option(label))
      assert.equal(await option(label).getAttribute('aria-pressed'), 'true')
    }
    await p.goBack()
    await closed()
    await p.waitForFunction(() => document.activeElement?.classList.contains('cil-levels'))
    assert.equal(await sound.getAttribute('aria-pressed'), 'true')
    await p.goForward()
    await visible()
    assert.equal(await music.inputValue(), '33')
    assert.equal(await environment.inputValue(), '85')
    assert.equal(await option('窗雨').getAttribute('aria-pressed'), 'true')
    await p.keyboard.press('Escape')
    await closed()
    await hold()
    await playing()
    await enter(option('关闭小唱机'))
    await closed()
    await enter(qa('.projection-link'))
    await qa('.screen-stage').waitFor()
    await enter(p.getByRole('button', { name: '熄灯', exact: true }))
    await qa('.lamp-audio .cil-sound').waitFor()
    await sound.press('ArrowDown')
    await visible()
    await playing()
    assert.equal(await music.inputValue(), '33')
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await p.waitForFunction(() => devices[0].state === 'suspended' && probes.size === 0)
    await p.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await playing()
    await music.fill('0')
    await deck.getByText('只听环境与音效').waitFor()
    await environment.fill('0')
    await p.waitForFunction(() => devices[0].state === 'suspended')
    assert.equal(await p.evaluate(() => localStorage.getItem('childhood.sound.muted')), '1')
    await enter(qa('.deck-disc'))
    await playing()
    assert.equal(await music.inputValue(), '100')
    assert.equal(await environment.inputValue(), '100')
    await environment.fill('0')
    await deck.getByText('只听配乐').waitFor()
    await enter(qa('.deck-caption button'))
    assert.equal(await environment.inputValue(), '100')
    await enter(button)
    await p.waitForFunction(() => devices[0].state === 'suspended')
    await deck.evaluate((panel) => {
      // A silent turntable can be opened inside a running full-screen projection.
      panel.parentElement.dataset.playing = 'true'
    })
    const turns = await deck
      .locator('.deck-vinyl')
      .evaluate((vinyl) => vinyl.getAnimations().some((a) => a.playState === 'running'))
    assert.equal(turns, false)
    await p.mouse.click(3, 4)
    await closed()
    await qa('.lamp-audio .cil-sound').waitFor()
    assert.equal(await sound.getAttribute('aria-pressed'), 'false')
    assert.equal(await p.evaluate(() => devices.length), 1)
    assert.deepEqual(errors, [])
    await p.close()
    console.log(
      engine,
      width,
      'turntable, level meter, listening modes, touch, Back, Forward, silent hold, suspended tab, projection and single player passed',
    )
  }
} finally {
  await browser?.close()
  await site.close()
}
