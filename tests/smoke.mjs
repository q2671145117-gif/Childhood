import { chromium } from 'playwright'
import { preview } from 'vite'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = '/Childhood/'
const server = await preview({
  mode: 'test',
  base,
  preview: { host: '127.0.0.1', port: 4193, strictPort: true },
})
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const errors = []

const isSharp = (el) => {
  const style = getComputedStyle(el)
  return style.opacity === '1' && style.filter === 'none'
}

async function checkOpening(page, start, mobile) {
  async function hold(file) {
    const { promise, resolve } = Promise.withResolvers()
    await page.route(
      '**/photos/' + file,
      async (route) => {
        await promise
        await route.continue()
      },
      { times: 1 },
    )
    return resolve
  }
  const first = await hold(mobile ? 'sky.webp' : 'h1.webp')
  const next = await hold(mobile ? 'forest.webp' : 'h2.webp')
  const hero = page.locator('.hero')
  const current = hero.locator('.live')
  // A slow exposure announces the pending number in a separate live region.
  // Only the filmstrip counter describes the photograph currently on screen.
  const number = hero.locator('.take-up > span:first-child')
  try {
    await page.goto(start, { waitUntil: 'domcontentloaded' })
    await hero.waitFor()
    assert.equal(await hero.getAttribute('data-phase'), 'waiting')
    assert.equal(await hero.locator('.mast').count(), 0, 'title waits for the photograph')
    first()
    await page.waitForFunction(() => {
      const item = document.querySelector('.frames .live')
      const frame = getComputedStyle(item)
      const alpha = Number(frame.opacity) * Number(getComputedStyle(item.parentElement).opacity)
      return (
        item.querySelector('img').naturalWidth > 0 &&
        alpha > 0.02 &&
        alpha < 0.95 &&
        frame.filter.includes('blur(')
      )
    })
    await hero.locator('.mast').waitFor()
    await page.waitForFunction(
      () => !!document.querySelector('.hero').style.getPropertyValue('--title-light'),
    )
    assert.equal(
      await page.locator('.duets img[src], .ribbon-shot img[src]').count(),
      0,
      'below-fold galleries should not compete with the cover',
    )
    await page.waitForFunction(isSharp, await current.elementHandle())
    await page.getByRole('button', { name: '下一张封面' }).click()
    assert.equal(await hero.getAttribute('aria-busy'), 'true')
    await hero.getByRole('status').filter({ hasText: '02 正在显影' }).waitFor()
    assert.equal(await number.innerText(), '01', 'keep the current caption until the next frame is ready')
    assert(await current.evaluate(isSharp))
    next()
    await number.filter({ hasText: '02' }).waitFor()
    await page.getByRole('button', { name: '上一张封面' }).click()
    await number.filter({ hasText: '01' }).waitFor()
  } finally {
    first()
    next()
  }
}

