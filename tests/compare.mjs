// Compare the two public rolls and the in-memory selection, using only
// bundled, fictitious photographs. Run with PLANE_BROWSER=firefox or webkit.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-compare-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await app.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  const root = app.resolvedUrls.local[0]
  for (const phone of [false, true]) {
    const p = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      locale: 'zh-CN',
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    const errors = [],
      requests = []
    p.setDefaultTimeout(15000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (route) => {
      const url = route.request().url()
      if (/^blob:|^data:/.test(url)) return route.continue()
      if (!url.startsWith(root)) {
        errors.push('External request')
        return route.abort()
      }
      if (url.includes('/photos/')) requests.push(url)
      return route.continue()
    })
    const get = (s) => p.locator(s)
    const btn = (s) => p.getByRole('button', { name: s, exact: true })
    const tap = async (control) => (phone ? control.tap() : control.click())
    const frames = get('.compare-slide img')
    const stable = async () => get('.compare-stage[aria-busy=false]').waitFor()
    const names = () => frames.evaluateAll((els) => els.map((e) => e.alt))
    const closed = async () => {
      await get('dialog.compare').waitFor({ state: 'detached' })
      assert(
        await p.evaluate(
          () => !history.state?.compare && getComputedStyle(document.body).overflow !== 'hidden',
        ),
      )
    }
    const fit = async () => {
      const bad = await p.evaluate(() => {
        const modal = document.querySelector('dialog.compare')
        const buttons = Array.from(modal.querySelectorAll('button,.compare-glass'))
        return buttons
          .filter((el) => {
            const r = el.getBoundingClientRect()
            if (!r.width) return false
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            return (
              !el.contains(hit) ||
              r.left < -0.5 ||
              r.top < -0.5 ||
              r.bottom > innerHeight + 0.5 ||
              r.right > innerWidth + 0.5
            )
          })
          .map((el) => [el.className, el.getAttribute('aria-label')])
      })
      assert.deepEqual(bad, [], JSON.stringify({ viewport: p.viewportSize(), bad }))
    }
    const rail = get('.compare-glass input')
    const percent = async () => Number(await rail.inputValue())
    const ready = get('dialog.compare[open]')
    await p.goto(root + '#/dates/2025-06-13/duet')
    await get('.compare-key').waitFor()
    assert.equal(
      await p.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('compare/Compare.tsx')),
      ),
      false,
    )
    const start = await p.evaluate(() => history.length)
    await tap(get('.compare-key'))
    await stable()
    const pair = await names()
    assert.equal(pair.length, 2)
    assert.notEqual(pair[0], pair[1])
    if (phone) {
      await get('.compare-mount canvas[data-ready]').last().waitFor()
      assert.equal(await percent(), 50)
    } else {
      await p.waitForFunction(() => Number(document.querySelector('.compare-glass input').value) > 55)
    }
    const count = requests.length
    const r = await rail.boundingBox()
    const x = r.x + r.width * 0.33,
      y = r.y + r.height * 0.46
    if (phone) await p.touchscreen.tap(x, y)
    else await p.mouse.click(x, y)
    assert(Math.abs((await percent()) - 33) < 3, 'native range at 33%')
    const before = await percent()
    await rail.press('Shift+ArrowRight')
    assert(Math.abs((await percent()) - (before + 10)) < 0.15)
    await rail.press('End')
    assert.equal(await percent(), 100)
    await rail.press('Home')
    assert.equal(await percent(), 0)
    await tap(get('.compare-label').first())
    assert.equal(await percent(), 100)
    await tap(get('.compare-label').first())
    assert.equal(await percent(), 50)
    await tap(btn('叠影'))
    await get('.compare-stage[data-mix]').waitFor()
    assert.equal(
      Number(
        await get('.compare-slide')
          .first()
          .evaluate((el) => getComputedStyle(el).opacity),
      ),
      0.5,
    )
    await tap(btn('铺满取景框'))
    assert.equal(await frames.first().evaluate((el) => getComputedStyle(el).objectFit), 'cover')
    await tap(btn('交换左右照片'))
    assert.deepEqual(await names(), [pair[1], pair[0]])
    await tap(btn('自动往返'))
    await p.waitForFunction(
      () => Math.abs(document.querySelector('.compare-glass input').valueAsNumber - 50) > 4,
    )
    await tap(btn('暂停'))
    await fit()
    assert.equal(requests.length, count, 'mixing or swapping refetched photographs')
    await tap(btn('B 片下一张'))
    await stable()
    const moved = await names()
    assert.notEqual(moved[0], pair[1])
    assert.equal(moved[1], pair[0])
    await rail.press('Shift+ArrowLeft')
    assert.equal(await percent(), 40)
    assert.equal(await p.evaluate(() => history.length), start + 1)
    const stored = await p.evaluate(() => JSON.stringify(history.state))
    assert(!pair.some((label) => stored.includes(label)))
    if (phone) {
      for (const [width, height] of [
        [568, 320],
        [320, 568],
        [844, 390],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height })
        await p.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
        await fit()
      }
    }
    await p.goBack()
    await closed()
    if (phone) await tap(get('header .toggle'))
    await p.goForward()
    await ready.waitFor()
    await stable()
    assert.equal(await get('.top.expanded').count(), 0)
    assert.deepEqual(await names(), moved)
    assert.equal(await get('.compare-stage[data-mix][data-crop]').count(), 1)
    assert.equal(await percent(), 40)
    assert.equal(await rail.evaluate((el) => document.activeElement === el), true)
    assert.equal(
      await get('.compare-slide')
        .first()
        .evaluate((el) => Number(getComputedStyle(el).opacity)),
      0.4,
    )
    assert.equal(await get('.compare-sweep').getAttribute('aria-pressed'), 'false')
    await fit()
    await p.keyboard.press('Escape')
    await closed()
    // A deliberate new comparison starts at the light table's own pair.
    await tap(get('.compare-key'))
    await stable()
    assert.deepEqual(await names(), pair)
    assert.equal(await get('.compare-stage[data-mix], .compare-stage[data-crop]').count(), 0)
    await tap(btn('返回，退出叠片'))
    await closed()

    // The fan can change while the comparison is closed. Follow surviving
    // prints by identity, preserving the other side if one is withdrawn.
    await p.goto(root + '?fan#/find/pick')
    for (let i = 0; i < 4; i++) await tap(get('.contact [data-place="' + i + '"]'))
    await tap(get('.compare-key'))
    await stable()
    await tap(btn('A 片下一张'))
    await tap(btn('B 片下一张'))
    await stable()
    const chosen = await names()
    await p.goBack()
    await closed()
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.move(tray.read()[1], 0)
    })
    await p.goForward()
    await stable()
    assert.deepEqual(await names(), chosen)
    await p.goBack()
    await closed()
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.toggle(tray.read()[1])
    })
    await p.goForward()
    await stable()
    const survivors = await names()
    assert.equal(survivors[1], chosen[1])
    assert(!chosen.includes(survivors[0]))
    const entry = await p.evaluate(() => JSON.stringify(history.state))
    assert(!chosen.some((label) => entry.includes(label)))
    assert(!/"[hpk]\d+"/.test(entry))
    await p.goBack()
    await closed()
    await p.goto(root + '?tray#/screening')
    await get('.screen-empty').waitFor()
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      for (const id of ['h1', 'h2', 'p3', 'k8']) tray.toggle(id)
    })
    await get('.projected-slide[data-visible=true]').waitFor()
    await tap(get('.lamp-switch'))
    await tap(get('.compare-key'))
    await stable()
    assert.equal(await get('.screening').getAttribute('data-playing'), 'false')
    const originals = await names()
    await tap(btn('近看细节'))
    await get('.compare-stage[data-zoom]').waitFor()
    await tap(btn('恢复完整画面'))
    await fit()
    await tap(btn('A 片下一张'))
    await stable()
    const newPair = await names()
    assert.equal(new Set(newPair).size, 2)
    assert.equal(newPair[1], originals[1])
    await fit()
    const tint = get('.compare-spill[data-lit]')
    assert.equal(await tint.count(), 2)
    if (phone) assert.equal(await get('.compare-mount:visible').count(), 2)
    assert.notEqual(newPair[0], originals[0])
    await p.evaluate(async () => (await import('/src/selection.ts')).tray.toggle('p3'))
    await p.waitForFunction(
      (n) => ![...document.querySelectorAll('.compare-slide img')].some((el) => el.alt === n),
      newPair[0],
    )
    await stable()
    // A missing exposure clears its own colour cast only. Requests to
    // retry it must leave the other image, and its loading state, alone.
    let offline = true
    await p.route('**/photos/p4*.webp', (r) => (offline ? r.abort() : r.continue()))
    await p.evaluate(async () => (await import('/src/selection.ts')).tray.toggle('p4'))
    await tap(btn('A 片上一张'))
    const retry = btn('重试 A 片')
    await retry.waitFor()
    assert.equal(await tint.count(), 1)
    assert(await btn('自动往返').isDisabled())
    assert.equal((await names())[1], originals[1])
    offline = false
    await tap(retry)
    await stable()
    assert.equal(await tint.count(), 2)
    assert.equal((await names())[1], originals[1])
    await tap(btn('返回，退出叠片'))
    await closed()
    assert.equal(await get('.projected-slide[data-visible=true] img').getAttribute('alt'), originals[0])
    assert.deepEqual(errors, [])
    console.log(
      engine,
      phone ? 'phone' : 'desktop',
      'comparison, rolls, controls, history & temporary slide tray passed',
    )
    await p.close()
  }
} finally {
  await browser?.close()
  await app.close()
}
