// Run with PLANE_BROWSER=chromium, firefox or webkit. This server cannot read cloud configuration.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
assert(['chromium', 'firefox', 'webkit'].includes(engine))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: 'node_modules/.vite-trial-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
let browser
async function exercise(width, height, reduced) {
  const mobile = width < 880
  const page = await browser.newPage({
    viewport: { width, height },
    locale: 'zh-CN',
    hasTouch: mobile,
    isMobile: mobile && engine !== 'firefox',
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(12500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = app.resolvedUrls.local[0]
  const forest = Promise.withResolvers()
  let attempts = 0
  await page.route('**/*', async (route) => {
    const req = route.request()
    if (!req.url().startsWith(url) || req.method() !== 'GET') {
      errors.push(req.method() + ' outside local demo')
      return route.abort()
    }
    if (req.url().endsWith('/photos/forest.webp') && ++attempts === 1) {
      await forest.promise
      return route.abort()
    }
    return route.continue()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const trial = page.locator('dialog.cover-trial')
  const ready = async (title) => {
    await trial.locator('.trial-stage[aria-busy="false"]').waitFor()
    assert.equal(await trial.locator('.trial-bar strong').textContent(), title)
    assert.equal(await trial.locator('[data-show] img').count(), 2)
    assert.equal(await trial.getByRole('alert').count(), 0)
    const problem = await trial.evaluate((el) => {
      const { width, height } = el.getBoundingClientRect()
      if (el.scrollWidth > width + 1 || el.scrollHeight > height + 1) return 'overflow'
      const fit = el.querySelector('.trial-fit').getBoundingClientRect()
      for (const screen of el.querySelectorAll('.trial-pair[data-show] [data-screen]')) {
        if (getComputedStyle(screen).opacity === '0') continue
        const box = screen.getBoundingClientRect(),
          title = screen.querySelector('.mast').getBoundingClientRect()
        if (
          box.left < fit.left - 1 ||
          box.right > fit.right + 1 ||
          box.top < fit.top - 1 ||
          box.bottom > fit.bottom + 1
        )
          return 'outside frame'
        if (
          title.width < 1 ||
          title.left < box.left ||
          title.right > box.right ||
          title.top < box.top ||
          title.bottom > box.bottom
        )
          return 'masthead'
        if (!screen.querySelector('img').naturalWidth) return 'print not ready'
      }
      return null
    })
    assert.equal(problem, null, width + ' ' + title + ' ' + problem)
  }
  try {
    await page.goto(url + '#/admin')
    await button('封面与文案').click()
    const fields = page.locator('.adm-fields textarea')
    const first = page.locator('.adm-covers .adm-negative').first()
    const title = '风的形状',
      second = '停在指尖的夏天',
      third = '雨天的小红帽',
      last = '慢一点，太阳'
    const note = '未保存的介绍 · ' + width
    await fields.first().fill(note)
    await button('封面试映').click()
    await ready(title)
    await button('下一张封面').click()
    await trial.locator('.trial-busy').waitFor()
    assert(await button('设为首张').isDisabled())
    forest.resolve()
    await button('重试').waitFor()
    assert(await button('设为首张').isDisabled())
    await button('重试').click()
    await ready(second)
    await page.keyboard.press('ArrowRight')
    await ready(third)
    // Reverse before the outgoing pair has left the stage.
    await page.keyboard.press('ArrowLeft')
    await ready(second)
    await button('手机').click()
    await ready(second)
    await button('电脑').click()
    await ready(second)
    await button('双屏').click()
    const box = await trial.locator('.trial-fit').boundingBox()
    await page.mouse.move(box.x + box.width * 0.76, box.y + box.height * 0.58)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.58, { steps: 6 })
    await page.mouse.up()
    await ready(third)
    await page.keyboard.press('End')
    await ready(last)
    // One history step for an entire rehearsal.
    await page.goBack()
    await trial.waitFor({ state: 'detached' })
    assert.equal(await fields.first().inputValue(), note)
    await page.goForward()
    await ready(last)
    await page.keyboard.press('Home')
    await ready(title)
    await page.keyboard.press('Escape')
    await trial.waitFor({ state: 'detached' })
    await button('试映第3张，' + third).click()
    await ready(third)
    await button('设为首张').click()
    await trial.waitFor({ state: 'detached' })
    assert.equal(await first.getAttribute('aria-label'), '试映第1张，' + third)
    assert.equal(await fields.first().inputValue(), note)
    await button('撤销').click()
    assert.equal(await first.getAttribute('aria-label'), '试映第1张，' + title)
    await button('取消').click()
    await button('封面与文案').click()
    assert.notEqual(await fields.first().inputValue(), note)
    assert.equal(await first.getAttribute('aria-label'), '试映第1张，' + title)
    assert.deepEqual(errors, [])
    console.log(
      'Dual cover preview, retry, reversal, history, draft and undo passed',
      engine,
      width,
      height,
      reduced ? 'reduced' : 'motion',
    )
  } finally {
    forest.resolve()
    await page.close()
  }
}
try {
  await app.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          args: ['--disable-background-networking', '--disable-component-update', '--disable-sync'],
        }
      : {},
  )
  for (const [width, height, reduced] of [
    [390, 844, false],
    [1440, 900, false],
    [568, 320, true],
    [320, 568, true],
  ])
    await exercise(width, height, reduced)
} finally {
  await browser?.close()
  await app.close()
}
