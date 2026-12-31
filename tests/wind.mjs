// The built site, demo prints and a deliberately stalled lower half.
// No requests leave the loopback site.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const site = await preview({ mode: 'test', base: '/Childhood/', preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  const base = site.resolvedUrls.local[0]
  for (const phone of [true, false]) {
    const size = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const viewport = {
      viewport: size,
      isMobile: phone && engine !== 'firefox',
      hasTouch: phone,
      locale: 'zh-CN',
    }
    const errors = []
    let gate = Promise.withResolvers()
    let restoring = false,
      pending = false,
      rejectAlbum = false,
      albumRequests = 0
    const open = async (reducedMotion) => {
      const tab = await browser.newPage({ ...viewport, reducedMotion })
      tab.setDefaultTimeout(12000)
      tab.on('pageerror', (e) => errors.push(e.message))
      await tab.route('**/*', async (route) => {
        const url = route.request().url()
        if (!url.startsWith(base) && !/^(blob|data):/.test(url)) {
          errors.push('unexpected remote request')
          return route.abort()
        }
        // WebKit can reuse the first JS module on reload. Hold its fresh
        // stylesheet too so the restored viewport really has to wait.
        if (restoring && /\/HomeAlbum-.*\.css$/.test(url)) await gate.promise
        if (/\/HomeAlbum-.*\.js$/.test(url)) {
          pending = true
          albumRequests++
          if (rejectAlbum) return route.fulfill({ status: 503, contentType: 'text/plain', body: 'Offline' })
          await gate.promise
        }
        return route.continue()
      })
      await tab.addInitScript(() => {
        localStorage.setItem('childhood.sound.muted', '1')
        const network = Object.assign(new EventTarget(), {
          saveData: false,
          effectiveType: '4g',
          downlink: 9,
          rtt: 20,
        })
        Object.defineProperty(navigator, 'connection', { value: network })
      })
      return tab
    }
    const page = await open('no-preference')
    const el = (s) => page.locator(s)
    const wind = (state = 'running', count = phone ? 10 : 18) =>
      page.waitForFunction(
        ([state, count]) => {
          const prints = document.querySelector('.air-prints')
          return (
            prints?.hasAttribute('data-ready') &&
            prints.childElementCount === count &&
            [...prints.children].every(
              (e) => e.getAnimations().length === 1 && e.getAnimations()[0].playState === state,
            )
          )
        },
        [state, count],
      )
    const still = () =>
      page.waitForFunction(() => document.querySelector('.air-prints')?.childElementCount === 0)
    const saveData = (enabled) =>
      page.evaluate((value) => {
        navigator.connection.saveData = value
        navigator.connection.dispatchEvent(new Event('change'))
      }, enabled)
    const hide = (value) =>
      page.evaluate((hidden) => {
        if (hidden) Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
        else delete document.hidden
        document.dispatchEvent(new Event('visibilitychange'))
      }, value)
    const go = (hash) =>
      page.evaluate((h) => {
        location.hash = '#/' + h
      }, hash)
    const ready = () => page.locator('.hero[data-exposed]').waitFor()
    const paper = (folded) =>
      page.waitForFunction((away) => {
        const hero = document.querySelector('.hero')
        const shade = document.querySelector('.story .sunlight')
        return (
          hero &&
          shade &&
          (getComputedStyle(hero).boxShadow !== 'none') === away &&
          (getComputedStyle(shade).visibility === 'visible') === away
        )
      }, folded)
    const clear = () =>
      page.waitForFunction(() => {
        const ink = document.querySelector('.mast')?.getBoundingClientRect()
        const marks = document.querySelectorAll('.air-prints > i')
        return (
          ink &&
          marks.length &&
          [...marks].every((m) => {
            const b = m.getBoundingClientRect()
            return (
              getComputedStyle(m).pointerEvents === 'none' &&
              (b.right < ink.left || b.left > ink.right || b.bottom < ink.top || b.top > ink.bottom)
            )
          })
        )
      })
    try {
      await page.goto(base + '#/', { waitUntil: 'domcontentloaded' })
      await ready()
      await wind()
      await clear()
      await paper(false)
      if (phone) {
        await page.setViewportSize({ width: 320, height: 568 })
        await wind()
        await clear()
        // The small origami arrow has its own row. The photo should not
        // steal touches just above or below the three circular controls.
        assert(await page.locator('.hero button.scroll').evaluate((b) => b.offsetHeight >= 44))
        assert(
          await page.locator('.wind-frame:first-child').evaluate((b) => {
            const r = b.getBoundingClientRect()
            return [r.x + 2, r.x + r.width - 2].every((x) =>
              [r.y, r.bottom - 1].every((y) => b.contains(document.elementFromPoint(x, y))),
            )
          }),
        )
        await page.setViewportSize(size)
        await wind()
      }
      assert(pending)
      await el('.album-notice').filter({ hasText: '正在载入' }).waitFor()
      assert.equal(await el('.ribbon').count(), 0)
      assert.equal(await el('.light-air').getAttribute('aria-hidden'), 'true')
      const css = await el('.air-prints i:not(.air-seed)').evaluateAll((els) =>
        els.every((e) => getComputedStyle(e).backgroundImage.includes('radial-gradient')),
      )
      assert(css)
      await page.evaluate(() => {
        window.take = document.querySelector('.air-prints i')
        window.drift = window.take.getAnimations()[0]
      })
      await hide(true)
      await wind('paused')
      await hide(false)
      await wind()
      if (phone) {
        await el('button[aria-label=打开菜单]').click()
        await wind('paused')
        await el('button[aria-label=关闭菜单]').click()
        await wind()
      } else {
        await page.mouse.move(241, 344)
        await el('.air-lens[data-lit]').waitFor({ state: 'attached' })
      }
      assert(
        await page.evaluate(() => window.take.getAnimations()[0] === window.drift),
        'paused, not recreated',
      )
      await el('.frames').evaluate((frames) => {
        frames.addEventListener('animationstart', (event) => {
          if (event.animationName !== 'reveal-print') return
          window.firstExposure = getComputedStyle(frames.querySelector('.after')).visibility
        })
      })
      await page.getByRole('button', { name: '下一张封面' }).click()
      await el('.hero[data-cover="1"]').waitFor()
      await clear()
      await page.waitForFunction(() => window.firstExposure)
      assert.equal(await page.evaluate(() => window.firstExposure), 'visible')
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.frames .after')).visibility === 'hidden',
      )
      await el('.frames .live img').waitFor()
      await el('.frame-info').click()
      await el('.pv').waitFor()
      await wind('paused')
      await page.goBack()
      await el('.pv').waitFor({ state: 'detached' })
      await wind()
      if (phone) {
        await page.setViewportSize({ width: 844, height: 390 })
        await page.waitForFunction(() => !window.take.isConnected)
        await wind()
        await clear()
        await page.setViewportSize(size)
        await wind()
      }
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await still()
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await wind()
      await saveData(true)
      await still()
      await saveData(false)
      await wind()
      await el('.hero button.scroll').click()
      await page.waitForFunction(() => scrollY > innerHeight * 0.88)
      await wind('paused')
      await paper(true)
      const y = await page.evaluate(() => scrollY)
      assert(y > 0)
    } finally {
      gate.resolve()
    }
    await el('.ribbon').waitFor()
    await el('.ribbon').evaluate((e) => e.scrollIntoView({ behavior: 'instant', block: 'start' }))
    await el('.ribbon[data-phase=ready]').waitFor()
    await page.waitForFunction(() => scrollY > innerHeight && history.state?.y === scrollY)
    const y = await page.evaluate(() => scrollY)
    // Even a restored page must not stay behind the opening if one
    // module stalls. The saved place is available before the real prints.
    gate = Promise.withResolvers()
    restoring = true
    await page.reload({ waitUntil: 'domcontentloaded' })
    try {
      await page.waitForFunction((y) => !!document.querySelector('.hero') && Math.abs(scrollY - y) < 3, y)
      const cover = page.getByRole('button', { name: '先看封面' })
      await cover.waitFor()
      assert(
        await cover.evaluate((e) => {
          const { top, bottom } = e.getBoundingClientRect()
          return top >= 0 && bottom <= innerHeight
        }),
      )
      if (phone) {
        await cover.tap()
        await page.waitForFunction(() => scrollY === 0)
      }
    } finally {
      gate.resolve()
      restoring = false
    }
    await el('.ribbon').waitFor()
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 3, phone ? 0 : y)
    if (!phone) await el('.return-plane').click()
    await page.waitForFunction(() => scrollY === 0)
    await wind()
    await paper(false)
    await go('kids')
    await el('.send-wind').click()
    await page.waitForFunction(
      () => document.querySelector('.kite-seeds')?.getAnimations({ subtree: true }).length === 8,
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(
      () => document.querySelector('.kite-seeds').getAnimations({ subtree: true }).length === 0,
    )
    await go('dates')
    await el('.orbit').waitFor()
    await page.keyboard.press('ArrowLeft')
    await page.waitForFunction(() => document.querySelector('.dial-jump select')?.value === '2026-07-16')
    assert.equal(await el('.shooting-star').count(), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    for (const [key, back] of [
      ['ArrowRight', false],
      ['ArrowLeft', true],
    ]) {
      await page.keyboard.press(key)
      await page.waitForFunction((back) => {
        const trail = document.querySelector('.shooting-star')
        return trail?.parentElement.hasAttribute('data-back') === back && trail.getAnimations().length === 1
      }, back)
      assert.equal(await el('.shooting-star').count(), 1)
    }
    await hide(true)
    await page.waitForFunction(
      () => document.querySelector('.dial-stars > i').getAnimations()[0]?.playState === 'paused',
    )
    await hide(false)
    await el('.shooting-star').waitFor({ state: 'detached' })
    await go('teacher')
    await el('.picture-lamp > i').waitFor()
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.picture-lamp > i'), '::after').animationName ===
        'lamp-motes',
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.picture-lamp > i'), '::after').animationName === 'none',
    )
    await go('future')
    await el('.tide-lights i').first().waitFor({ state: 'attached' })
    const crests = (state) =>
      page.waitForFunction((s) => {
        const crest = document.querySelector('.tide-lights i')
        const [animation] = crest?.getAnimations() || []
        return crest && (s === 'static' ? !animation : animation?.playState === s)
      }, state)
    await crests('static')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await crests('running')
    await hide(true)
    await crests('paused')
    await hide(false)
    await crests('running')
    await go('growth')
    await el('.reading-butterfly').first().waitFor()
    const pollen = () =>
      el('.reading-butterfly')
        .first()
        .evaluate((e) => getComputedStyle(e, '::before').animationName)
    assert.equal(await pollen(), 'pollen')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await pollen(), 'none')

    await page.close()

    // Start with a new module cache so the browser has to ask for the file.
    // The cover and its first scroll must still work when a lower
    // chapter fails. A retry should keep the same document and cover.
    const offline = await open('reduce')
    rejectAlbum = true
    const before = albumRequests
    await offline.goto(base + '?offline#/', { waitUntil: 'domcontentloaded' })
    await offline.locator('.hero[data-exposed]').waitFor()
    const retry = offline.getByRole('button', { name: '重试载入相册' })
    await retry.waitFor()
    // A failed modulepreload may be followed by the actual import request.
    const failedRequests = albumRequests - before
    assert(failedRequests >= 1 && failedRequests <= 2)
    await offline.locator('.album-notice').filter({ hasText: '暂时没能载入' }).waitFor()
    await offline.getByRole('button', { name: '下一张封面' }).click()
    await offline.locator('.hero[data-cover="1"]').waitFor()
    await offline.locator('.hero button.scroll').click()
    await offline.waitForFunction(() => scrollY > innerHeight * 0.88)
    await offline.locator('.story-note').waitFor()
    await retry.evaluate((b) => {
      b.scrollIntoView({ behavior: 'instant', block: 'center' })
      window.previousCover = document.querySelector('.hero')
      window.positionBeforeRetry = scrollY
    })
    if (phone) {
      await retry.click()
      await offline.getByRole('button', { name: '刷新页面' }).waitFor()
    }
    const beforeRetry = albumRequests
    rejectAlbum = false
    if (phone) await offline.evaluate(() => dispatchEvent(new Event('online')))
    else await retry.click()
    await offline.locator('.ribbon').waitFor()
    assert.equal(albumRequests, beforeRetry + 1)
    assert(
      await offline.evaluate(() => window.previousCover === document.querySelector('.hero[data-cover="1"]')),
    )
    assert(
      await offline.evaluate(
        () => window.positionBeforeRetry > innerHeight && Math.abs(scrollY - window.positionBeforeRetry) < 3,
      ),
    )
    assert.equal(await retry.count(), 0)
    await offline.close()
    assert.deepEqual(errors, [])
    console.log('Cover, album recovery, wind, orbit, lamp, pollen and sunset passed', engine, size.width)
  }
} finally {
  await browser?.close()
  await site.close()
}
