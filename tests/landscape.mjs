// Exercise the real touch targets after rotation, including a phone with both browser bars visible.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cacheDir = mkdtempSync(join(tmpdir(), 'childhood-landscape-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  configLoader: 'native',
  logLevel: 'error',
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [process.cwd(), cacheDir] } },
})

async function checkLine(page, width, height, phone = true) {
  await page.setViewportSize({ width, height })
  const issues = await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      [...document.querySelectorAll('.top, .sun-line')].flatMap((el) =>
        el.getAnimations().map((a) => a.finished),
      ),
    )
    // Let the line's ResizeObserver position the new prints before hit testing.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const issues = []
    if (
      document.documentElement.scrollHeight > innerHeight ||
      document.documentElement.scrollWidth > innerWidth
    )
      issues.push('page scrolls')
    const header = document.querySelector('.top').getBoundingClientRect()
    const paper = document.querySelector('.line-print[aria-current] .line-paper')
    const legend = paper.querySelector('.line-legend')
    if (
      paper.getBoundingClientRect().bottom >
      document.querySelector('.fair-controls').getBoundingClientRect().top
    )
      issues.push('print covers controls')
    if (legend.clientHeight + 1 < parseFloat(getComputedStyle(legend).lineHeight))
      issues.push('caption spills off print')
    const controls = document.querySelectorAll(
      '.gallery-head a, .gallery-head select, .line-print[aria-current], .fair-controls :is(select, input, button)',
    )
    for (const el of controls) {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (
        r.top < header.bottom ||
        r.bottom > innerHeight ||
        r.left < 0 ||
        r.right > innerWidth ||
        !el.contains(hit)
      )
        issues.push(el.getAttribute('aria-label') || el.textContent)
    }
    return issues
  })
  assert.deepEqual(issues, [], '晒照片 ' + width + '×' + height)
  const before = await page.locator('.frame-steps input').inputValue()
  if (phone) await page.locator('.frame-steps button:last-child').tap()
  else await page.locator('.send-wind').click()
  await page.waitForFunction(
    (n) =>
      document.querySelector('.frame-steps input').value !== n &&
      Math.abs(document.querySelector('.line-print[aria-current]').offsetLeft - innerWidth / 2) < 1,
    before,
  )
}

async function checkReel(page, root) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(root + '#/teacher/single')
  const next = page.locator('.reel-foot button:last-child')
  await next.waitFor()
  await page.evaluate(() => document.fonts.ready)
  // The third demo print is upright. Keep tapping the original arrow,
  // even after the photograph has grown to its full height.
  const r = await next.boundingBox()
  const turn = () => page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2)
  await turn()
  await turn()
  await page.waitForFunction(() => document.querySelector('.reel .ticks input').value === '3')
  await page.locator('.rail').evaluate((rail) => Promise.all(rail.getAnimations().map((a) => a.finished)))
  await turn()
  await page.waitForFunction(() => document.querySelector('.reel .ticks input').value === '4')
  assert.equal(await page.locator('dialog[open]').count(), 0)
  for (const [width, height] of [
    [320, 568],
    [568, 270],
  ]) {
    await page.setViewportSize({ width, height })
    const visible = await page.evaluate(() => {
      const controls = document.querySelectorAll('.reel-foot button, .reel .ticks input')
      return [...controls].every((el) => {
        const b = el.getBoundingClientRect()
        return (
          b.bottom <= innerHeight &&
          el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        )
      })
    })
    assert(visible, 'Single print controls ' + width + '×' + height)
  }
}

async function checkMatches(page) {
  await page.setViewportSize({ width: 390, height: 844 })
  // A metered connection divides the local samples into two colour groups.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    location.hash = '#/kids/colors'
  })
  await page.locator('.paintbox button').first().waitFor()
  const roll = page.locator('.pigment-roll')
  for (const choice of ['.paintbox button:last-child', '.picker', '.pigment-actions button:last-child']) {
    assert(
      await roll.evaluate((el) => {
        el.scrollLeft = el.scrollWidth
        return el.scrollLeft > 0
      }),
    )
    await page.locator(choice).tap()
    await page.waitForFunction(() => document.querySelector('.pigment-roll').scrollLeft === 0)
  }
  await page.evaluate(() => delete navigator.connection)
}

