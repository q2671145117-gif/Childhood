// node tests/find.mjs [chromium|firefox|webkit] — bundled demo photographs only.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const type = { chromium, firefox, webkit }[engine]
assert(type, 'Choose chromium, firefox or webkit')
// Each proof has its own URL so an extra visit to the server is observable.
const fixture = `
const examples = seed.slice()
seed.length = 0
for(let i=0;i<1000;i++){
  const p = examples[i % examples.length]
  seed.push({...p, id:'find-'+i, title:'霞光 '+i+(i%2?'':' 晴天'), child:'', published:true,
    category:i%2?'kids':'teacher', date:i%4<2?'2026-03-02':'2026-03-01',
    subjects:i<2?[{id:'sun',name:'小荷',published:true},{id:'moon',name:'小杏',published:true}]:[],
    caption:['纸飞机','蜗牛','风车','木马'][i]||'', thumb:p.thumb+'?find='+i})
}
defaults.covers = seed.slice(0,5).map(p=>p.id)
`
const cacheDir = await mkdtemp(join(tmpdir(), 'find-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'finder-photos',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + '\n' + fixture
      },
    },
  ],
})

async function check(browser, width, height) {
  const base = app.resolvedUrls.local[0]
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile && engine !== 'firefox',
    reducedMotion: width === 390 ? 'no-preference' : 'reduce',
  })
  page.setDefaultTimeout(12000)
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(base)) {
      errors.push('Unexpected remote request')
      return route.abort()
    }
    if (url.includes('?find=')) requests.push(url)
    return route.continue()
  })
  const get = (s) => page.locator(s)
  const click = (s) => (mobile ? get(s).tap() : get(s).click())
  const count = () => get('.index-count b').innerText()
  const focus = (n) => page.waitForFunction((i) => document.activeElement?.dataset.place === String(i), n)
  const top = () => get('.index-viewport').evaluate((el) => el.scrollTop)
  const input = get('.finder-input')
  const date = get('.sheet-date select')
  const kids = '.finder-scope button:last-child'
  try {
    await page.goto(base + '#/find', { waitUntil: 'domcontentloaded' })
    await input.waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await count(), '1000')
    assert.equal(await get('.finder-locate').count(), 0)
    await input.fill('小杏 2026年3月')
    assert.equal(await count(), '2')
    assert.deepEqual(await get('.contact-match small mark').allTextContents(), ['小杏', '小杏'])
    assert.match(await get('.contact-match small').last().innerText(), /出镜.*小杏/)
    await input.fill('')
    await click(kids)
    await input.fill('霞光')
    assert.equal(await count(), '500')
    await get('.index-viewport').evaluate((el) => (el.scrollTop = 1350))
    await page.waitForFunction(() => !document.querySelector('.contact [data-place="0"]'))
    const before = await top()
    // Draw a distant, unmounted result. Keep the existing scroll until
    // the reader explicitly asks to locate that photo via the lens.
    await page.evaluate(() => {
      window.realRandom = Math.random
      Math.random = () => 0.84
      window.motion = []
      document.addEventListener('animationstart', (e) => window.motion.push(e.animationName))
    })
    await click('.finder-shuffle')
    await page.evaluate(() => (Math.random = window.realRandom))
    await get('.pv[open]').waitFor()
    const title = await get('.pv-heading strong').innerText()
    const thumb = await get('.pv [data-slot="0"] .pv-spill').evaluate((el) => el.src)
    await get('.pv [data-slot="0"] .pv-loaded').first().waitFor()
    await page.evaluate(() => (window.motion.length = 0))
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.equal(await top(), before)
    assert.equal(await input.inputValue(), '霞光')
    assert.equal(await get('.contact [aria-current]').count(), 0)
    assert.equal(await get('.magnifier img').evaluate((el) => el.src), thumb)
    // In WebKit a decoded thumbnail with content: '' still paints as blank.
    assert.equal(await get('.magnifier img').evaluate((el) => getComputedStyle(el).content), 'normal')
    assert.match(await get('.finder-locate').getAttribute('aria-label'), /抽中.*421/)
    if (width === 390) await page.waitForFunction(() => window.motion.includes('finder-tab'))
    assert.equal(await page.evaluate(() => window.motion.includes('finder-iris')), width === 390)
    assert.equal(requests.filter((url) => url === thumb).length, 1)
    await click('.finder-locate')
    await focus(420)
    assert.equal(await get('.contact [aria-current]').getAttribute('title'), title)
    assert((await top()) > before)
    assert((await get('.contact button').count()) < 150)
    await page.keyboard.press('ArrowRight')
    await focus(421)
    assert.equal(
      await get('.magnifier img').evaluate((el) => el.src),
      await get('.contact [aria-current] img').evaluate((el) => el.src),
    )
    await page.keyboard.press('/')
    await page.waitForFunction(() => document.activeElement === document.querySelector('.finder-input'))
    await page.keyboard.press('Enter')
    await focus(0)
    assert.equal(await top(), 0)
    await page.keyboard.press('Enter')
    await get('.pv[open]').waitFor()
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.match(await get('.finder-locate').getAttribute('aria-label'), /当前.*第 1 张/)
    await input.press('Escape')
    assert.equal(await input.inputValue(), '')
    for (const [query, label, total, targetDate, keepKids] of [
      ['纸飞机', '全部分类', '1', '2026-03-02', false],
      ['晴天', '全部分类', '250', '2026-03-02', false],
      ['木马', '全部日期', '1', '', true],
      ['风车', '全部作品', '1', '', false],
    ]) {
      await click(kids)
      await date.selectOption('2026-03-02')
      await input.fill(query)
      assert.equal(await count(), '0')
      assert.match(await get('.finder-widen').innerText(), new RegExp(label + '.*' + total + ' 张'))
      assert(await get('.index-viewport').evaluate((el) => el.scrollWidth === el.clientWidth))
      await click('.finder-widen')
      await focus(0)
      assert.equal(await count(), total)
      assert.equal(await input.inputValue(), query)
      assert.equal(await date.inputValue(), targetDate)
      assert.equal(await get(kids).getAttribute('aria-pressed'), String(keepKids))
      assert(!(await page.evaluate((q) => JSON.stringify(history.state).includes(q), query)))
    }
    await click(kids)
    await get('.finder-widen').waitFor()
    await click('.index-empty button:first-child')
    assert.equal(await count(), '1000')
    await click(kids)
    await input.fill('没有这样的画面')
    assert.equal(await get('.finder-widen').count(), 0)
    await click('.index-empty button')
    assert.equal(await count(), '1000')
    assert.equal(await input.inputValue(), '')
    // One drag can skip a thousand proofs. Keep the sheet and its request
    // queue frozen until release, even in the precision part of a touch.
    const roll = get('.index-ruler')
    const dial = roll.locator('input')
    await dial.waitFor()
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.contact img')].every((el) => el.complete),
    )
    const initialScroll = await top()
    const n = requests.length
    const position = async () => Number(await dial.inputValue())
    const rect = await roll.boundingBox()
    const x = Math.floor(rect.x + rect.width / 2),
      y = Math.round(rect.y + rect.height * 0.57)
    const onScreen = async () => {
      const fits = await page.evaluate(() => {
        const r = document.querySelector('.ruler-post').getBoundingClientRect()
        return (
          r.left >= -1 &&
          r.top >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1 &&
          document.documentElement.scrollWidth <= innerWidth
        )
      })
      assert(fits)
    }
    const touch = engine === 'chromium' && mobile && (await page.context().newCDPSession(page))
    const send = (type, x, y) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    if (touch) {
      await send('touchStart', x, rect.y + 20)
      for (let i = 1; i <= 7; i++) await send('touchMove', x, rect.y + 20 + ((y - rect.y - 20) * i) / 7)
    } else {
      await page.mouse.move(x, rect.y + 20)
      await page.mouse.down()
      await page.mouse.move(x, y, { steps: 7 })
    }
    await roll.locator('.ruler-post').waitFor()
    await onScreen()
    const coarse = await position()
    assert(coarse > 480 && coarse < 760, 'expected a coarse jump, got ' + coarse)
    if (touch) await send('touchMove', x - 85, y)
    else await page.mouse.move(x - 85, y)
    await get('.ruler-post small').filter({ hasText: '逐张精调' }).waitFor()
    const anchor = await position()
    if (touch) await send('touchMove', x - 86, y + 25)
    else await page.mouse.move(x - 86, y + 25)
    await page.waitForFunction(
      (n) => Number(document.querySelector('.index-ruler input').value) === n,
      anchor + 5,
    )
    assert.equal(await top(), initialScroll)
    assert.equal(requests.length, n, 'only the final sheet should request photographs')
    if (touch) await send('touchEnd')
    else await page.mouse.up()
    const target = anchor + 5
    const landed = (index) => get('.contact [aria-current][data-place="' + index + '"]').waitFor()
    await landed(target)
    assert((await top()) > initialScroll)
    await page.mouse.move(5, 5)
    await dial.focus()
    await dial.press('ArrowDown')
    await landed(target + 1)
    await dial.press('End')
    await landed(999)
    await dial.press('ArrowUp')
    await landed(998)
    await dial.press('Home')
    await landed(0)
    await dial.press('Enter')
    await focus(0)
    assert.equal(await top(), 0)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.keyboard.press('Escape')
    await page.mouse.up()
    assert.equal(await top(), 0)
    assert(!(await roll.getAttribute('data-holding')))

    // The gallery journey uses the same print, even far inside the filtered
    // sheet. Back restores the search rather than the temporary lightbox.
    for (const scope of ['kids', 'teacher']) {
      const filter = scope === 'kids' ? kids : '.finder-scope button:nth-child(2)'
      await click(filter)
      await date.selectOption('2026-03-01')
      await input.fill('霞光')
      await page.waitForFunction(() => document.querySelector('.index-count b')?.textContent === '250')
      await dial.press('End')
      await landed(249)
      await dial.press('Enter')
      await focus(249)
      const prior = await top()
      assert(prior > 0)
      const name = await get('.contact [aria-current]').getAttribute('title')
      await page.keyboard.press('Enter')
      await get('.pv[open]').waitFor()
      await click('.pv [aria-label="照片信息"]')
      const link = get('.pv-follow')
      const href = '#/' + scope + '/passage'
      assert.equal(await link.getAttribute('href'), href)
      assert(await link.evaluate((a) => a.closest('aside').scrollWidth <= a.closest('aside').clientWidth))
      await click('.pv-follow')
      await get('.passage-print[aria-current]').waitFor()
      assert.equal(await get('.passage-print[aria-current]').getAttribute('aria-label'), '查看原幅 ' + name)
      assert.equal(await page.evaluate(() => location.hash), href)
      assert(!(await page.evaluate(() => /霞光|find-\d+/.test(JSON.stringify(history.state)))))
      await page.goBack()
      await input.waitFor()
      await landed(249)
      assert.equal(await input.inputValue(), '霞光')
      assert.equal(await date.inputValue(), '2026-03-01')
      assert.equal(await get(filter).getAttribute('aria-pressed'), 'true')
      assert.equal(await get('.contact [aria-current]').getAttribute('title'), name)
      assert(Math.abs((await top()) - prior) < 2)
      assert.equal(await get('dialog.pv').count(), 0)
    }

    // Pick across dates and categories without ever opening the full viewer.
    const pick = (i) => '.contact [data-place="' + i + '"]'
    const tickets = () => get('.pick-count b').innerText()
    await click('.pick-key')
    await get('.pick-strip').waitFor()
    await dial.press('End')
    await landed(249)
    await dial.press('Enter')
    await focus(249)
    const first = await get(pick(249)).getAttribute('title')
    await page.keyboard.press('Enter')
    assert.equal(await tickets(), '1')
    assert.equal(await get('.compare-key').count(), 0)
    await click(kids)
    await date.selectOption('2026-03-02')
    await get(pick(0)).waitFor()
    const second = await get(pick(0)).getAttribute('title')
    await click(pick(0))
    assert.equal(await tickets(), '2')
    assert.equal(await get('.pv').count(), 0)
    assert.equal(await get(pick(0) + ' .pick-rank').innerText(), '2')
    await click('.compare-key')
    await get('.compare-stage[aria-busy=false]').waitFor()
    assert.deepEqual(await get('.compare-label strong').allTextContents(), [first, second])
    await page.keyboard.press('Escape')
    await get('.compare').waitFor({ state: 'detached' })
    assert.equal(await tickets(), '2')
    await click('.pick-fan')
    await get('.pv[open]').waitFor()
    assert.equal(await get('.pv-heading strong').innerText(), second)
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await get(pick(0)).focus()
    await page.keyboard.press('s')
    assert.equal(await tickets(), '1')
    await page.keyboard.press('s')
    await get(pick(0)).evaluate((button) => {
      for (let i = 0; i < 8; i++) button.click()
    })
    assert.equal(await tickets(), '2')
    await get('.sheet-switches button:last-child').click()
    await get('.contact.dense').waitFor()
    await get(pick(0)).waitFor()
    assert.equal(await get(pick(0) + ' .pick-rank').innerText(), '2')
    await get('.index-viewport').evaluate((el) => (el.scrollTop = 882))
    await page.waitForFunction(() => document.querySelector('.index-viewport').scrollTop > 0)
    await page.waitForTimeout(100)
    const pickingAt = await top()
    await click('.pick-strip a')
    const inLamp = (expected) =>
      page.waitForFunction(
        (name) => document.querySelector('.projected-slide[data-visible=true] img')?.alt === name,
        expected,
      )
    await inLamp(first)
    await click('.screen-print')
    await get('.pv[open]').waitFor()
    await page.keyboard.press('ArrowRight')
    await get('.pv-heading strong').filter({ hasText: second }).waitFor()
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await inLamp(second)
    await click('.screen-head a')
    await get('.pick-strip').waitFor()
    await get('.contact.dense').waitFor()
    assert.equal(await input.inputValue(), '霞光')
    assert.equal(await date.inputValue(), '2026-03-02')
    assert.equal(await get(kids).getAttribute('aria-pressed'), 'true')
    assert.equal(await count(), '250')
    assert(!(await page.evaluate(() => /霞光|find-\d+/.test(JSON.stringify(history.state)))))
    assert(Math.abs((await top()) - pickingAt) < 2)
    await input.fill('风车')
    await page.goBack()
    await inLamp(second)
    await page.goBack()
    await get('.pick-strip').waitFor()
    assert(Math.abs((await top()) - pickingAt) < 2)
    await get('.index-viewport').evaluate((el) => (el.scrollTop = 0))
    await get(pick(0)).waitFor()
    await get('.pick-strip').waitFor()
    assert.equal(await tickets(), '2')
    assert.equal(await date.inputValue(), '2026-03-02')
    assert.equal(await input.inputValue(), '霞光')
    assert(!(await page.evaluate(() => /霞光|find-\d+/.test(JSON.stringify(history.state)))))
    await get(pick(0)).press('Escape')
    assert.equal(await get('.pick-strip').count(), 0)
    await get(pick(0)).press('s')
    assert.equal(await tickets(), '1')
    await click('.pick-key')
    await click(pick(0))
    await get('.pv[open]').waitFor()
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await click('.pick-key')
    assert.equal(await tickets(), '0')
    if (width === 390) {
      // A day picker is already a finder. Neither the magnifier nor its
      // mobile menu variant should start a new, unrestricted search.
      await click('.pick-key')
      await page.goto(base + '#/find/pick')
      await get('.pick-strip').waitFor()
      await click(kids)
      await date.selectOption('2026-03-02')
      await input.fill('霞光')
      await dial.press('End')
      await landed(249)
      await click(pick(249))
      const saved = await top()
      for (const menu of [false, true]) {
        if (menu) await click('.toggle')
        await click('.lookup')
        await get('.finder-input:focus').waitFor()
        assert.equal(await page.evaluate(() => location.hash), '#/find/pick')
        assert.equal(await date.inputValue(), '2026-03-02')
        assert.equal(await input.inputValue(), '霞光')
        assert.equal(await tickets(), '1')
        assert.equal(await count(), '250')
        assert.equal(await top(), saved)
      }
      // Remove the entire selected date from this isolated demonstration.
      await page.evaluate(async () => {
        const { localState, saveLocal } = await import('/src/local.ts')
        const ids = localState()
          .photos.filter((p) => p.date === '2026-03-02')
          .map((p) => p.id)
        await saveLocal({ ids, patch: { deleted: true } })
      })
      await get('.finder-widen').waitFor()
      assert.equal(await count(), '0')
      assert.equal(await tickets(), '0')
      assert.equal(await get('.contact img, .magnifier img, .pick-fan').count(), 0)
      assert(!/2026-03-02|2026 \. 03 \. 02/.test(await get('.sheet-date').innerHTML()))
      assert(!/2026-03-02|霞光|find-\d+/.test(await page.evaluate(() => JSON.stringify(history.state))))
      await click('.finder-widen')
      assert.equal(await count(), '250')
      assert.equal(await date.inputValue(), '')
      assert.equal(await get(kids).getAttribute('aria-pressed'), 'true')
    }
    assert.deepEqual(errors, [])
    console.log(
      'Find draw, return, shortcuts, scoped recovery, precise jumps and picking passed',
      engine,
      width,
      height,
    )
  } catch (e) {
    console.error({ engine, width, height, errors })
    throw e
  } finally {
    await page.close()
  }
}

let browser
try {
  await app.listen()
  browser = await type.launch({
    executablePath:
      engine === 'chromium'
        ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
        : type.executablePath(),
  })
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
    [568, 320],
  ])
    await check(browser, width, height)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
