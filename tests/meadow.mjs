// On-demand evening screening, in the same document and with the same print.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'meadow-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
async function check(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 800 && engine !== 'firefox',
    hasTouch: width < 800,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0]
  const get = (sel) => page.locator(sel)
  const errors = [],
    landscape = [],
    modules = []
  page.setDefaultTimeout(18000)
  page.on('pageerror', (e) => errors.push(e.message))
  let scenario = 'normal'
  await page.route('**/*', (route) => {
    const r = route.request(),
      url = r.url()
    if (!url.startsWith(root)) {
      errors.push('remote request')
      return route.abort()
    }
    if (url.includes('/meadow/')) modules.push(url)
    if (r.resourceType() === 'image' && url.includes('/meadow/')) {
      landscape.push(url.slice(url.lastIndexOf('/') + 1))
      if (scenario === 'offline' || (scenario === 'fallback' && url.includes('.avif'))) return route.abort()
    }
    return route.continue()
  })
  if (engine === 'chromium')
    await page.addInitScript(() => {
      const Base = window.AudioContext
      window.scenes = 0
      window.AudioContext = class extends Base {
        constructor(...args) {
          super(...args)
          window.scenes++
        }
      }
    })
  const music = get('.cil-sound')
  const full = get('.lamp-full')
  const fullscreen = (active) =>
    page.waitForFunction((value) => !!document.fullscreenElement === value, active)
  const current = get('.projected-slide[data-visible=true]')
  const waitForPrint = (id) => current.locator('img[data-print-source="' + id + '"]').waitFor()
  const waitForField = () => get('.meadow-view[data-developed]').waitFor()
  const key = get('.meadow-key')
  const room = get('.screening')
  const star = get('.meadow-wish')
  const inside = () => get('.screening[data-dark=false]').waitFor()
  const outside = () => get('.screening[data-meadow]').waitFor()
  const shutter = async () =>
    page.waitForFunction(() => !document.querySelector('.screen-window').getAnimations().length)
  const shoot = async (step) => {
    if (process.env.CHECK_ART)
      await page.screenshot({
        path: join(process.env.CHECK_ART, 'meadow-' + engine + '-' + width + '-' + step + '.jpg'),
        quality: 94,
      })
  }
  const load = async (ids) => {
    await get('.screen-empty').waitFor()
    await page.evaluate(async (ids) => {
      const { tray } = await import('/src/selection.ts')
      for (const id of ids) tray.toggle(id)
    }, ids)
    await waitForPrint(ids[0])
  }
  const back = async () => {
    await page.goBack()
    await inside()
  }
  const checked = async () => {
    const info = await page.evaluate(() => {
      const rect = document.querySelector('.projected-slide[data-visible=true]').getBoundingClientRect()
      const bounds = document.querySelector('.lamp-controls').getBoundingClientRect()
      const img = document.querySelector('.meadow-view img')
      const buttons = [...document.querySelectorAll('.lamp-controls :is(select,button)')]
      return {
        bar: bounds.toJSON(),
        slide: rect.toJSON(),
        vw: innerWidth,
        vh: innerHeight,
        natural: img.naturalWidth,
        cropped: rect.bottom > bounds.top + 0.5 || rect.left < 0 || rect.right > innerWidth || rect.top < 0,
        reachable: buttons.every((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.width &&
            r.height &&
            b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        }),
      }
    })
    assert(
      !info.cropped &&
        info.reachable &&
        info.bar.left >= -1 &&
        info.bar.right <= info.vw + 1 &&
        info.bar.bottom <= info.vh + 1,
      JSON.stringify(info),
    )
    return info
  }
  try {
    await page.goto(root + '#/screening')
    await load(['h1', 'p4', 'k2', 'h2'])
    await get('.lamp-options select').selectOption('15')
    await get('.lamp-switch').click()
    const ring = await get('.lamp-time').elementHandle()
    const print = await current.locator('img').elementHandle()
    assert.deepEqual(modules, [], 'lazy loading on demand')
    await key.click()
    await outside()
    await waitForField()
    await shutter()
    await shoot('field')
    const info = await checked()
    assert(info.natural > 0)
    assert.equal(landscape.length, 1, JSON.stringify(landscape))
    assert.match(landscape[0], width < 600 ? /tall/ : /wide/)
    assert.equal(await ring.evaluate((el) => el.isConnected && el.style.animationDuration), '15s')
    assert.equal(await print.evaluate((el) => el.isConnected), true)
    assert.equal(await key.getAttribute('aria-label'), '回室内')
    assert.equal(await get('.lamp-table').evaluate((e) => e.inert), true)
    await get('.lamp-switch').click()
    assert.equal(await music.count(), 1)
    await get('.lamp-audio .cil-sound').waitFor()
    if (engine === 'chromium') {
      assert.equal(await page.evaluate(() => window.scenes), 0)
      await music.click()
      await get('.lamp-audio .cil-sound[aria-pressed=true]').waitFor()
    }
    const canExpand = await page.evaluate(() => !!document.fullscreenEnabled)
    assert.equal(await full.count(), canExpand ? 1 : 0)
    await star.click({ position: { x: width * 0.08, y: height * 0.205 } })
    await get('.meadow-comets i:not([data-high])').first().waitFor({ state: 'attached' })
    await page.keyboard.press('ArrowRight')
    await waitForPrint('p4')
    await page.keyboard.press('ArrowLeft')
    await waitForPrint('h1')
    await page.keyboard.press('ArrowRight')
    await waitForPrint('p4')
    await page.waitForFunction(() => document.querySelectorAll('.projected-slide').length === 1)
    await shoot('portrait')
    if (canExpand) {
      await full.click()
      await fullscreen(true)
      await get('.lamp-full[aria-label="退出全屏"]').waitFor()
    }
    await current.click()
    await get('dialog.pv[open][data-print-id=p4]').waitFor()
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.meadow-lights b'), '::before').animationPlayState ===
          'paused' &&
        getComputedStyle(document.querySelector('.meadow-sparks i')).animationPlayState === 'paused',
    )
    if (canExpand) {
      assert.equal(await get('.pv-expand').getAttribute('aria-label'), '退出全屏')
      await get('.pv [aria-label="关闭"]').click()
    } else await page.keyboard.press('Escape')
    await get('dialog.pv').waitFor({ state: 'detached' })
    if (canExpand) {
      assert(await page.evaluate(() => !!document.fullscreenElement))
      await page.keyboard.press('f')
      await fullscreen(false)
    }
    await outside()
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.meadow-sparks i')).animationPlayState === 'running',
    )
    await waitForPrint('p4')
    // A horizontal drag on the canvas changes one picture, never the history.
    const rect = await current.boundingBox()
    const cy = rect.y + rect.height / 2
    await page.mouse.move(rect.x + 0.81 * rect.width, cy)
    await page.mouse.down()
    await page.mouse.move(rect.x + 0.24 * rect.width, cy, { steps: 8 })
    await page.mouse.up()
    await waitForPrint('k2')
    assert.equal(await get('dialog.pv').count(), 0)
    await star.focus()
    await page.keyboard.press('Escape')
    await inside()
    await get('.meadow-land').waitFor({ state: 'detached' })
    assert.equal(await music.count(), 1)
    await get('.top .cil-sound').waitFor()
    if (engine === 'chromium') {
      assert.equal(await music.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.evaluate(() => window.scenes), 1)
    }
    assert(await key.evaluate((el) => el === document.activeElement))
    await waitForPrint('k2')
    await get('.screen-head button[aria-pressed=false]').last().click()
    await get('.screening[data-sorting=true]').waitFor()
    await page.goForward()
    await outside()
    await waitForField()
    await waitForPrint('k2')
    assert.equal(await room.getAttribute('data-sorting'), 'false')
    await back()
    await page.keyboard.press('o')
    await outside()
    await page.keyboard.press('l')
    await inside()
    await page.keyboard.press('l')
    await get('.screening[data-dark=true]').waitFor()
    if (engine === 'chromium') {
      await get('.lamp-audio .cil-sound[aria-pressed=true]').click()
      await get('.lamp-audio .cil-sound[aria-pressed=false]').waitFor()
      assert.equal(await page.evaluate(() => window.scenes), 1)
    }
    if (canExpand) {
      await page.keyboard.press('f')
      await fullscreen(true)
      await page.keyboard.press('l')
      await fullscreen(false)
    } else await page.keyboard.press('Escape')
    await inside()
    await get('.meadow-land').waitFor({ state: 'detached' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await key.click()
    await waitForField()
    assert.equal(
      await get('.meadow-lights i')
        .first()
        .evaluate((e) => getComputedStyle(e).animationName),
      'none',
    )
    for (const [w, h, kind] of [
      [768, 1024, 'square'],
      [568, 320, 'wide'],
      [320, 568, 'tall'],
      [390, 844, 'tall'],
    ]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForFunction((expected) => {
        const img = document.querySelector('.meadow-view img')
        return img.complete && img.naturalWidth && img.currentSrc.includes('meadow-' + expected)
      }, kind)
      await checked()
      await shoot('screen-' + w)
    }
    assert.equal(await get('.meadow-comets i[data-high]').count(), 0)
    await key.click()
    await inside()
    await get('.meadow-land').waitFor({ state: 'detached' })
    scenario = 'fallback'
    // A fresh document drops the previous night's decoded pictures.
    await page.reload()
    await load(['k2', 'h2'])
    await key.click()
    await waitForField()
    assert.match(await get('.meadow-view img').evaluate((img) => img.currentSrc), /tall\.webp/)
    await key.click()
    await inside()
    await get('.meadow-land').waitFor({ state: 'detached' })
    scenario = 'offline'
    await page.reload()
    await load(['k2', 'h2'])
    await key.click()
    await outside()
    await page.waitForFunction(() => {
      const img = document.querySelector('.meadow-view img')
      return img.complete && !img.naturalWidth && img.currentSrc.includes('.webp')
    })
    await checked()
    await page.keyboard.press('ArrowRight')
    await waitForPrint('h2')
    await shoot('offline')
    await key.click()
    await inside()
    scenario = 'normal'
    await page.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.clear()
    })
    await load(['h1'])
    await key.click()
    await outside()
    await get('.lamp-switch').click()
    await get('dialog.pv[open]').waitFor()
    await get('.pv-star').click()
    await get('.screen-empty').waitFor()
    await page.waitForFunction(() => !history.state.light && !document.querySelector('dialog.pv'))
    await load(['p4'])
    await inside()
    assert.equal(await get('.meadow-wish').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      engine,
      width,
      '露天电影按需加载、放映、流星、手势、原幅、历史、减弱动态效果、旋转、断网与最后一张移出通过',
      landscape[0],
    )
  } catch (error) {
    console.error({
      engine,
      width,
      landscape,
      errors,
      current: await page.evaluate(() => [
        history.state?.light,
        !!history.state?.meadow,
        document.activeElement?.className,
        document.querySelector('.screening')?.dataset,
      ]),
    })
    await shoot('error')
    throw error
  } finally {
    await page.close()
  }
}
let browser
try {
  await app.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          args: [
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-sync',
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          ],
        }
      : {},
  )
  for (const [w, h] of [
    [390, 844],
    [1440, 900],
  ])
    await check(browser, w, h)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