async function checkPaperGrain(page, reduced) {
  await page.waitForFunction((reduced) => {
    const papers = [...document.querySelectorAll('.line-paper')]
    const tiles = papers.map((el) => getComputedStyle(el, '::before').backgroundImage)
    return (
      tiles.length > 0 &&
      new Set(tiles).size === 1 &&
      tiles[0].includes(reduced ? 'data:image/svg+xml' : 'blob:')
    )
  }, reduced)
  if (reduced) return
  const size = await page.evaluate(async () => {
    const css = getComputedStyle(document.querySelector('.line-paper'), '::before')
    const image = new Image()
    image.src = css.backgroundImage.match(/"([^"]+)"/)[1]
    await image.decode()
    const revoke = URL.revokeObjectURL
    URL.revokeObjectURL = (url) => {
      if (url === image.src) {
        window.grainReleased = true
        URL.revokeObjectURL = revoke
      }
      revoke.call(URL, url)
    }
    return [css.backgroundSize, image.naturalWidth / devicePixelRatio, image.naturalHeight / devicePixelRatio]
  })
  assert.deepEqual(size, ['154px 154px', 154, 154])
}

async function checkMenu(page, width, height, minimum) {
  await page.setViewportSize({ width, height })
  await page.locator('.toggle').tap()
  const nav = page.locator('.top.expanded nav')
  const issues = await nav.evaluate(async (el) => {
    await document.fonts.ready
    const issues = []
    if (!el.querySelector('.mobile-admin')) issues.push('missing admin')
    if (el.querySelectorAll('.quick-links a[href^="#/kids"]').length !== 5) issues.push('missing modes')
    if (el.scrollWidth > el.clientWidth) issues.push('horizontal scroll')
    for (const a of el.querySelectorAll('a')) {
      a.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      const r = a.getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      const box = (a.closest('.chapter') || el).getBoundingClientRect()
      if (!a.contains(hit) || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)
        issues.push(a.hash)
    }
    return issues
  })
  assert.deepEqual(issues, [], '菜单 ' + width + '×' + height + ' minimum ' + minimum)
  const overview = nav.locator('a[href="#/kids/index"]')
  assert((await overview.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= minimum)
  await overview.scrollIntoViewIfNeeded()
  const r = await overview.boundingBox()
  // A locator click could retry at a different point. Tap the same spot as the reader.
  await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2)
  await page.waitForURL('**/#/kids/index')
  await page.locator('.gallery.children.is-grid').waitFor()
  await page.goBack()
  await page.locator('.hall').waitFor()
}

// A sign can pass a centre click while its last character opens the
// neighbouring building. Check the actual text on every visible line.
async function checkLabels(page, selector) {
  const labels = page.locator(selector)
  await labels.first().waitFor()
  const issues = await labels.evaluateAll(async (elements) => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const issues = []
    const header = document.querySelector('.top').getBoundingClientRect()
    const range = document.createRange()
    for (const el of elements) {
      const owner = el.closest('a, button, label') || el
      const box = el.getBoundingClientRect()
      const hit = (r) => owner.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      const name = owner.getAttribute('aria-label') || owner.innerText
      if (box.top < header.bottom - 1 || box.bottom > innerHeight + 1 || !hit(box)) issues.push(name)
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      while (text.nextNode()) {
        const node = text.currentNode
        if (node.parentElement.closest('option, [aria-hidden="true"], .nonvisual')) continue
        for (let i = 0; i < node.length; i++) {
          if (!node.data[i].trim()) continue
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const r = range.getBoundingClientRect()
          if (r.width && (r.left < box.left - 1 || r.right > box.right + 1 || !hit(r)))
            issues.push(name + ' · ' + node.data[i])
        }
      }
    }
    return issues
  })
  const { width, height } = page.viewportSize()
  assert.deepEqual(issues, [], page.url().split('#')[1] + ' ' + width + '×' + height)
}

