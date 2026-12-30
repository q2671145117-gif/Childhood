// Local demonstration photographs only. No public catalogue or credentials.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium, firefox, webkit } from 'playwright'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: 'node_modules/.vite-order-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await app.listen()
  const base = app.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath:
      engine === 'chromium'
        ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
        : undefined,
  })
  const errors = []
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      locale: 'zh-CN',
      hasTouch: width < 500,
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(8000)
    await p.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()))
    let images = 0
    p.on('request', (r) => {
      if (r.resourceType() === 'image') images++
    })
    p.on('pageerror', (e) => errors.push(e.message))
    const button = (name) => p.getByRole('button', { name, exact: true })
    const q = (sel) => p.locator(sel)
    const dialog = q('dialog.quick-roll[open]')
    const opener = q('.order-ticket')
    const on = () => dialog.waitFor()
    const off = async () => {
      await dialog.waitFor({ state: 'detached' })
      await p.waitForFunction(() => !history.state?.orderTicket)
      assert.equal(new URL(p.url()).hash, '#/screening')
      await opener.waitFor()
    }
    const order = () =>
      p.evaluate(async () => {
        const { tray } = await import('/src/selection.ts')
        return [tray.read(), tray.position()]
      })
    await p.goto(base + '#/screening')
    await q('.bill-project').waitFor()
    await q('.bill-project').click()
    await button('整理').click()
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.card-mount img')].some((i) => i.naturalWidth),
    )
    await p.evaluate(() => document.fonts.ready)
    const initial = await order()
    const [ids, first] = initial,
      n = ids.length
    assert(n >= 4 && first === ids[0])
    const moving = [...ids.slice(1), first]
    const clear = await q('.order-clear').boundingBox()
    assert(clear.width >= 44 && clear.height >= 44)
    await opener.click()
    await on()
    await dialog.locator('canvas[data-lit]').first().waitFor()
    assert(
      await dialog.evaluate(
        (d) => d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1,
      ),
    )
    const text = dialog.locator('input[type=text]')
    const range = dialog.locator('input[type=range]')
    const confirm = dialog.locator('.reel-apply')
    assert(await confirm.isDisabled())
    for (const raw of ['', '0', '1.3', '1e2', '-2', String(n + 1)]) {
      await text.fill(raw)
      assert.equal(await text.getAttribute('aria-invalid'), 'true')
      assert(await confirm.isDisabled())
    }
    await text.fill('２')
    assert.equal(await range.inputValue(), '2')
    await text.press('ArrowUp')
    assert.equal(await text.inputValue(), '3')
    assert.deepEqual(await order(), initial)
    if (width === 390) {
      // Chrome on Android can shrink the visual viewport for a number
      // pad while leaving layout viewport units unchanged.
      await text.focus()
      await p.evaluate(() => {
        const v = window.visualViewport
        Object.defineProperties(v, {
          height: { value: 321, configurable: true },
          offsetTop: { value: 65, configurable: true },
          scale: { value: 1, configurable: true },
        })
        v.dispatchEvent(new Event('resize'))
      })
      await p.waitForFunction(() => {
        const d = document.querySelector('.quick-roll[data-keypad]')
        if (!d) return false
        const top = d.querySelector('input').getBoundingClientRect().top
        const end = d.querySelector('.reel-apply').getBoundingClientRect().bottom
        return top >= 65 && end <= 386
      })
      assert(await text.evaluate((el) => el === document.activeElement))
      await p.evaluate(() => {
        const v = window.visualViewport
        for (const k of ['offsetTop', 'height', 'scale']) delete v[k]
        v.dispatchEvent(new Event('resize'))
      })
      assert.equal(await dialog.getAttribute('data-keypad'), null)
    }
    const beforeImages = images
    await range.evaluate(async (el) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      for (let i = 0; i < 100; i++) {
        setter.call(el, 1 + (i % +el.max))
        el.dispatchEvent(new Event('input', { bubbles: true }))
        if (i % 10 === 0) await new Promise(requestAnimationFrame)
      }
    })
    await button('最前').click()
    assert(await confirm.isDisabled())
    await button('最后').click()
    assert.equal(await text.inputValue(), String(n))
    assert.equal(images, beforeImages, 'scrubbing should reuse existing photographs')
    await confirm.click()
    await off()
    assert.deepEqual(await order(), [moving, first])
    await button('撤销移动').click()
    assert.deepEqual(await order(), initial)
    await p.keyboard.press('Control+Shift+z')
    assert.deepEqual(await order(), [moving, first])
    await p.keyboard.press('Control+z')
    assert.deepEqual(await order(), initial)
    await button('重做移动').click()
    await opener.click()
    await on()
    await text.fill('3')
    await text.press('Control+z')
    assert.deepEqual(await order(), [moving, first])
    await p.keyboard.press('Escape')
    await off()
    await p.waitForFunction(() => document.activeElement === document.querySelector('.order-ticket'))
    await p.goForward()
    await on()
    await button('整卷排序').click()
    await button('从晚到早').click()
    await p.goBack()
    await off()
    assert.deepEqual(await order(), [moving, first])
    console.log(engine, width, 'move, undo, history, input, request count')
    await opener.click()
    await on()
    await button('整卷排序').click()
    await button('两种视角交替').click()
    await button('打乱顺序').click()
    assert(await confirm.isEnabled())
    if (width < 500) {
      await p.setViewportSize({ width: height, height: width })
      await p.waitForFunction(() => window.innerWidth > innerHeight)
      assert(
        await dialog.evaluate(
          (d) => d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1,
        ),
      )
      await p.setViewportSize({ width, height })
    }
    await button('从晚到早').click()
    await confirm.click()
    await off()
    const [chron, chosen] = await order()
    assert.equal(chosen, chron[0])
    assert.deepEqual(new Set(chron), new Set(ids))
    const dates = await p.locator('.card-mount .mount-date').allTextContents()
    assert(dates.length >= 3)
    assert.deepEqual(dates, [...dates].sort().reverse())
    await button('撤销从晚到早').click()
    assert.deepEqual(await order(), [moving, first])
    await button('移出').click()
    assert.equal((await order())[0].length, n - 1)
    assert(await q('.order-state button[aria-label^="重做"]').isDisabled())
    await button('撤销移出').click()
    assert.deepEqual(await order(), [moving, first])
    await q('.card-mount[aria-current]').press('Shift+ArrowLeft')
    assert.equal((await order())[0][n - 2], first)
    await p.keyboard.press('Control+z')
    assert.deepEqual(await order(), [moving, first])
    await q('.order-clear').click()
    assert(await opener.isDisabled())
    await p.keyboard.press('Control+z')
    assert.deepEqual(await order(), [moving, first])
    await p.keyboard.press('Escape')
    for (let i = 0; i < n; i++) await button('移出').click()
    await q('.undo-last').click()
    assert.equal((await order())[0].length, 1)
    await button('撤销移出').click()
    assert.equal((await order())[0].length, 2)
    await button('清空').click()
    await button('确认清空').click()
    await q('.bill-project').waitFor()
    assert.equal(await q('.undo-last').count(), 0)
    assert.deepEqual(await order(), [[], undefined])
    console.log(engine, width, 'chronology, rotate, keyboard, undo last, confirm clear')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await app.close()
}
