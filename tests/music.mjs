// An actual audio graph on the isolated Pages build. Never request a real archive.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

const site = await preview({
  mode: 'test',
  base: '/Childhood/',
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--autoplay-policy=no-user-gesture-required'],
})
const errors = []
try {
  for (const policy of ['allow', 'touchend', 'click', 'pointerup', 'keydown']) {
    const blocked = policy !== 'allow'
    const page = await browser.newPage({
      viewport: blocked ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: blocked,
      isMobile: blocked,
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.addInitScript((policy) => {
      const devices = (window.devices = [])
      const outputs = (window.outputs = [])
      // Leave resume() pending until a real touch. Even a device reporting
      // "running" must not start the score while the request is unresolved.
      let allowed = policy === 'allow'
      document.addEventListener(
        policy,
        (e) => {
          if (e.isTrusted) allowed = true
        },
        true,
      )
      let firstGrant = true
      window.AudioContext = class extends AudioContext {
        get state() {
          return !allowed && policy === 'keydown' ? 'suspended' : super.state
        }
        constructor() {
          super()
          devices.push(this)
        }
        resume() {
          if (!allowed && policy === 'keydown')
            return Promise.reject(new DOMException('blocked', 'NotAllowedError'))
          if (!allowed) return new Promise(() => {})
          if (policy === 'pointerup' && firstGrant) {
            // A browser that accepts only this precise event. Its promise
            // resolves after the other events from the same tap have fired.
            firstGrant = false
            allowed = false
            return super.resume().then(
              () =>
                new Promise((resolve) =>
                  setTimeout(() => {
                    allowed = true
                    resolve()
                  }, 70),
                ),
            )
          }
          return super.resume()
        }
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (out, ...args) {
        if (out === this.context.destination) {
          const exposed = !!document.querySelector('.hero[data-exposed]')
          const meter = this.context.createAnalyser()
          connect.call(this, meter)
          outputs.push({ meter, exposed })
        }
        return connect.call(this, out, ...args)
      }
      window.audible = () => {
        const data = new Float32Array(2048)
        outputs[0]?.meter.getFloatTimeDomainData(data)
        return data.some((v) => Math.abs(v) > 0.003)
      }
    }, policy)
    const sound = page.locator('.cil-sound')
    const cover = Promise.withResolvers()
    await page.route(
      /\/photos\/(h1|sky)\.webp$/,
      async (route) => {
        await cover.promise
        await route.continue()
      },
      { times: 1 },
    )
    await page.goto(site.resolvedUrls.local[0] + '#/', { waitUntil: 'domcontentloaded' })
    try {
      await page.locator('.hero[data-phase=waiting]').waitFor()
      assert.equal(await page.evaluate(() => devices.length), 1, 'one attempt before the cover arrives')
      if (blocked) {
        await page.locator('.cil-sound[data-waiting]').waitFor()
        assert.equal(await sound.getAttribute('aria-pressed'), 'false')
        await page.evaluate(() => document.body.click())
        assert.equal(await page.evaluate(() => outputs.length), 0)
        assert.equal(
          await page.evaluate(() =>
            performance.getEntriesByType('resource').some((r) => r.name.includes('/score-')),
          ),
          false,
        )
        if (policy === 'keydown') await page.keyboard.press('a')
        else await page.touchscreen.tap(134, 32)
      }
      await page.waitForFunction(() => window.audible())
      assert.equal(await sound.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.evaluate(() => outputs[0].exposed), false)
      assert.equal(await page.locator('.hero').getAttribute('data-phase'), 'waiting')
      assert.equal(await page.locator('.sound-invite').count(), 0)
    } finally {
      cover.resolve()
    }
    await page.locator('.hero[data-exposed]').waitFor()
    assert.deepEqual(await page.evaluate(() => [devices.length, outputs.length]), [1, 1])
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
    await page.waitForFunction(() => devices[0].state === 'suspended')
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    await page.waitForFunction(() => devices[0].state === 'running' && window.audible())
    await page.getByRole('button', { name: '下一张封面' }).click()
    await page.locator('.take-up > span:first-child', { hasText: '02' }).waitFor()
    await page.evaluate(() => {
      location.hash = '#/kids'
    })
    await page.locator('.send-wind').waitFor()
    assert.deepEqual(await page.evaluate(() => [devices.length, outputs.length, devices[0].state]), [
      1,
      1,
      'running',
    ])
    await sound.click()
    await page.waitForFunction(() => devices[0].state === 'suspended')
    if (!blocked) {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(site.resolvedUrls.local[0] + '#/')
      await page.reload()
      await page.locator('.hero[data-phase=ready]').waitFor()
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => devices.length), 0, 'a saved mute survives reload and input')
      await sound.click()
      await page.waitForFunction(() => window.audible())
      await page.evaluate(() => {
        location.hash = '#/admin'
      })
      await page.waitForFunction(() => devices[0].state === 'closed')
    }
    await page.close()
    console.log('Music before the cover, continuity, restore and saved mute passed', policy)
  }
  // A reader can mute during the automatic import. A late response must
  // never reconnect this context or make the next room audible again.
  const slow = await browser.newPage()
  slow.setDefaultTimeout(9000)
  slow.on('pageerror', (e) => errors.push(e.message))
  const gate = Promise.withResolvers()
  await slow.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        window.slowContext = this
      }
    }
  })
  await slow.route('**/score-*.js', async (route) => {
    await gate.promise
    await route.continue()
  })
  await slow.goto(site.resolvedUrls.local[0] + '#/', { waitUntil: 'domcontentloaded' })
  const done = slow.waitForResponse('**/score-*.js')
  try {
    await slow.locator('.cil-sound[aria-busy=true]').click()
    await slow.waitForFunction(() => window.slowContext.state === 'closed')
  } finally {
    gate.resolve()
  }
  await done
  await slow.locator('.hero[data-exposed]').waitFor()
  assert.equal(await slow.evaluate(() => localStorage.getItem('childhood.sound.muted')), '1')
  await slow.locator('.cil-sound').click()
  await slow.locator('.cil-sound[aria-pressed=true]').waitFor()
  await slow.close()
  console.log('Cancelling a slow automatic score passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await site.close()
}