async function checkDesk(page, root, phone) {
  await page.goto(root + '#/')
  await page.locator('.hero[data-phase="ready"]').waitFor()
  await page.locator('.indexes').waitFor()
  const views = phone
    ? [
        [360, 740],
        [390, 844],
        [412, 915],
        [320, 568],
      ]
    : [[1440, 900]]
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height })
    const bottom = () =>
      page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    await bottom()
    await page.locator('.cut-film').waitFor()
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.desk-object')].every((el) => getComputedStyle(el).opacity === '1'),
    )
    await bottom()
    await checkLabels(page, '.table-future > span, .return-plane')
    if (width === 320)
      await page
        .locator('.folding-map')
        .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
    await checkLabels(page, '.worktable a:not(.table-future) > span, .folding-map')

    // Probe the exposed film, back print and book edge outside their links'
    // rectangular layout boxes, where a centre click misses a dead zone.
    const misses = await page.evaluate(() => {
      const issues = []
      for (const [room, x, y] of [
        ['teacher', 0.25, -0.15],
        ['kids', -0.1, 0.36],
        ['growth', -0.025, 0.78],
      ]) {
        const link = document.querySelector('.table-' + room)
        const r = link.querySelector('.desk-object').getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)
        if (!link.contains(hit)) issues.push(room)
      }
      return issues
    })
    assert.deepEqual(misses, [], '桌面实物 ' + width + '×' + height)
  }
}

async function checkPhoneLabels(page, root) {
  const views = [
    [320, 568],
    [375, 667],
    [390, 844],
    [540, 320],
    [568, 270],
    [568, 320],
    [667, 290],
  ]
  await page.goto(root + '#/')
  await page.locator('.hero[data-phase="ready"] .frame-info small').waitFor()
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height })
    await checkLabels(page, '.hero .take-up, .hero .frame-info small')
  }
  await page.goto(root + '#/map')
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(
      () => !!document.querySelector('.atlas[data-tall]') === matchMedia('(max-aspect-ratio:5/6)').matches,
    )
    await page.locator('.atlas-sea[data-painted]').waitFor()
    assert.equal(await page.locator('.atlas-house span').count(), 6)
    await checkLabels(page, '.atlas-house span')
    await checkLabels(page, '.atlas-go, .atlas-turn button, .atlas-keys button')
    if (width === 320 || height === 270) {
      await page.keyboard.press('Home')
      await page.locator('.atlas-go[href="#/teacher"]').waitFor()
      await checkLabels(page, '.atlas-house span, .atlas-go, .atlas-turn button, .atlas-keys button')
    }
  }
  await page.goto(root + '#/dates/train')
  await page.locator('.train-print[data-flight="shown"]').waitFor()
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height })
    await checkLabels(page, '.time-head a, .train-ticket, .train-jump, .train-deck button')
  }
  await page.goto(root + '#/find/pick')
  for (let i = 0; i < 2; i++) await page.locator('.contact-line button').nth(i).tap()
  await page.locator('.sheet-date select').selectOption({ index: 1 })
  await page.locator('.sheet-date[data-filtered]').waitFor()
  for (const [width, height] of views) {
    await page.setViewportSize({ width, height })
    await checkLabels(
      page,
      '.finder-scope button, .sheet-date, .sheet-switches button, .pick-strip :is(button, a)',
    )
  }
}