async function checkPaperPlane(page) {
  const visible = () =>
    page
      .locator('.memory img[data-print-source]')
      .evaluateAll((images) => images.map((image) => image.dataset.printSource))
  const original = await visible()
  assert.equal(original.length, 4)
  const fly = page.locator('button.send-plane')
  // Hold the first developing photograph. A decode error must leave the
  // previous prints in place and allow the same request to be retried.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = function () {
      if (!this.closest('.memory [data-waiting]')) return decode.call(this)
      HTMLImageElement.prototype.decode = decode
      return new Promise((_, reject) => {
        window.spoilPrint = () => reject(new Error('damaged test print'))
      })
    }
  })
  await fly.click()
  await page.waitForFunction(() => typeof window.spoilPrint === 'function')
  assert.deepEqual(await visible(), original)
  assert.equal(await page.locator('.memory [data-waiting] img').count(), 4)
  await page.evaluate(() => window.spoilPrint())
  await fly.getByText('再试一次').waitFor()
  assert.deepEqual(await visible(), original)
  await fly.click()
  await page.waitForFunction(() => history.state?.paper === 4)
  await page.locator('.memory [data-leaving]').first().waitFor({ state: 'detached' })
  const changed = await visible()
  assert.equal(new Set([...original, ...changed]).size, 8)
  await page.locator('.memory').first().click()
  const viewer = page.locator('dialog.pv')
  await viewer.waitFor()
  assert.equal(await viewer.getAttribute('data-print-id'), changed[0])
  await page.goBack()
  await viewer.waitFor({ state: 'detached' })
  assert.deepEqual(await visible(), changed)

  // An unreadable group must not trap the whole album behind it.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    let failures = 2
    HTMLImageElement.prototype.decode = function () {
      if (!this.closest('.m0 [data-waiting]')) return decode.call(this)
      if (!--failures) HTMLImageElement.prototype.decode = decode
      return Promise.reject(new Error('permanent test failure'))
    }
  })
  await fly.click()
  await fly.getByText('再试一次').waitFor()
  await fly.click()
  await fly.getByText('跳过这组').waitFor()
  assert.deepEqual(await visible(), changed)
  // Freeze the incoming sheet before it lands and tap what is still in view.
  const style = await page.addStyleTag({
    content: '.m1 [data-incoming] {animation-play-state: paused !important}',
  })
  await fly.click()
  await page.waitForFunction(() => history.state?.paper === 12)
  await page.locator('.memory.m1').evaluate((button) => button.click())
  await viewer.waitFor()
  assert.equal(await viewer.getAttribute('data-print-id'), changed[1])
  await style.evaluate((node) => node.remove())
  await page.goBack()
  await viewer.waitFor({ state: 'detached' })
}

