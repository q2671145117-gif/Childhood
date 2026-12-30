// Exercise actual browser Back and Forward, not just an Escape key handler.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-menu-' + engine,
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
  const phone = { width: 390, height: 844 }
  const p = await browser.newPage({
    viewport: phone,
    hasTouch: true,
    isMobile: engine !== 'firefox',
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(7500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/*', (route) =>
    route.request().url().startsWith(root) ? route.continue() : route.abort(),
  )
  let prints = 0
  p.on('request', (r) => {
    if (new URL(r.url()).pathname.endsWith('/MenuFilm.tsx')) prints++
  })
  const at = (s) => p.locator(s)
  const toggle = at('.toggle')
  const closed = async () => {
    await at('.top:not(.expanded)').waitFor()
    await p.waitForFunction(() => !document.querySelector('main').inert && !history.state?.chapters)
  }
  const show = async () => {
    await toggle.tap()
    await at('.top.expanded').waitFor()
    assert(await p.evaluate(() => document.querySelector('main').inert))
  }
  const title = at('.finder-input')
  const result = at('.contact-line [data-place="0"]')
  const hash = () => p.evaluate(() => location.hash)
  const hasNav = () => p.evaluate(() => !!window.navigation)
  await p.goto(root + '#/find/pick')
  await title.fill('纸飞机')
  await result.waitFor()
  await result.tap()
  await at('.projection-link').waitFor()
  assert.equal(prints, 0)
  await show()
  await at('.mf-illustration').last().waitFor()
  assert.equal(prints, 1)
  assert.equal(await at('.nav-print img').count(), 0)
  assert.equal(await at('.nav-print .mf-illustration').count(), 6)
  assert.equal(await at('.mf-flight').evaluate((node) => getComputedStyle(node).animationName), 'none')
  await at('.projection-link').tap()
  await at('.screen-stage').waitFor()
  await closed()
  await at('.screening a[href="#/find/pick"]').first().tap()
  await title.waitFor()
  assert.equal(await title.inputValue(), '纸飞机')
  const depth = await p.evaluate(() => history.length)
  await show()
  await at('nav a[href="#/map"]').tap()
  await at('.atlas-sea[data-painted]').waitFor()
  assert.equal(await p.evaluate(() => history.length), depth + 1)
  await closed()
  await show()
  await toggle.tap()
  await closed()
  await show()
  await p.keyboard.press('Escape')
  await closed()
  if (await hasNav()) {
    // Toggle and Escape consume the same transient step.
    assert.equal(await p.evaluate(() => history.length), depth + 2)
    await show()
    await p.goBack()
    await closed()
    assert.equal(await hash(), '#/map')
    await p.goForward()
    await at('.top.expanded').waitFor()
    await at('nav a[href="#/map"]').tap()
    await closed()
    assert.equal(await hash(), '#/map')
  }
  await show()
  await p.setViewportSize({ width: 1024, height: 768 })
  await closed()
  await p.setViewportSize(phone)
  await p.goBack()
  await title.waitFor()
  assert.equal(await title.inputValue(), '纸飞机')
  // Forward to an existing chapter must be preserved.
  await show()
  await p.goForward()
  await at('.atlas-sea[data-painted]').waitFor()
  await closed()
  await show()
  await p.keyboard.press('/')
  await title.waitFor()
  await closed()
  assert.equal(await hash(), '#/find')
  await title.fill('蓝蝴蝶')
  await show()
  await p.keyboard.press('/')
  await closed()
  await p.waitForFunction(() => document.activeElement?.matches('.finder-input'))
  assert.equal(await title.inputValue(), '蓝蝴蝶')
  await result.tap()
  await at('dialog.pv').waitFor()
  await p.goBack()
  await at('dialog.pv').waitFor({ state: 'detached' })
  await show()
  await p.goForward()
  await at('dialog.pv').waitFor()
  await at('.top:not(.expanded)').waitFor()
  await p.goBack()
  await p.goBack()
  await at('.atlas-sea[data-painted]').waitFor()
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await show()
  await p.waitForFunction(() => {
    const train = document.querySelector('.mf-train')
    return train && getComputedStyle(train).animationName !== 'none'
  })
  assert.equal(prints, 1)
  await toggle.tap()
  await closed()
  assert.equal(await at('.mf-illustration').count(), 0)
  // Even a missing optional illustration must leave every route usable.
  await p.route('**/MenuFilm.tsx*', (route) => route.abort())
  await p.reload()
  await at('.atlas-sea[data-painted]').waitFor()
  await show()
  await at('.nav-negative').last().waitFor()
  assert.equal(await at('.nav-negative').count(), 6)
  await at('.chapter-link[href="#/growth"]').tap()
  await at('main h1').first().waitFor()
  await closed()
  assert.equal(await hash(), '#/growth')
  await p.close()
  const wide = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
  })
  wide.on('pageerror', (err) => errors.push(err.message))
  await wide.goto(root + '#/growth')
  const link = wide.locator('.chapter-link[href="#/teacher"]')
  await wide.waitForFunction(() => document.fonts.status === 'loaded' && !!document.querySelector('main h1'))
  await link.click()
  await wide.waitForFunction(
    () => !!document.querySelector('.hall-camera') && !document.documentElement.hasAttribute('data-exposure'),
  )
  // Remain at the click point for more than one complete hover delay.
  await wide.waitForTimeout(560)
  const ways = wide.locator('.quick-links')
  assert.equal(await ways.count(), 0)
  if (await wide.evaluate(() => matchMedia('(hover:hover)').matches)) {
    await wide.mouse.move(182, 404)
    await link.hover()
    await ways.waitFor()
    await wide.keyboard.press('Escape')
    await ways.waitFor({ state: 'detached' })
  }
  await link.focus()
  await wide.keyboard.press('ArrowDown')
  await wide.waitForFunction(() => document.activeElement?.closest('.quick-links'))
  await wide.keyboard.press('Escape')
  await ways.waitFor({ state: 'detached' })
  assert.equal(await link.evaluate((el) => document.activeElement === el), true)
  await wide.close()
  assert.deepEqual(errors, [])
  console.log('Menu, active pick, Escape, resizing, Back and Forward passed:', engine)
} finally {
  await browser?.close()
  await app.close()
}