async function checkScreening(page, root) {
  await page.goto(root + '#/find/pick')
  for (let i = 0; i < 5; ++i) await page.locator('.contact-line button').nth(i).tap()
  await page.locator('.pick-strip a').tap()
  await page.locator('.slide-face img').first().waitFor()
  const action = (name) => page.getByRole('button', { name, exact: true })
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 270],
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    for (const sorting of [false, true]) {
      if (sorting) await action('整理').tap()
      await page
        .locator('.slide-tray[data-sort="' + sorting + '"] img')
        .first()
        .waitFor()
      const issues = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const issues = []
        for (const el of document.querySelectorAll(
          '.screen-head :is(button, a), .lamp-options :is(button, label), .lamp-caption, .order-tools button',
        )) {
          const r = el.getBoundingClientRect()
          if (
            r.left < -1 ||
            r.top < -1 ||
            r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 ||
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
            issues.push(el.textContent.slice(0, 10))
        }
        for (const card of document.querySelectorAll('.slide-face')) {
          const ink = card.querySelector('.mount-date')
          const photo = card.querySelector('img')
          if (!photo) continue
          const number = card.querySelector('i')
          if (
            ink.offsetHeight &&
            (ink.scrollWidth > ink.clientWidth + 1 ||
              ink.offsetTop < photo.offsetTop + photo.offsetHeight - 1)
          )
            issues.push('date overlaps print')
          if (number.offsetTop + number.offsetHeight > photo.offsetTop + 1)
            issues.push('number overlaps print')
        }
        return issues
      })
      assert.deepEqual(issues, [], '放映室 ' + width + '×' + height + (sorting ? ' 整理' : ''))
    }
    const { x, y, width: w, height: h } = await action('清空').boundingBox()
    const tapAgain = () => page.touchscreen.tap(x + w / 2, y + h / 2)
    await tapAgain()
    await action('确认清空').waitFor()
    await tapAgain()
    assert.equal(await page.locator('.projection-link span').innerText(), '5')
    if (await action('取消').isVisible()) await action('取消').tap()
    await action('完成').tap()
  }
}

let browser
try {
  await app.listen()
  const root = app.resolvedUrls.local[0]
  for (const minimum of [0, 18]) {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: minimum ? ['--blink-settings=minimumFontSize=' + minimum] : [],
    })
    for (const phone of minimum ? [true] : [true, false]) {
      const page = await browser.newPage({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        locale: 'zh-CN',
        serviceWorkers: 'block',
        isMobile: phone,
        hasTouch: phone,
        reducedMotion: minimum ? 'reduce' : 'no-preference',
      })
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route('**/*', (route) => {
        if (route.request().url().startsWith(root)) return route.continue()
        errors.push('External request')
        return route.abort()
      })
      await page.goto(root + '#/kids')
      await page.locator('.line-print[aria-current]').waitFor()
      await checkPaperGrain(page, minimum !== 0)
      if (phone) {
        for (const [w, h] of [
          [390, 844],
          [568, 270],
          [375, 667],
          [667, 290],
          [375, 812],
          [812, 305],
          [844, 390],
        ]) {
          await checkLine(page, w, h)
        }
        await page.goto(root + '#/teacher')
        await page.locator('.hall').waitFor()
        for (const [w, h] of [
          [568, 320],
          [540, 320],
          [320, 568],
          [390, 844],
          [844, 390],
        ]) {
          await checkMenu(page, w, h, minimum)
        }
        if (minimum) {
          await checkScreening(page, root)
          await checkPhoneLabels(page, root)
        }
      } else {
        await checkLine(page, 1440, 900, false)
        await page.locator('.chapter-link[href="#/kids"]').press('ArrowDown')
        await page.locator('.quick-links a[href="#/kids/index"]').click()
        await page.locator('.gallery.children.is-grid').waitFor()
      }
      if (!minimum) await page.waitForFunction(() => window.grainReleased)
      if (phone) {
        await checkReel(page, root)
        await checkMatches(page)
      }
      await checkDesk(page, root, phone)
      assert.deepEqual(errors, [])
      await page.close()
      console.log(
        phone ? 'Phone rotation and quick links' : 'Desktop quick links',
        'minimum',
        minimum,
        'passed',
      )
    }
    await browser.close()
  }
} finally {
  await browser?.close()
  await app.close()
  rmSync(cacheDir, { recursive: true, force: true })
}
