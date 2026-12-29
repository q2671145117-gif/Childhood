// Browser-only stationery. No account, private material, real storage, or outbound services.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-reply-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await app.listen()
  const root = app.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const phone of [true, false]) {
    const size = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({
      viewport: size,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      acceptDownloads: true,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(15000)
    const errors = []
    const sent = []
    const stationery = []
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('request', (request) => {
      if (
        !['GET', 'HEAD'].includes(request.method()) ||
        (!request.url().startsWith(root) && /^https?:/.test(request.url()))
      )
        sent.push(request.method())
      if (request.resourceType() === 'image' && request.url().includes('/almanac.'))
        stationery.push(request.url())
    })
    const $ = (s) => p.locator(s)
    const focus = (s) => p.waitForFunction((sel) => document.activeElement?.matches(sel), s)
    const key = (s) => p.keyboard.press(s)
    const idle = () =>
      p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))))
    const enter = $('.write-back')
    const field = $('.mail-lines')
    const launch = $('.mail-tin .mail-launch')
    const save = $('.mail-tin .mail-download')
    const choose = $('.mail-choice')
    const write = $('.mail-switch button').first()
    const draw = $('.mail-switch button').last()
    const paper = $('.mail-leaf')
    const studio = $('.mail-studio')
    const ink = $('.mail-sketch')
    const undo = $('[aria-label="撤销上一笔"]')
    const redo = $('[aria-label="重做一笔"]')
    const message = '给风筝的小小秘密🌱\n\n把今天的风寄给你。\n\n　　　　　小画家'
    const noTrace = async () => {
      assert.equal(
        await p.evaluate(
          (text) =>
            JSON.stringify([history.state, localStorage, sessionStorage, location.href]).includes(text),
          message.split('\n')[0],
        ),
        false,
      )
      assert.deepEqual(sent, [])
    }
    const standby = async () => {
      await paper.waitFor()
      await p.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll('.mail-leaf,.mail-rack button'))
            .flatMap((e) => e.getAnimations())
            .some((a) => a.playState === 'running'),
      )
      await idle()
    }
    const checkInk = async () =>
      ink.evaluate((c) => {
        const g = c.getContext('2d')
        let n = 0
        const bytes = g.getImageData(0, 0, c.width, c.height).data
        for (let i = 3; i < bytes.length; i += 4) if (bytes[i] > 125) n++
        return n
      })
    const exportPng = async () => {
      const [file] = await Promise.all([p.waitForEvent('download'), save.click()])
      const data = await readFile(await file.path())
      assert.match(file.suggestedFilename(), /\.png$/)
      assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [2100, 2970])
      assert(data.length > 100000)
      await file.delete()
      return data
    }

    await p.goto(root + '#/future')
    const envelope = $('.envelope')
    await envelope.waitFor()
    const before = await envelope.boundingBox()
    assert.equal(stationery.length, 0)
    await envelope.click()
    await $('.future.open').waitFor()
    await enter.scrollIntoViewIfNeeded()
    await idle()
    const y = await p.evaluate(() => scrollY)
    await enter.click()
    await standby()
    assert.equal(stationery.length, 1)
    assert.equal(await launch.isDisabled(), true)
    assert.equal(await field.getAttribute('autocomplete'), 'off')
    assert.equal(await $('.mail-exit').getAttribute('aria-label'), '返回信件')
    const empty = phone ? await exportPng() : null
    await field.fill('风'.repeat(203) + '\n最后的句子')
    await $('.mail-lines[aria-invalid=true]').waitFor()
    assert((await save.isDisabled()) && (await launch.isDisabled()) && (await $('.mail-press').isDisabled()))
    await key('Escape')
    assert.equal(await studio.count(), 1)
    assert((await field.inputValue()).endsWith('最后的句子'))
    await field.fill(message)
    await key('Escape')
    assert.equal(await field.getAttribute('aria-invalid'), 'false')
    for (let i = 0; i < 4; i++) {
      await choose.nth(i).click()
      assert.equal(await choose.nth(i).getAttribute('aria-pressed'), 'true')
      assert.equal(await field.inputValue(), message)
    }
    const at = await paper.boundingBox()
    await draw.click()
    assert(await field.isDisabled())
    const moved = await paper.boundingBox()
    assert(Math.abs(at.y - moved.y) < 1.2)
    assert.equal(await undo.isDisabled(), true)
    await $('.mail-crayons button').nth(1).click()
    const tap = async (u, v) => {
      const x = at.x + at.width * u,
        y = at.y + at.height * v
      if (phone) await p.touchscreen.tap(x, y)
      else await p.mouse.click(x, y)
    }
    await tap(0.32, 0.58)
    assert((await checkInk()) > 2)
    await undo.click()
    assert.equal(await checkInk(), 0)
    await redo.click()
    await p.mouse.move(at.x + at.width * 0.2, at.y + at.height * 0.67)
    await p.mouse.down()
    await p.mouse.move(at.x + at.width * 0.7, at.y + at.height * 0.62, { steps: 7 })
    await p.mouse.up()
    const filled = await checkInk()
    assert(filled > 1000)
    await key('Control+z')
    assert((await checkInk()) < filled)
    await key('Control+Shift+z')
    assert.equal(await checkInk(), filled)
    await choose.first().click()
    if (phone) {
      for (const [width, height] of [
        [320, 568],
        [568, 320],
        [375, 667],
        [768, 1024],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height })
        await idle()
        const box = await studio.evaluate((s) => [
          s.scrollWidth - s.clientWidth,
          s.scrollHeight - s.clientHeight,
        ])
        assert(box[0] === 0 && box[1] <= 1, [width, height, ...box].join('/'))
        assert.equal(await checkInk(), filled)
      }
    }
    await write.click()
    assert.equal(await field.inputValue(), message)
    const penned = await exportPng()
    if (empty) assert(!empty.equals(penned))
    if (engine === 'chromium') {
      const doc = await p.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })
      assert.equal(doc.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1)
      assert(doc.length > 50000)
      await p.waitForFunction(() => document.querySelector('.mail-print')?.width === 0)
    }
    // The retry path must keep the actual drawing and words, even after losing a canvas.
    await ink.dispatchEvent('contextlost')
    await $('.mail-hold button').click()
    await standby()
    assert.equal(await field.inputValue(), message)
    assert.equal(await checkInk(), filled)
    await noTrace()
    await launch.click()
    if (phone) assert.equal(await $('.mail-wings').count(), 0)
    else {
      await $('.mail-wings').waitFor()
      await $('.mail-skip').click()
      await $('.mail-altitude .mail-launch').click()
      await $('.mail-wings').waitFor()
      await p.waitForFunction(() => document.querySelector('.evening:not([inert]):not([data-resting])'))
    }
    await $('.mail-altitude').waitFor({ timeout: 24000 })
    assert.equal(await $('.mail-wings').count(), 0)
    await key('Escape')
    await focus('.mail-tin .mail-launch')
    assert.equal(await field.inputValue(), message)
    await p.goBack()
    await studio.waitFor({ state: 'detached' })
    await focus('.write-back')
    assert.match(await enter.innerText(), /继续写/)
    assert(Math.abs((await p.evaluate(() => scrollY)) - y) < 3)
    await p.goForward()
    await standby()
    assert.equal(await field.inputValue(), message)
    assert.equal(await checkInk(), filled)
    await key('Escape')
    await studio.waitFor({ state: 'detached' })
    await $('.letter-end button').first().click()
    await $('.future.sealed').waitFor()
    const after = await envelope.boundingBox()
    assert(Math.abs(after.width - before.width) < 3 && Math.abs(after.height - before.height) < 3)
    await envelope.click()
    await $('.future.open').waitFor()
    await enter.click()
    await standby()
    assert.equal(await field.inputValue(), message)
    await noTrace()
    await p.reload()
    await $('.future.open').waitFor()
    await enter.click()
    await standby()
    assert.equal(await field.inputValue(), '')
    assert.equal(await checkInk(), 0)
    await noTrace()
    assert.deepEqual(errors, [])
    await p.close()
    console.log(
      'Four seasons, writing and overflow, pencil undo and redo, save, flight, print and return passed',
      engine,
      size.width,
    )
  }
} finally {
  await browser?.close()
  await app.close()
}
