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
  for (const blocked of [false, true]) {
    const page = await browser.newPage({
      viewport: blocked ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: blocked,
      isMobile: blocked,
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.addInitScript((blocked) => {
      const devices = (window.devices = [])
      const outputs = (window.outputs = [])
      // Leave resume() pending until a real touch. Even a device reporting
      // "running" must not start the score while the request is unresolved.
      let touched = false
      document.addEventListener(
        'touchend',
        (e) => {
          if (e.isTrusted) touched = true
        },
        true,
      )
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          devices.push(this)
        }
        resume() {
          if (blocked && !touched) return new Promise(() => {})
          blocked = false
          return super.resume()
        }
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (out, ...args) {
        if (out === this.context.destination) {
          const layers = document.querySelectorAll('.darkroom, .hero .frames, .hero .live.first')
          const settled =
            layers.length === 3 &&
            [...layers].every((layer) =>
              layer.getAnimations().every((animation) => animation.playState === 'finished'),
            )
          const meter = this.context.createAnalyser()
          connect.call(this, meter)
          outputs.push({ meter, settled })
        }
        return connect.call(this, out, ...args)
      }
      window.audible = () => {
        const data = new Float32Array(2048)
        outputs[0]?.meter.getFloatTimeDomainData(data)
        return data.some((v) => Math.abs(v) > 0.003)
      }
    }, blocked)
    const sound = page.locator('.cil-sound')
    const cover = Promise.withResolvers()
    if (!blocked) {
      await page.route(
        '**/photos/h1.webp',
        async (route) => {
          await cover.promise
          await route.continue()
        },
        { times: 1 },
      )
    }
    await page.goto(site.resolvedUrls.local[0] + '#/', { waitUntil: 'domcontentloaded' })
    if (blocked) {
      await page.locator('.sound-invite').waitFor()
      assert.equal(await sound.getAttribute('aria-pressed'), 'false')
      assert.equal(await page.evaluate(() => outputs.length), 0)
      await page.touchscreen.tap(142, 29)
    } else {
      await page.locator('.hero[data-phase=waiting]').waitFor()
      assert.equal(await page.evaluate(() => devices.length), 0, 'loading must be silent')
      cover.resolve()
    }
    await page.waitForFunction(() => window.audible())
    assert.equal(await sound.getAttribute('aria-pressed'), 'true')
    assert(await page.evaluate(() => outputs[0].settled), 'music must wait for the aperture and cover')
    await page.locator('.sound-invite').waitFor({ state: 'detached' })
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
    console.log(
      blocked ? 'Music after first touch passed' : 'Music after reveal, continuity and saved mute passed',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await site.close()
}