async function checkRibbonEntrance(page) {
  const ribbon = page.locator('.ribbon')
  assert.equal(await ribbon.getAttribute('data-phase'), 'waiting')
  // Simulate a late image on a cold visit without delaying the whole site.
  let release
  const pending = new Promise((resolve) => (release = resolve))
  const slow = page.locator('.ribbon-shot img').first()
  // Approach the section without exposing the heading or the strip.
  await ribbon.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - innerHeight * 1.18))
  await page.waitForFunction((img) => !!img.src, await slow.elementHandle())
  const original = await slow.evaluate((img) => img.src)
  await page.route('**/slow-frame.webp', async (route) => {
    await pending
    await route.continue({ url: original })
  })
  await slow.evaluate((img) => {
    img.removeAttribute('srcset')
    img.src = './slow-frame.webp'
  })
  await ribbon.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  try {
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.ribbon-head a > *')].some((el) =>
        getComputedStyle(el).filter.includes('blur('),
      ),
    )
    await page.waitForTimeout(250)
    assert.equal(await ribbon.getAttribute('data-phase'), 'waiting', 'wait for the first visible photos')
    // Start sampling in the page before releasing the delayed request.
    // A round trip to the test runner after the transition starts can miss
    // the first half of the fade when the browser is busy compositing.
    await ribbon.evaluate((el) => {
      const viewport = el.querySelector('.ribbon-window')
      const rows = [...el.querySelectorAll('.ribbon-strip')]
      el.exposures = new Promise((resolve) => {
        const samples = []
        const deadline = performance.now() + 5000
        function sample() {
          const phase = el.dataset.phase
          if (phase !== 'waiting') {
            const style = getComputedStyle(viewport)
            samples.push({
              phase,
              blur: Number(style.filter.match(/blur\(([\d.]+)/)?.[1] ?? 0),
              opacity: Number(style.opacity),
              left: rows.map((row) => row.querySelector('.ribbon-shot').getBoundingClientRect().left),
            })
          }
          if (phase === 'ready' || performance.now() > deadline) resolve(samples)
          else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    })
  } finally {
    release()
  }
  const frames = await ribbon.evaluate((el) => el.exposures)
  const focusing = frames.filter((frame) => frame.phase === 'focusing')
  assert(focusing.length >= 2 && focusing.some((f) => f.blur > 1 && f.opacity < 0.95), 'blurred fade-in')
  for (const frame of focusing) {
    assert(
      frame.left.every((x, i) => Math.abs(x - focusing[0].left[i]) < 1),
      'both rows should stay still until the images come into focus',
    )
  }
  const clear = frames.at(-1)
  assert.equal(clear.phase, 'ready')
  assert(clear.blur < 0.1 && clear.opacity > 0.99, 'clear images before playback')
  assert(await page.locator('.ribbon-head a span').evaluate(isSharp), 'title settles before playback')
}

// Measure adjacent image edges, including the seam where a repeated row wraps.
async function checkRibbonLayout(page) {
  const rows = await page.locator('.ribbon-strip').evaluateAll(async (strips) => {
    const pictures = strips.map((strip) => [...strip.querySelectorAll('.ribbon-shot img')])
    const visible = pictures.map((row) =>
      row.filter((img) => {
        const { left, right } = img.getBoundingClientRect()
        return right > 0 && left < innerWidth
      }),
    )
    await Promise.all(visible.flat().map((image) => image.decode()))
    return visible.map((row) =>
      row
        .map((img) => {
          const { left, right, top, bottom, width, height } = img.getBoundingClientRect()
          return { left, right, top, bottom, width, height, ratio: img.naturalWidth / img.naturalHeight }
        })
        .sort((a, b) => a.left - b.left),
    )
  })
  const gap = (size) => assert(size >= 3 && size <= 10, 'narrow gutter between photos: ' + size)
  for (const row of rows) {
    assert(row.length >= 2, 'multiple adjacent images in each row')
    for (const [i, image] of row.entries()) {
      assert(Math.abs(image.width - image.height * image.ratio) < 2, 'uncropped image proportions')
      assert(Math.abs(image.top - row[0].top) < 1 && Math.abs(image.bottom - row[0].bottom) < 1)
      if (i) gap(image.left - row[i - 1].right)
    }
  }
  gap(rows[1][0].top - rows[0][0].bottom)
}

// Compare the same photograph across frames, even when a loop swaps in a copy.
async function sampleRibbon(page, scrollDistance = 0) {
  await page.mouse.move(0, 0)
  const strips = page.locator('.ribbon-strip')
  assert.equal(await strips.count(), 2)
  return strips.evaluateAll(async (rows, distance) => {
    function positions(row) {
      return [...row.querySelectorAll('.ribbon-shot')].map((shot, index) => {
        const { left, width } = shot.getBoundingClientRect()
        return { index, src: shot.querySelector('img').src, x: left + width / 2 - innerWidth / 2 }
      })
    }
    const nearest = (a, b) => Math.abs(a.x) - Math.abs(b.x)
    await new Promise(requestAnimationFrame)
    const before = rows.map((row) => positions(row).sort(nearest)[0])
    if (distance) scrollBy(0, distance)
    // Let the easing ramp advance even under software rasterisation on CI.
    const start = performance.now()
    for (let n = 0; n < 8 || performance.now() - start < 380; n++) {
      await new Promise(requestAnimationFrame)
    }
    return rows.map((row, i) => {
      const { src, x } = before[i]
      const after = positions(row)
        .filter((p) => p.src === src)
        .sort(nearest)[0]
      return { index: after.index, dx: after.x - x }
    })
  }, scrollDistance)
}

try {
  for (const width of [1440, 390]) {
    const mobile = width < 500
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'no-preference',
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(res.url())
    })
    const get = (sel) => page.locator(sel).first()
    const click = (sel) => get(sel).click()
    const button = (name) => page.getByRole('button', { name, exact: true }).click()
    const mode = (name) => page.locator('.scene-links').getByRole('link', { name, exact: true }).click()
    const jump = async (route) => {
      if (mobile) await click('.toggle')
      await click('nav a[href="#/' + route + '"]')
    }
    const check = async (sel) => {
      await get(sel)
        .waitFor()
        .catch(async (e) => {
          console.log(errors, await page.locator('body').innerText())
          throw e
        })
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow ' + page.url(),
      )
    }
    const start = 'http://127.0.0.1:4193' + base
    await checkOpening(page, start, mobile)
    await check('.story')
    await get('.skip-exhibition').focus()
    await page.keyboard.press('Enter')
    assert(
      await get('main').evaluate((el) => el === document.activeElement),
      'skip the navigation with a keyboard',
    )
    const lastLink = get('.indexes a:last-child')
    await lastLink.evaluate((link) => {
      link.focus({ preventScroll: true })
      link.blur()
    })
    assert(await lastLink.locator('span').evaluate(isSharp), 'keyboard navigation skips the entrance')
    const intro = get('.story-note em')
    assert.equal(await intro.evaluate(isSharp), false)
    const storyPose = async (top) => {
      await get('.story').evaluate(
        (el, y) => scrollBy(0, el.getBoundingClientRect().top - innerHeight * y),
        top,
      )
      await page.waitForFunction(
        () =>
          parseFloat(document.querySelector('.flight mask path').getAttribute('stroke-dashoffset')) < 0.02,
      )
      await (await get('.memory').elementHandle()).waitForElementState('stable')
      return page.locator('.memory').evaluateAll((shots) => shots.map((s) => getComputedStyle(s).transform))
    }
    const settled = await storyPose(0.1)
    assert.equal(settled.length, 4)
    assert(
      await get('.hero').evaluate(
        (el) => el.hasAttribute('data-print') && el.getBoundingClientRect().width < innerWidth * 0.28,
      ),
      'the original exposure becomes the central print',
    )
    assert(await get('.cover-tools').evaluate((el) => el.inert), 'receded controls do not catch clicks')
    await page.waitForFunction(isSharp, await intro.elementHandle())
    assert.deepEqual(await storyPose(-0.05), settled, 'story should settle before filling the viewport')
    await checkPaperPlane(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForFunction(() => !document.querySelector('.cover-tools').inert)
    assert(await get('.hero').evaluate((el) => el.getBoundingClientRect().width >= innerWidth - 1))
    await checkRibbonEntrance(page)
    await check('[aria-label="暂停长卷"]')
    const [upper, lower] = await sampleRibbon(page)
    assert(upper.dx < -1 && lower.dx > 1, 'opposite directions without wheel input')
    await button('暂停长卷')
    await check('[aria-label="播放长卷"]')
    assert(
      (await sampleRibbon(page, 64)).every(({ dx }) => Math.abs(dx) < 1),
      'vertical scrolling should not advance a paused ribbon',
    )
    await checkRibbonLayout(page)
    await button('播放长卷')
    await check('[aria-label="暂停长卷"]')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(start)
    await check('.hero')
    assert(await intro.evaluate(isSharp), 'no text blur when reduced motion is enabled')
    await page.evaluate(() => scrollTo(0, 0))
    assert(
      await get('.frames .live img').evaluate(async (img) => {
        await img.decode()
        return img.naturalWidth > 800
      }),
    )
    await button('下一张封面')
    await check('.hero[aria-busy="false"] .switch')
    assert.equal(await get('.take-up > span:first-child').innerText(), '02')
    await click('.frame-info')
    await check('.pv')
    await page.keyboard.press('ArrowRight')
    assert.equal(await get('.pv-heading strong').innerText(), '雨天的小红帽')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await button('下一对照片')
    assert.equal(await get('.duet-legend strong').innerText(), '捞一朵云')
    await click('.duet-print button')
    await check('dialog.pv')
    assert.equal(await get('.pv-heading strong').innerText(), '天上有只小狗')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await button('换主图，换个视角')
    assert.equal(await get('.duet-lead a').getAttribute('href'), '#/kids')
    assert.equal(await get('.duet-child a').getAttribute('href'), '#/teacher')
    await click('.duet-large')
    await check('.pv')
    assert.equal(await get('.pv-heading strong').innerText(), '天上有只小狗')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await click('.duet-steps a')
    await check('.ar-contact')
    assert.equal(new URL(page.url()).hash, '#/dates/2026-07-16')
    await page.goBack()
    await check('.duets')
    assert.equal(await get('.duet-lead a').getAttribute('href'), '#/kids')
    await button('换主图，换个视角')
    assert.equal(await get('.duet-legend strong').innerText(), '捞一朵云')
    await button('下一对照片')
    assert.equal(await get('.duet-legend strong').innerText(), '雨天的小红帽')
    assert.equal(await get('.duet-print .present img').getAttribute('alt'), '踩到彩虹了')
    const nextPair = page.getByRole('button', { name: '下一对照片' })
    await nextPair.focus()
    await page.keyboard.press('ArrowRight')
    assert(await nextPair.isDisabled())
    assert(await nextPair.evaluate((button) => button === document.activeElement))
    await page.keyboard.press('ArrowLeft')
    assert.equal(await get('.duet-print .present img').getAttribute('alt'), '踩到彩虹了')
    // A normal visit follows the visible print into the corresponding
    // exhibition. Back still returns to this pair, on both layouts.
    for (const room of ['teacher', 'kids']) {
      const link = get('.duet-link[href="#/' + room + '"]')
      const source = await link.evaluate(
        (el) => el.closest('figure').querySelector('[data-print-source]').dataset.printSource,
      )
      assert(source)
      await link.click()
      const chosen = get('main [aria-current=true] img[data-print-source]')
      await chosen.waitFor()
      assert.equal(await chosen.getAttribute('data-print-source'), source)
      assert.equal(new URL(page.url()).hash, '#/' + room)
      await page.goBack()
      await check('.duets')
      assert.equal(await get('.duet-print .present img').getAttribute('alt'), '踩到彩虹了')
    }
    await get('.ribbon').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await check('[aria-label="播放长卷"]')
    assert.equal(await get('.ribbon').getAttribute('data-phase'), 'ready')
    const paused = await sampleRibbon(page)
    assert(
      paused.every(({ dx }) => Math.abs(dx) < 1),
      'reduced motion starts paused',
    )
    const photo = page.locator('.ribbon-strip').last().locator('.ribbon-shot').nth(paused[1].index)
    await photo.click()
    await check('.pv')
    assert.equal(await get('.pv-heading strong').innerText(), await photo.locator('img').getAttribute('alt'))
    await button('关闭')
    await get('.pv').waitFor({ state: 'detached' })
    await click('.ribbon a[href="#/dates"]')
    await check('.time-room')
    await page.goBack()
    await check('.ribbon')
    await get('.indexes').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await check('.rangefinder')
    assert.equal(await page.locator('.worktable a').count(), 5)
    assert(
      await get('.rangefinder').evaluate((el) => {
        const b = el.getBoundingClientRect()
        const lens = el.querySelector('.engraved-ring').getBoundingClientRect()
        return Math.abs(lens.x + lens.width / 2 - (b.x + b.width / 2)) < b.width * 0.08
      }),
      'the camera lens stays centred with reduced motion',
    )
    await click('.return-plane')
    await page.waitForFunction(() => scrollY === 0)
    await jump('teacher')
    await check('.hall .hung-print[aria-current]')
    await button('下一张作品')
    assert.equal(await get('.hall-credit h2').innerText(), '风的形状')
    await button('自动漫游')
    await button('停在这里')
    await button('熄灯')
    await check('.salon.dimmed')
    await click('.hung-print[aria-current]')
    await check('.pv')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await check('.salon:not(.dimmed)')
    await mode('单幅')
    await check('.reel')
    assert.equal(await get('.reel-foot h2').innerText(), '风的形状')
    await button('上一张作品')
    await button('熄灯')
    await check('.mine.dimmed')
    await button('下一张作品')
    await click('.exposure:not([aria-hidden=true])')
    await check('.pv')
    await button('放大')
    await button('恢复原幅')
    await button('关闭')
    await get('.pv').waitFor({ state: 'detached' })
    await check('.mine.dimmed')
    await page.keyboard.press('Escape')
    await check('.mine:not(.dimmed)')
    await mode('组照')
    await check('.spreads')
    await button('下一组')
    assert.match(await get('.spread-number').innerText(), /02/)
    await click('.spread-shot')
    await check('dialog.pv')
    await page.keyboard.press('ArrowRight')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.match(await get('.spread-number').innerText(), /02/)
    await button('自动播放')
    await button('暂停播放')
    await mode('单幅')
    assert.equal(await get('.reel-foot h2').innerText(), '雨天的小红帽')
    await mode('组照')
    assert.match(await get('.spread-number').innerText(), /02/)
    await jump('kids')
    await check('.sun-line .line-print[aria-current]')
    const lengthBefore = await page.evaluate(() => history.length)
    await page.keyboard.press('ArrowRight')
    assert.equal(await get('.frame-steps strong').innerText(), '02')
    await click('.line-print[aria-current]')
    await check('dialog.pv')
    assert.equal(await get('.pv-heading strong').innerText(), '会飞的玻璃球')
    await button('关闭')
    await get('.pv').waitFor({ state: 'detached' })
    await mode('拾色')
    await check('.drop')
    const original = await get('.drop small').innerText()
    await page.locator('.paintbox button').nth(1).click()
    assert.notEqual(await get('.drop small').innerText(), original)
    await click('.picker')
    assert.match(await get('.drop small').innerText(), /^#[0-9A-F]{6}$/)
    await click('.pigment-roll button')
    await mode('晒照片')
    assert.notEqual(await get('.frame-steps strong').innerText(), '02')
    assert.equal(
      await page.evaluate(() => history.length),
      lengthBefore + 1,
      'only the viewer pushed an entry',
    )
    await mode('画布')
    await check('.wall')
    await button('放大画布')
    assert.equal(await get('[title="恢复原始比例"]').innerText(), '120%')
    await click('.wall-map')
    await button('回到画布起点')
    assert.equal(await get('[title="恢复原始比例"]').innerText(), '100%')
    const jumpToDay = get('.wall-jump select')
    await jumpToDay.selectOption({ index: 2 })
    const marked = get('.pin.marked .instant')
    await marked.click()
    await check('dialog.pv')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert(await marked.isVisible(), 'retain the marked print after returning from the viewer')
    await get('.gallery-head select').selectOption('阿禾')
    await click('.instant')
    await check('dialog.pv')
    await page.keyboard.press('Escape')
    await get('.pv').waitFor({ state: 'detached' })
    await mode('总览')
    await check('.contact button')
    assert.equal(await page.locator('.contact button').count(), 3)
    await get('[aria-label="搜索照片"]').fill('握手')
    assert.equal(await page.locator('.contact button').count(), 1)
    await button('紧凑排列')
    await check('.contact.dense button')
    assert(await get('.index-viewport').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await click('.contact button')
    await check('dialog.pv')
    assert.equal(await get('.pv-heading strong').innerText(), '它要跟我握手')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.equal(await get('[aria-label="搜索照片"]').inputValue(), '握手')
    await jump('dates')
    await check('.time-room')
    await check('.dial-print[aria-current]')
    assert.equal(await get('.dial-day time').getAttribute('datetime'), '2026-09-08')
    await button('上一个拍摄日')
    assert.equal(await get('.dial-day time').getAttribute('datetime'), '2026-07-16')
    await get('.dial-jump select').selectOption('2025-09-22')
    await click('.dial-print[aria-current]')
    await check('.ar-contact')
    assert.equal(new URL(page.url()).hash, '#/dates/2025-09-22')
    await click('.ar-back')
    await check('.time-room')
    assert.equal(await get('.dial-day time').getAttribute('datetime'), '2025-09-22')
    await mode('年鉴')
    await get('.annual-year select').selectOption('2024')
    await button('04 月')
    assert.equal(await page.locator('.date-stamp').count(), 1)
    await click('.date-stamp')
    await check('.ar-contact')
    await click('.ar-jump a')
    await page.waitForURL('**/#/dates/2024-08-19')
    await click('.ar-back')
    await check('.annual')
    assert.equal(await page.locator('.date-stamp').count(), 1)
    await mode('日历')
    await check('.ar-stream')
    assert.equal(await get('.ar-month select').inputValue(), '2024-04')
    await button('查看全部日期')
    if (mobile) {
      const preview = get('.ar-preview .ar-frame')
      await preview.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await (await preview.elementHandle()).waitForElementState('stable')
      const box = await preview.boundingBox()
      const finger = await page.context().newCDPSession(page)
      for (let i = 0; i <= 6; i++) {
        await finger.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: box.x + box.width * 0.7 - 15 * i, y: box.y + box.height / 2 }],
        })
      }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await finger.detach()
      await check('.ar-preview .ar-skim[data-photo="k8"]')
      assert.equal(new URL(page.url()).hash, '#/dates/calendar', 'swiping a date must not open it')
    }
    await button('2025')
    assert.equal(await page.locator('.ar-month-strip button').count(), 3)
    await button('2025 年 09 月')
    assert.equal(await get('.ar-month select').inputValue(), '2025-09')
    await get('.ar-month select').selectOption('2025-06')
    await click('.ar-stream a')
    await check('.ar-contact')
    await click('.ar-contact button')
    await check('.pv')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await page.goBack()
    await check('.ar-stream')
    assert.equal(await get('.ar-month select').inputValue(), '2025-06')
    await jump('growth')
    await get('.ar-search input').fill('桃子')
    await click('.ar-book')
    await check('.album-room')
    await check('.flat-leaf .keepsake')
    await button('下一页')
    assert.equal(await get('.book-controls input').inputValue(), '2')
    await click('.flat-leaf .keepsake')
    await check('.pv')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.equal(await get('.book-controls input').inputValue(), '2')
    await mode('长卷')
    await check('.ar-journal')
    await page.waitForFunction(
      () => document.querySelector('[data-leaf="1"]').getBoundingClientRect().top < innerHeight * 0.55,
    )
    await mode('翻阅')
    await check('.binding')
    assert.equal(await get('.book-controls input').inputValue(), '2')
    await click('.reel-launch')
    await check('dialog.growth-reel')
    await check('.reel-photo')
    await get('.growth-reel').getByRole('button', { name: '下一页', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.reel-timeline input').value === '1')
    await click('.reel-photo')
    await check('dialog.pv')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.equal(await get('.reel-timeline input').inputValue(), '1')
    await button('退出放映')
    await get('.growth-reel').waitFor({ state: 'detached' })
    await mode('长卷')
    await click('.ar-pages article button')
    await check('.pv')
    await button('关闭')
    await jump('future')
    const centered = async () =>
      page.waitForFunction(
        () => {
          const envelope = document.querySelector('.envelope')
          if (!envelope) return false
          const box = envelope.getBoundingClientRect()
          const expectedX = innerWidth * (innerWidth / innerHeight < 0.94 ? 0.5 : 0.32)
          return (
            box.left > 0 &&
            box.right < innerWidth &&
            box.top > 0 &&
            box.bottom < innerHeight &&
            Math.abs(box.left + box.width / 2 - expectedX) < innerWidth * 0.04
          )
        },
        null,
        { timeout: 4000 },
      )
    await centered()
    if (mobile) {
      await page.setViewportSize({ width: 844, height: 390 })
      await click('.toggle')
      const bottom = (el) => el.getBoundingClientRect().bottom <= innerHeight
      assert(await get('.mobile-admin').evaluate(bottom), 'landscape menu fits above the fold')
      await page.keyboard.press('Escape')
      await check('.top:not(.expanded)')
      await centered()
      assert(await get('.unseal').evaluate(bottom), 'landscape envelope can be opened without scrolling')
      await page.setViewportSize({ width, height: 844 })
    }
    await click('.envelope')
    await check('.letter')
    assert.match(await get('.letter').innerText(), /纸飞机/)
    await check('.future.open')
    await page.emulateMedia({ media: 'print' })
    assert(await get('.letter-ink p').isVisible())
    assert(!(await get('.evening').isVisible()))
    assert(!(await get('header').isVisible()))
    await page.emulateMedia({ media: 'screen' })
    await button('收起信纸')
    await check('.future.sealed')
    await centered()
    await click('#root > footer a:last-child')
    await check('.admin')
    await button('批量上传')
    await get('input[type=file]').setInputFiles(['public/photos/p1.webp', 'public/photos/p2.webp'])
    await page.getByText('为缺日期的 2 张指定日期').locator('input').fill('2026-10-02')
    await get('#adm-child').fill('小雨')
    await button('保存到照片库 · 2')
    await button('编辑 p1')
    await page.getByLabel('照片标题').fill('新标题')
    await button('保存修改')
    await check('[aria-label="编辑 新标题"]')
    await page.reload()
    await check('[aria-label="编辑 新标题"]')
    await click('[aria-label="选中 新标题"]')
    await click('[aria-label="选中 p2"]')
    await button('批量移动')
    await get('dialog select').selectOption('kids')
    await button('保存修改')
    await get('[aria-label="筛选分类"]').selectOption('kids')
    await click('[aria-label="选中 新标题"]')
    await button('移入回收站')
    await button('移入回收站 · 1')
    await click('.adm-tabs button:nth-child(2)')
    await button('恢复 新标题')
    await button('恢复照片 · 1')
    await button('封面与文案')
    await button('前移 停在指尖的夏天')
    await page.locator('dialog textarea').last().fill('一封测试信')
    await button('保存修改')
    await click('.adm-top a')
    await check('.hero')
    assert.equal(await get('.live img').getAttribute('alt'), '停在指尖的夏天')
    await jump('growth')
    await get('.ar-search input').fill('小雨')
    await click('.ar-book')
    await check('.binding')
    await mode('长卷')
    await check('.ar-journal')
    assert.equal(await page.locator('.ar-pages article').count(), 2)
    await click('.ar-back')
    await check('.ar-shelf')
    assert.equal(await get('.ar-search input').inputValue(), '小雨')
    await jump('future')
    await click('.envelope')
    assert.match(await get('.letter').innerText(), /一封测试信/)
    // Verify the single-photo entry, then cancel it. Purge an upload and a
    // packaged demo together, keeping a separate upload available to restore.
    await page.goto(new URL('#/admin', page.url()).href)
    for (const title of ['新标题', 'p2', '窗外']) await click('[aria-label="选中 ' + title + '"]')
    await button('移入回收站')
    await button('移入回收站 · 3')
    await check('.adm-tabs button:nth-child(2) span:text-is("3")')
    await click('.adm-tabs button:nth-child(2)')
    await button('恢复 新标题')
    await button('永久删除')
    await check('dialog .adm-danger input')
    assert(await get('dialog button.adm-purge[type=button]').isDisabled())
    await click('dialog .adm-danger input')
    await button('取消')
    await click('[aria-label="选中 新标题"]')
    await click('[aria-label="选中 窗外"]')
    await button('永久删除')
    await check('dialog .adm-danger input')
    assert(await get('dialog button.adm-purge[type=button]').isDisabled())
    await click('dialog .adm-danger input')
    await button('永久删除 2 张')
    await check('.adm-tabs button:nth-child(2) span:text-is("1")')
    await page.reload()
    await check('[aria-label="编辑 风的形状"]')
    assert.equal(await page.locator('[aria-label="编辑 窗外"],[aria-label="编辑 新标题"]').count(), 0)
    await click('.adm-tabs button:nth-child(2)')
    await check('[aria-label="恢复 p2"]')
    assert.equal(await page.locator('.adm-grid .adm-item').count(), 1)
    await button('恢复 p2')
    await button('恢复照片 · 1')
    await check('.adm-tabs button:nth-child(2) span:text-is("0")')
    await page.close()
    console.log('Passed gallery, viewer, archives, administration and persistence at width', width)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
