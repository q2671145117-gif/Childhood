// Browser load & gesture tests. This test-only Vite transform uses existing
// demonstration pictures, in a fresh browser context, with no network service.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const fixture = `
const originals = seed.slice()
const mode = new URLSearchParams(location.search).get('case')
const size=mode==='large'||mode==='burst'?5000:mode==='mixed'?240:mode==='journal'?3:1
const days=mode==='large'?472:mode==='mixed'?13:1
const films=[]
const seasons=Array.from({length:days},(_,i)=>new Date(Date.UTC(2025,11,12)-i*86400000).toISOString().slice(0,10))
for(let n=0;n<size+5;n++){
  const photographer=n<5?'teacher':'kids'
  const i=photographer==='teacher'?n:n-5
  const p=originals[(i*7)%originals.length]
  const stamp=seasons[Math.floor(i/size*days)]||seasons[0]
  const title=mode==='mixed'?stamp+' · '+String(i+1).padStart(2,'0'):'测试作品 '+(i+1)
  films.push({...p,id:'test-'+n,category:photographer,date:stamp,child:'',
    caption:'',title,cloud:true,published:true,thumb:p.thumb+'?print='+n})
}
if(mode==='journal'){
  const person={id:'book',name:'小鱼',published:true,letter:'夏天悄悄来了。'.repeat(70),
    entries:[{date:'2024-04-12',text:'窗台上开了一朵小小的花。'.repeat(40)}]}
  for (const p of films){
    p.subjects=[person]
    p.title='TheFirstFlowerOutsideTheWindow'.repeat(5)
  }
}
if(mode==='delayed'){
  for(const p of seed){
    p.cloud=true
    p.metadata={ambientSrc:p.thumb+'?ambient'}
  }
}else if(mode!=='originals'){
  seed.splice(0,seed.length,...films)
  defaults.covers=seed.slice(0,5).map(p=>p.id)
}
`
const app = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-rooms',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'isolated-photo-studies',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})
await app.listen()
const url = app.resolvedUrls.local[0]
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const errors = []
async function studio(width, height, mode, motion = 'reduce') {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: motion,
    hasTouch: true,
    isMobile: width < 900,
  })
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (!req.url().startsWith(url) && /^https?:/.test(req.url())) errors.push('Unexpected remote request')
  })
  const get = (s) => page.locator(s).first()
  const goto = async (route, selector) => {
    await page.goto(url + '?case=' + mode + '#/' + route, { waitUntil: 'commit' })
    await get(selector).waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      'No horizontal overflow on ' + route,
    )
  }
  return { page, get, goto }
}
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const { page, get, goto } = await studio(width, height, 'large')
    await goto('kids', '.line-print[aria-current]')
    assert.equal(await get('.frame-steps span').innerText(), '5000')
    assert((await page.locator('.line-print').count()) <= 7)
    await page.keyboard.press('End')
    assert.equal(await get('.frame-steps strong').innerText(), '5000')
    await get('.scene-links a[href="#/kids/index"]').click()
    const last = get('.contact button[data-place="4999"]')
    await last.waitFor()
    assert(await last.evaluate((el) => el.getBoundingClientRect().top < innerHeight))
    assert((await page.locator('.contact button').count()) < 180)
    await last.click()
    await get('.pv').waitFor()
    assert.equal(await get('.pv-heading strong').innerText(), '测试作品 5000')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await get('.index-search input').fill('作品4002')
    assert.equal(await page.locator('.contact button').count(), 1)
    await get('.index-search input').fill('')
    await get('.contact button').focus()
    await page.keyboard.press('End')
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-place') === '4999')
    await get('[aria-label="紧凑排列"]').click()
    assert(await get('.index-viewport').evaluate((el) => el.scrollWidth === el.clientWidth))
    await page.keyboard.press('/')
    await get('.finder-input').waitFor()
    assert.equal(await get('.index-count b').innerText(), '5005')
    assert((await page.locator('.contact button').count()) < 190)
    await get('.finder-input').fill('作品 ４００２')
    await get('.finder-input').press('Enter')
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-place') === '0')
    await page.keyboard.press('Enter')
    await get('.pv').waitFor()
    assert.equal(await get('.pv-heading strong').innerText(), '测试作品 4002')
    await page.keyboard.press('/')
    assert.equal(await page.locator('dialog[open]').count(), 1)
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    assert.equal(await get('.finder-input').inputValue(), '作品 ４００２')
    assert.equal(new URL(page.url()).hash, '#/find')
    assert(!(await page.evaluate(() => JSON.stringify(history.state).includes('作品'))))
    await get('.finder-scope button:nth-child(2)').click()
    await get('.index-empty button').click()
    await get('.sheet-date select').selectOption({ index: 1 })
    await get('.finder-scope button:nth-child(2)').click()
    assert.equal(await get('.index-count b').innerText(), '5')
    if (width < 851) {
      await get('.toggle').click()
      assert(await get('main').evaluate((el) => el.inert))
      await page.keyboard.press('Escape')
      assert(!(await get('main').evaluate((el) => el.inert)))
      await get('.toggle').click()
    } else {
      await get('.chapter-link[href="#/kids"]').focus()
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction(() => document.activeElement?.closest('.quick-links'))
    }
    await get('.quick-links [href="#/kids/colors"]').click()
    await get('.paintbox button').waitFor()
    assert(!(await get('main').evaluate((el) => el.inert)))
    assert((await page.locator('.pigment-roll button').count()) <= 23)
    await get('.pigment-actions button:last-child').click()
    await get('.paintbox button').waitFor()
    await goto('dates', '.dial-day')
    assert.equal(await page.locator('.dial-jump option').count(), 472)
    assert((await page.locator('.dial-print').count()) < 12)
    await get('.dial-jump select').selectOption({ index: 471 })
    const expected = await get('.dial-jump select').inputValue()
    await get('.dial-day').click()
    await get('.ar-detail').waitFor()
    assert.equal(new URL(page.url()).hash, '#/dates/' + expected)
    await page.goBack()
    await get('.time-room').waitFor()
    assert.equal(await get('.dial-jump select').inputValue(), expected)
    await get('.scene-links a[href="#/dates/year"]').click()
    await get('.date-stamp[aria-current]').waitFor()
    assert.equal(await get('.date-stamp').getAttribute('href'), '#/dates/' + expected)
    assert((await page.locator('.date-stamp').count()) <= 31)
    await get('.scene-links a[href="#/dates/calendar"]').click()
    await get('.ar-preview[aria-current]').waitFor()
    assert.equal(await get('.ar-preview').getAttribute('href'), '#/dates/' + expected)
    assert.equal(await get('.ar-month select').inputValue(), expected.slice(0, 7))
    await get('.scene-links a[href="#/dates"]').click()
    await get('.dial-jump select').waitFor()
    assert.equal(await get('.dial-jump select').inputValue(), expected)
    await goto('dates/year', '.date-stamp')
    assert.equal(await page.locator('.date-stamp').count(), 30)
    await get('.annual-more').click()
    assert.equal(await page.locator('.date-stamp').count(), 60)
    await goto('growth', '.binding')
    assert.equal(await page.locator('.ar-book').count(), 0)
    assert.equal(await get('.book-controls .frame-steps span').innerText(), '472')
    assert.equal(
      await get('.book-controls .frame-steps input').getAttribute('max'),
      width > 900 ? '237' : '472',
    )
    assert.equal(
      await get('.book-controls .frame-steps input').getAttribute('aria-valuetext'),
      '第1页，共472页',
    )
    await page.keyboard.press('End')
    assert.equal(await get('.flat-leaf .folio-number').innerText(), '472')
    await get('.scene-links a[href="#/growth/all/diary"]').click()
    await get('[data-leaf="471"]').waitFor()
    assert((await page.locator('.ar-pages article').count()) <= 16)
    await page.waitForFunction(
      () => document.querySelector('[data-leaf="471"]').getBoundingClientRect().top < innerHeight * 0.69,
    )
    await get('.scene-links a[href="#/growth"]').click()
    await get('.binding').waitFor()
    assert.equal(await get('.flat-leaf .folio-number').innerText(), '472')
    await page.close()
    console.log('Large archive and virtual sheets passed at ' + width)
  }
  {
    // The number of dates says nothing about the length of a single day.
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ]) {
      const { page, get, goto } = await studio(width, height, 'burst')
      await goto('dates/2025-12-12', '.ar-contact button')
      await get('.day-play').click()
      await get('dialog[data-playing="true"]').waitFor()
      await page.goBack()
      await get('dialog').waitFor({ state: 'detached' })
      await page.goForward()
      await get('dialog[data-playing="false"]').waitFor()
      await page.goBack()
      await get('dialog').waitFor({ state: 'detached' })
      await get('.day-scope button:last-child').click()
      await get('.ar-contact button').focus()
      await page.keyboard.press('End')
      await get('.ar-contact button[data-number="4999"]:focus').waitFor()
      await page.keyboard.press('Enter')
      assert.equal(await get('.pv-heading strong').innerText(), '测试作品 5000')
      await page.goBack()
      await get('dialog').waitFor({ state: 'detached' })
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.47))
      await get('.ar-contact button[data-number="2350"]').waitFor()
      const anchor = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('.ar-contact button')]
        const distance = (b) => Math.abs(b.getBoundingClientRect().top + b.clientHeight / 2 - innerHeight / 2)
        return buttons.sort((a, b) => distance(a) - distance(b))[0].dataset.number
      })
      const stillHere = async () => {
        await page.waitForFunction((i) => {
          const r = document
            .querySelector('.ar-contact button[data-number="' + i + '"]')
            ?.getBoundingClientRect()
          return r && r.top < innerHeight * 0.8 && r.bottom > innerHeight * 0.2
        }, anchor)
        assert((await page.locator('.ar-contact button').count()) < 220)
      }
      await get('.day-density').click()
      await get('.ar-contact[data-dense="true"]').waitFor()
      await stillHere()
      await page.waitForFunction(() => Math.abs(history.state.y - scrollY) < 2)
      await page.reload()
      await get('.day-density[aria-pressed=true]').waitFor()
      await stillHere()
      await page.setViewportSize({ width: height, height: width })
      await stillHere()
      await page.close()
      console.log('Long shooting day, projection, density, restoration and rotation passed at ' + width)
    }
  }
  {
    const { page, get, goto } = await studio(320, 568, 'single')
    await goto('kids', '.line-print[aria-current]')
    assert.equal(await page.locator('.line-print').count(), 1)
    assert.equal(await page.locator('.frame-steps').count(), 0)
    await goto('kids/colors', '.drop')
    await goto('dates', '.dial-day')
    assert.equal(await page.locator('.dial-print').count(), 1)
    await goto('dates/year', '.date-stamp')
    assert.equal(await page.locator('.date-stamp').count(), 1)
    await goto('growth', '.binding')
    assert.equal(await page.locator('.frame-steps').count(), 0)
    assert.equal(await page.locator('.keepsake').count(), 1)
    await page.close()
    console.log('Single picture and single date passed')
  }
  {
    const { page, get, goto } = await studio(390, 844, 'mixed', 'no-preference')
    const touch = await page.context().newCDPSession(page)
    async function swipe(selector, stepMs = 0) {
      const rect = await get(selector).boundingBox()
      const x = rect.x + rect.width * 0.69,
        y = rect.y + rect.height * 0.56
      for (let i = 0; i < 9; i++) {
        if (i && stepMs) await page.waitForTimeout(stepMs)
        await touch.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: x - i * 22, y }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    // Hold the full-size file to exercise the independent thumbnail and ink
    // path using the same proportions as the public archive.
    const large = Promise.withResolvers()
    await page.route(
      '**/photos/h2.webp',
      async (route) => {
        await large.promise
        await route.continue()
      },
      { times: 1 },
    )
    await goto('', '.hero[data-phase="preview"]')
    const position = await get('.cover-proof').evaluate((e) => e.style.objectPosition)
    assert(position)
    large.resolve()
    await get('.hero[data-phase="ready"] .live[data-field="high"]').waitFor()
    assert.equal(await get('.live img').evaluate((e) => e.style.objectPosition), position)
    // Pace the 176px drag over about half a second. At high frame rates
    // Chromium can treat the next tap as a fling stop and omit its click.
    await swipe('.finder', 60)
    await page.waitForFunction(() => document.querySelector('.take-up span')?.innerText === '02')
    assert.equal(await page.locator('dialog').count(), 0)
    await get('.take-up').tap()
    await get('.negative-strip').waitFor()
    await swipe('.negative-strip')
    await page.waitForFunction(() => document.querySelector('.negative-strip')?.scrollLeft > 20)
    assert.equal(await get('.take-up span').innerText(), '02')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => document.activeElement.className), 'take-up')
    await get('.take-up').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.take-up span')?.innerText === '05')
    await get('.finder').tap()
    await get('dialog.pv').waitFor()
    await page.goBack()
    await get('dialog.pv').waitFor({ state: 'detached' })
    assert.equal(await get('.take-up span').innerText(), '05')
    await get('.projector-key').click()
    await page.waitForFunction(
      () => +document.querySelector('.time-ring circle').style.strokeDashoffset < 0.96,
    )
    await get('.projector-key').click()
    await page.setViewportSize({ width: 844, height: 390 })
    await get('.hero:not(:has(.live[data-field="high"]))').waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    await get('.hero .live[data-field="high"]').waitFor()
    await get('.duet').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await get('.duet-large .duet-detail[data-ready]').waitFor()
    const anchor = await get('.duet-steps').evaluate((el) => el.offsetTop)
    const day = await get('.duet-steps a').getAttribute('href')
    const credit = await get('.duet-print .present img').getAttribute('alt')
    await get('.counterturn').tap()
    await get('.duet[data-turning]').waitFor()
    await get('.duet:not([data-turning])').waitFor()
    assert.equal(await get('.duet-large .present img').getAttribute('alt'), credit)
    assert.equal(await get('.duet-steps').evaluate((el) => el.offsetTop), anchor)
    // Drag at the actual print after Chromium has reapplied the new visual
    // viewport and any scroll anchoring from the orientation change.
    await get('.duet-large').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForFunction(() => {
      const r = document.querySelector('.duet-large').getBoundingClientRect()
      return r.top > 0 && r.bottom < innerHeight
    })
    await swipe('.duet-large')
    await page.waitForFunction(() => document.querySelector('.duet-steps span')?.innerText.startsWith('02'))
    assert.equal(await get('.duet-steps a').getAttribute('href'), day)
    assert.equal(await page.locator('dialog').count(), 0)
    await goto('kids', '.line-print[aria-current]')
    await swipe('.sun-line')
    await page.waitForFunction(() => document.querySelector('.frame-steps strong')?.innerText === '02')
    assert.equal(await page.locator('dialog').count(), 0)
    await goto('teacher', '.hung-print[aria-current]')
    await swipe('.hall')
    await page.waitForFunction(() => document.querySelector('.frame-steps strong')?.innerText === '02')
    assert.equal(await page.locator('dialog').count(), 0)
    await goto('dates', '.dial-print[aria-current]')
    assert.equal(await page.locator('.dial-ruler [transform*="NaN"],.dial-ruler [r^="-"]').count(), 0)
    await get('.orbit-samples button:nth-child(2)').tap()
    await page.waitForFunction(() => {
      const el = document.querySelector('.dial-print[aria-current]')
      const img = el?.querySelector('img')
      return (
        el &&
        img &&
        img.naturalWidth &&
        Math.abs(el.offsetWidth / el.offsetHeight - img.naturalWidth / img.naturalHeight) < 0.025
      )
    })
    const before = await get('.dial-jump select').inputValue()
    await swipe('.orbit')
    assert.equal(new URL(page.url()).hash, '#/dates')
    assert.notEqual(await get('.dial-jump select').inputValue(), before)
    await goto('growth', '.binding')
    await swipe('.binding')
    await page.waitForFunction(
      () =>
        document.querySelector('.frame-steps strong')?.innerText === '02' &&
        !document.querySelector('.page-turn'),
    )
    assert.equal(await page.locator('dialog').count(), 0)
    await page.setViewportSize({ width: 844, height: 390 })
    await get('.open-pair .binding').waitFor()
    assert.equal(await get('.odd .folio-number').innerText(), '02')
    await page.setViewportSize({ width: 390, height: 844 })
    await get('.one-page .binding').waitFor()
    assert.equal(await get('.even .folio-number').innerText(), '02')
    await touch.detach()
    await goto('future', '.envelope')
    await get('.tide.ready').waitFor()
    assert.equal(await get('.air-stamp img').getAttribute('alt'), '')
    const faces = () =>
      page.evaluate(() =>
        ['.mail-face', '.mail-pocket'].map((s) => getComputedStyle(document.querySelector(s)).opacity),
      )
    assert.deepEqual(await faces(), ['1', '0'])
    await get('.envelope').click()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.flap')).transform !== 'none')
    assert.deepEqual(await faces(), ['0', '1'])
    await page.keyboard.press('Escape')
    await get('.future.sealed').waitFor()
    assert.deepEqual(await faces(), ['1', '0'])
    assert.equal(await page.evaluate(() => document.activeElement.className), 'envelope')
    await get('.envelope').click()
    await get('.future.open').waitFor()
    await page.reload()
    await get('.future.open').waitFor()
    assert.match(await get('.letter').innerText(), /纸飞机/)
    await page.setViewportSize({ width: 844, height: 390 })
    await get('.letter-tools button:last-child').click()
    await get('.future.sealed').waitFor()
    assert(await get('.unseal').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
    await page.close()
    console.log('Touch drag and click separation passed')
  }
  {
    // A slow image, a failed one and an explicit retry exercise the projector
    // without changing the app's clock or requesting originals outside the demo.
    const { page, get, goto } = await studio(1280, 800, 'originals', 'no-preference')
    const gate = Promise.withResolvers()
    let fail = true
    await page.route('**/photos/h1.webp', async (route) => {
      await gate.promise
      await route.continue()
    })
    await page.route('**/photos/p1.webp', (route) => (fail ? route.abort() : route.continue()))
    await goto('find', '.contact button')
    await get('.contact button').click()
    await get('[data-slot="0"] .pv-loaded').waitFor()
    const name = get('.pv-heading strong')
    const depth = await page.evaluate(() => history.length)
    await get('.pv-play').click()
    await get('.pv-notice').waitFor({ timeout: 13000 })
    assert.equal(await name.innerText(), '停在指尖的夏天')
    gate.resolve()
    await page.waitForFunction(() => document.querySelector('.pv-heading strong').innerText === '风的形状')
    await get('.pv-play[aria-pressed="false"]').waitFor({ timeout: 13000 })
    assert.match(await get('.pv-notice').innerText(), /暂停/)
    fail = false
    await page.keyboard.press(' ')
    await page.waitForFunction(
      () => document.querySelector('.pv-heading strong').innerText === '换你来拍',
      null,
      { timeout: 13000 },
    )
    assert.equal(await page.evaluate(() => history.length), depth)
    await page.keyboard.press('+')
    await get('.pv-reset').waitFor()
    assert.equal(await get('dialog').getAttribute('data-playing'), 'false')
    await page.keyboard.press('Escape')
    const scale = await get('.pv-seek input').boundingBox()
    await page.mouse.move(scale.x + 4, scale.y + scale.height / 2)
    await page.mouse.down()
    await page.mouse.move(scale.x + scale.width - 3, scale.y + scale.height / 2, { steps: 8 })
    await get('.pv-seek output').waitFor()
    assert.equal(await name.innerText(), '换你来拍')
    await page.mouse.up()
    assert.equal(await name.innerText(), '太阳下班了')
    await page.goBack()
    await get('dialog').waitFor({ state: 'detached' })
    assert.equal(new URL(page.url()).hash, '#/find')
    await page.close()
    console.log('Projection, stalled exposure, retry and seek passed')
  }
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    const { page, get, goto } = await studio(width, height, 'originals')
    const mobile = width < 800
    const held = Promise.withResolvers()
    let network = 'pick'
    // These prints are seen in the finder, then retrieved independently
    // by the slide projector. Don't let Chromium cache the second print.
    if (!mobile) {
      await page.route('**/photos/h1.webp', async (route) => {
        if (network === 'pick') return route.abort()
        if (network === 'hold') await held.promise
        return route.continue()
      })
      await page.route(/\/photos\/p1(-t)?\.webp$/, (route) =>
        network === 'retry' ? route.continue() : route.abort(),
      )
    }
    const title = get('.slide-note strong')
    const lit = get('.projected-slide[data-visible="true"] img')
    await goto('find', '.contact button')
    await get('.contact button').click()
    await get('.pv-star').click()
    assert.equal(await get('.pv-star').getAttribute('aria-pressed'), 'true')
    assert.match(await get('.pv-mark').innerText(), /刷新后清空/)
    for (let i = 0; i < (mobile ? 8 : 3); i++) {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('s')
    }
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await get('.projection-link').click()
    await lit.waitFor()
    assert.equal(await title.innerText(), '停在指尖的夏天')
    assert.equal(await get('.projection-link span').innerText(), mobile ? '9' : '4')
    const tray = get('.slide-tray')
    const dragHandle = (n) => get('.card-mount[data-slide="' + n + '"] .slide-grip')
    const current = get('.card-mount[aria-current]')
    const nth = async () => Number(await current.getAttribute('data-slide'))
    if (!mobile) {
      network = 'hold'
      await page.keyboard.press('ArrowRight')
      await get('.screen-preparing').waitFor()
      assert.equal(await lit.getAttribute('alt'), '停在指尖的夏天')
      held.resolve()
      await page.waitForFunction(() => document.querySelector('.slide-note strong').innerText === '风的形状')
      await page.keyboard.press('ArrowRight')
      await get('.lamp-fault').waitFor()
      assert.equal(await lit.getAttribute('alt'), '风的形状')
      network = 'retry'
      await get('.lamp-fault').click()
      await page.waitForFunction(() => document.querySelector('.slide-note strong').innerText === '换你来拍')
      await page.keyboard.press('Home')
      await get('.lamp-switch').click()
      await page.waitForFunction(
        () => document.querySelector('.slide-note strong').innerText === '风的形状',
        null,
        { timeout: 12000 },
      )
      await get('.lamp-switch').click()
      assert.equal(await get('.lamp-switch').getAttribute('aria-pressed'), 'false')
      await lit.click()
      await get('.pv').waitFor()
      assert.equal(await get('.pv-heading strong').innerText(), '风的形状')
      await page.goBack()
      await get('.pv').waitFor({ state: 'detached' })
    }
    await page.keyboard.press('Home')
    await get('.screen-head').getByRole('button', { name: '整理' }).click()
    await dragHandle(0).waitFor()
    const from = await dragHandle(0).boundingBox()
    const to = await dragHandle(2).boundingBox()
    if (mobile) {
      const touch = await page.context().newCDPSession(page)
      const area = await tray.boundingBox()
      const down = (type, x, y) =>
        touch.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
        })
      const x = from.x + from.width * 0.74
      await down('touchStart', x, from.y + from.height * 0.2)
      await down('touchMove', x, to.y)
      await down('touchMove', x, area.y + area.height - 8)
      await page.waitForFunction(() => document.querySelector('.slide-tray').scrollTop > 140)
      await down('touchEnd')
      await touch.detach()
      assert((await nth()) >= 6)
    } else {
      const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2]
      await page.mouse.move(...middle(from))
      await page.mouse.down()
      await page.mouse.move(...middle(to), { steps: 7 })
      await page.mouse.up()
      assert.equal(await nth(), 2)
    }
    assert.match(await current.getAttribute('aria-label'), /停在指尖的夏天/)
    const prev = await nth()
    await current.focus()
    await page.keyboard.press('Shift+ArrowLeft')
    assert.equal(await nth(), prev - 1)
    assert.equal(await current.evaluate((el) => el === document.activeElement), true)
    await page.keyboard.press('ArrowLeft')
    assert.equal(await nth(), prev - 2)
    assert.equal(await current.evaluate((el) => el === document.activeElement), true)
    await get('.order-tools button:nth-child(3)').click()
    assert.equal(await nth(), prev - 1)
    const order = (name) => page.locator('.order-tools').getByRole('button', { name, exact: true })
    await order('清空').press('Enter')
    await order('取消').waitFor()
    assert(await order('取消').evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    await order('清空').waitFor()
    assert(await order('清空').evaluate((el) => document.activeElement === el))
    const clear = await order('清空').boundingBox()
    const x = clear.x + clear.width / 2
    const y = clear.y + clear.height / 2
    const countBefore = await get('.projection-link span').innerText()
    await page.mouse.click(x, y)
    await order('确认清空').waitFor()
    await page.mouse.click(x, y)
    assert.equal(
      await get('.projection-link span').innerText(),
      countBefore,
      'a repeated click never clears the selection',
    )
    if (await order('取消').isVisible()) await order('取消').click()
    await order('移出').click()
    assert.equal(await get('.projection-link span').innerText(), mobile ? '8' : '3')
    await get('.screen-head').getByRole('button', { name: '完成' }).click()
    await lit.waitFor()
    const name = await title.innerText()
    await get('.screen-head a').click()
    await get('.finder-input').waitFor()
    await page.goBack()
    await lit.waitFor()
    assert.equal(await title.innerText(), name)
    assert.equal(new URL(page.url()).hash, '#/screening')
    if (mobile) {
      await page.reload()
    } else {
      await get('.screen-head').getByRole('button', { name: '整理' }).click()
      await order('清空').click()
      await order('确认清空').click()
    }
    await get('.screen-empty a').waitFor()
    assert.equal(await page.locator('.projection-link').count(), 0)
    await page.close()
    console.log('Screening, reorder, remove, resume and forget passed', width)
  }
  {
    const { page, get, goto } = await studio(390, 844, 'originals')
    await page.addInitScript(() => {
      const device = window.AudioContext
      window.devices = []
      window.rustles = 0
      const source = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (!this.loop) window.rustles++
        return source.call(this, ...args)
      }
      window.AudioContext = class extends device {
        constructor() {
          super()
          window.devices.push(this)
        }
        resume() {
          return window.devices.length === 1 ? new Promise(() => {}) : super.resume()
        }
      }
    })
    await goto('kids', '.send-wind')
    const sound = get('.cil-sound')
    assert.equal(await page.evaluate(() => window.devices.length), 0)
    await sound.click()
    await get('.cil-sound[aria-busy=true]').waitFor()
    await sound.click()
    await page.waitForFunction(() => window.devices[0].state === 'closed')
    await sound.click()
    await get('.cil-sound[aria-pressed=true]').waitFor()
    await get('.send-wind').click()
    assert.equal(await page.evaluate(() => window.rustles), 2)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(() => window.devices[1].state === 'suspended')
    await page.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(() => window.devices[1].state === 'running')
    await sound.click()
    await page.waitForFunction(() => window.devices[1].state === 'suspended')
    await get('.send-wind').click()
    assert.equal(await page.evaluate(() => window.rustles), 2)
    await page.close()
    console.log('Opt-in sound, cancelled start, hide, resume and mute passed')
  }
  {
    const { page, get, goto } = await studio(390, 844, 'large')
    await goto('find', '.finder-input')
    const input = get('.finder-input')
    const result = get('.index-viewport')
    const scope = get('.finder-scope button:last-child')
    await scope.click()
    await input.fill('测试作品')
    await get('.sheet-date select').selectOption({ index: 15 })
    const day = await get('.sheet-date select').inputValue()
    await get('.contact button').click()
    await get('.pv-star').click()
    await get('.pv-visit').click()
    await get('.screen-print').waitFor()
    await page.goBack()
    await input.waitFor()
    assert.equal(await input.inputValue(), '测试作品')
    assert.equal(await scope.getAttribute('aria-pressed'), 'true')
    assert.equal(await get('.sheet-date select').inputValue(), day)
    assert(!JSON.stringify(await page.evaluate(() => history.state)).includes('测试作品'))
    assert.equal(new URL(page.url()).hash, '#/find')
    await get('.sheet-date select').selectOption({ index: 0 })
    await result.evaluate((el) => (el.scrollTop = 15640))
    await page.waitForFunction(
      () => document.querySelector('.contact button[data-place]')?.dataset.place > 100,
    )
    const target = await result.evaluate((el) => el.scrollTop)
    await get('.projection-link').click()
    await get('.screen-print').waitFor()
    await get('.screen-head a').click()
    await input.waitFor()
    assert.equal(await input.inputValue(), '')
    await input.fill('另一条检索')
    await page.goBack()
    await get('.screen-print').waitFor()
    await page.goBack()
    await input.waitFor()
    await page.waitForFunction(
      (top) => Math.abs(document.querySelector('.index-viewport').scrollTop - top) < 2,
      target,
    )
    assert.equal(await scope.getAttribute('aria-pressed'), 'true')
    assert.equal(await input.inputValue(), '测试作品')
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await page.reload()
    await input.waitFor()
    assert.equal(await input.inputValue(), '')
    await page.close()
    console.log('Private filter history, direct screening visit and return passed')
  }
  {
    const { page, get, goto } = await studio(320, 568, 'journal')
    await goto('kids/colors', '.picker')
    await get('.drop').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    await goto('growth/book', '.flat-leaf .unfold-note')
    const read = async (n) => {
      const link = get('.flat-leaf .unfold-note')
      await link.click()
      const selector = '[data-leaf="' + n + '"]'
      await get(selector).waitFor()
      await page.waitForFunction((s) => {
        const { top, bottom } = document.querySelector(s).getBoundingClientRect()
        return top >= 48 && top < innerHeight - 58 && bottom > 100
      }, selector)
      await page.goBack()
      await link.waitFor()
      assert.equal(await link.evaluate((el) => Number(el.nextElementSibling.textContent)), n + 1)
    }
    await read(0)
    await page.keyboard.press('End')
    await read(9)
    await get('.book-year select').selectOption('2024')
    await read(0)
    assert.equal(await get('.book-year select').inputValue(), '2024')
    await page.setViewportSize({ width: 568, height: 320 })
    await get('.album-head .scene-links').waitFor()
    await read(0)
    await page.goto(url + '?case=journal#/kids/colors')
    await get('.drop').waitFor()
    assert(
      await get('.picker').evaluate((el) => {
        const { y, height } = el.getBoundingClientRect()
        return y > 90 && y + height < document.querySelector('.pigment-shelf').getBoundingClientRect().top
      }),
    )
    // Closing the lazy wall must not change the height of a different room.
    await page.goto(url + '?case=journal#/kids')
    const line = get('.line-print[aria-current]')
    const bounds = async () => {
      await line.waitFor()
      return get('.airing').evaluate((el) => el.clientHeight)
    }
    assert.equal(await bounds(), 320)
    await get('a[href="#/kids/wall"]').click()
    await get('.wall').waitFor()
    await get('.scene-links a[href="#/kids"]').click()
    assert.equal(await bounds(), 320)
    await page.close()
    console.log('Long titles, journal leaves, full reading, filters and short landscape rooms passed')
  }
  {
    const { page, get, goto } = await studio(390, 844, 'originals', 'no-preference')
    await goto('kids/wall', '.instant img.ready')
    const print = get('.instant')
    const view = get('dialog.pv')
    // Warm the real viewer, then observe its temporary layers without
    // assuming that a particular animation frame lasts long enough to click.
    await print.click()
    await view.waitFor()
    await page.goBack()
    await view.waitFor({ state: 'detached' })
    await get('.print-return').waitFor({ state: 'detached' })
    await page.evaluate(() => {
      window.printTravel = []
      const watch = new MutationObserver((records) => {
        for (const record of records) {
          for (const item of record.addedNodes) {
            if (item instanceof HTMLCanvasElement && item.matches('.lift-print'))
              window.printTravel.push('open')
            if (item instanceof HTMLDivElement && item.matches('.print-return'))
              window.printTravel.push('back')
          }
        }
      })
      watch.observe(document.body, { subtree: true, childList: true })
    })
    const travel = () => page.evaluate(() => window.printTravel)
    const settle = async () => {
      await view.waitFor({ state: 'detached' })
      await get('.print-return,.lift-print').waitFor({ state: 'detached' })
    }
    const anchor = await print.boundingBox()
    await print.click()
    await view.waitFor()
    await get('.lift-print').waitFor({ state: 'detached' })
    await page.goBack()
    await settle()
    assert.deepEqual(await travel(), ['open', 'back'])
    const restored = await print.boundingBox()
    assert(Math.abs(anchor.x - restored.x) < 8 && Math.abs(anchor.y - restored.y) < 8)
    await print.click()
    await view.waitFor()
    const first = await view.getAttribute('data-print-id')
    await page.keyboard.press('ArrowRight')
    assert.notEqual(await view.getAttribute('data-print-id'), first)
    assert.equal(await page.locator('.lift-print').count(), 0)
    await page.keyboard.press('Escape')
    await settle()
    assert.deepEqual(await travel(), ['open', 'back', 'open'])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await print.click()
    await view.waitFor()
    await page.goBack()
    await settle()
    assert.deepEqual(await travel(), ['open', 'back', 'open'])
    await page.close()
    console.log('Print continuity, interrupted travel, reduced motion and browser Back passed')
  }
  {
    const { page, get, goto } = await studio(390, 844, 'mixed')
    const photos = (selector = '.pair-bed [data-roll]') =>
      page
        .locator(selector + ' img[data-print-source]')
        .evaluateAll((list) => list.map((img) => img.dataset.printSource))
    await goto('', '.hero[data-phase="ready"]')
    await get('.duet').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await get('.duet-steps button:last-child').click()
    await get('.counterturn').click()
    const prints = await photos('.duet .present')
    assert.equal(prints.length, 2)
    const y = await page.evaluate(() => scrollY)
    await get('.duet-enter').click()
    await get('.negative[data-selected] button').waitFor()
    assert.deepEqual(await photos(), prints)
    assert.equal(await get('.pair-return').getAttribute('href'), '#/')
    assert.equal(await page.locator('.pair-actions select').count(), 0)
    const box = await get('.negative[data-selected] button').boundingBox()
    const session = await page.context().newCDPSession(page)
    for (let i = 0; i < 7; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: box.x + box.width * 0.7 - i * 16, y: box.y + box.height * 0.48 }],
      })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForFunction(
      (id) =>
        document.querySelector('.pair-bed [data-roll] img[data-print-source]')?.dataset.printSource !== id,
      prints[0],
    )
    const moved = await photos()
    assert.equal(moved[1], prints[1])
    assert.equal(await page.locator('.pv').count(), 0)
    await get('.table-channel:last-child .negative[data-selected] button').focus()
    await page.keyboard.press('ArrowRight')
    const chosen = await photos()
    assert.equal(chosen[0], moved[0])
    assert.notEqual(chosen[1], moved[1])
    await get('.pair-mount').click()
    await get('.double-print').waitFor()
    assert.deepEqual(await photos(), chosen)
    await get('.pair-shuffle').click()
    const next = await photos()
    assert.notEqual(next[0], chosen[0])
    assert.equal(next[1], moved[1])
    await page.setViewportSize({ width: 844, height: 390 })
    await page.reload()
    await get('.double-print').waitFor()
    assert.deepEqual(await photos(), next)
    await get('.double-print button').click()
    await get('.pv').waitFor()
    assert.equal(await get('.pv').getAttribute('data-print-id'), next[0])
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await get('.pair-mount').click()
    await get('.negative[data-selected] button').waitFor()
    assert.deepEqual(await photos(), next)
    await page.setViewportSize({ width: 390, height: 844 })
    await get('.pair-return').click()
    await get('.duet-enter').waitFor()
    await page.waitForFunction((old) => Math.abs(scrollY - old) < 6, y)
    assert.deepEqual(await photos('.duet .present'), prints)
    await get('.duet-steps a').click()
    await get('.day-duet').click()
    await get('.pair-actions a').click()
    await get('.ar-day-head').waitFor()
    await page.goBack()
    await get('.duet-enter').waitFor()
    await goto('dates/2025-12-11/duet', '.ar-day-head')
    assert.equal(await page.locator('.day-duet,.pair-table').count(), 0)
    await page.close()
    console.log(
      'Two lenses, independent films, joint print, rotation, refresh, day fallback and return passed',
    )
  }
  {
    const { page, get, goto } = await studio(390, 844, 'delayed')
    const hold = Promise.withResolvers()
    const micro = []
    page.on('request', (request) => {
      if (request.url().endsWith('?ambient')) micro.push(request.url())
    })
    await page.route('**/photos/h2*.webp', async (route) => {
      await hold.promise
      if (route.request().url().includes('-t.')) await route.abort()
      else await route.continue()
    })
    await goto('teacher', '.hung-print[aria-current]')
    await get('.hung-print[aria-current] .latent-print').waitFor()
    await page.waitForFunction(() =>
      performance.getEntriesByType('resource').some((e) => e.name.endsWith('?ambient')),
    )
    assert.equal(micro.length, 1)
    hold.resolve()
    await get('.hung-print[aria-current] .print-detail.ready').waitFor()
    await get('.latent-print').waitFor({ state: 'detached' })
    // No optional exposure on metered connections. A broken large file must
    // leave its proof visible, while two broken files get a legible fallback.
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } }),
    )
    await page.route('**/photos/k1.webp', (route) => route.abort())
    await page.route('**/photos/k4*.webp', (route) => route.abort())
    await page.reload()
    await goto('kids', '.line-print[aria-current]')
    await page.waitForFunction(
      () => document.querySelector('.line-print[aria-current] img')?.naturalWidth > 0,
    )
    await page.keyboard.press('ArrowRight')
    await get('.line-print[aria-current] .latent-print[data-lost]').waitFor()
    await page.keyboard.press('ArrowLeft')
    await get('.line-print[aria-current] img[data-print-source="k1"]').waitFor()
    assert.equal(micro.length, 1)
    await page.close()
    console.log('Latent print, slow files, alternate resolutions, two failures and metered mode passed')
  }
  {
    const { page, get, goto } = await studio(390, 844, 'mixed', 'no-preference')
    const switchTo = async (path, selector) => {
      await get('main .scene-links a[href="#/' + path + '"]').click()
      await get('main ' + selector).waitFor()
    }
    const settled = async () =>
      page.waitForFunction(
        () => !document.documentElement.dataset.match && !document.documentElement.dataset.exposure,
      )
    const current = (selector) =>
      get('main ' + selector + ' img[data-print-source]').getAttribute('data-print-source')
    await goto('kids/wall', '.wall-map')
    // Move well away from the first print, then switch without inspecting a
    // frame. Use a map point within the middle row of this particular fixture.
    const map = await get('.wall-map').boundingBox()
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.49)
    await page.waitForFunction(() => !document.querySelector('.wall img[data-print-source="test-5"]'))
    const chosen = await page.evaluate(() => {
      const rect = document.querySelector('.wall').getBoundingClientRect()
      const x = rect.left + rect.width / 2,
        y = rect.top + rect.height / 2
      return Array.from(document.querySelectorAll('.wall img[data-print-source]'), (img) => {
        const r = img.getBoundingClientRect()
        return {
          id: img.dataset.printSource,
          d: Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)),
        }
      }).sort((a, b) => a.d - b.d)[0].id
    })
    await switchTo('kids/colors', '.picker img')
    assert.equal(await current('.picker'), chosen)
    await settled()
    await switchTo('kids/index', '.contact button[aria-current]')
    assert.equal(await current('.contact button[aria-current]'), chosen)
    await settled()
    const sheet = get('.index-viewport')
    await sheet.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await page.waitForFunction(() => !document.querySelector('.contact button[aria-current]'))
    const finalRows = await page
      .locator('main .contact img')
      .evaluateAll((rows) => rows.map((el) => el.dataset.printSource))
    await switchTo('kids', '.line-print[aria-current]')
    const chosenAgain = await current('.line-print[aria-current]')
    assert.ok(finalRows.includes(chosenAgain))
    await settled()
    await goto('teacher', '.hung-print[aria-current]')
    await page.waitForFunction(() => document.querySelector('.hung-print[aria-current] img')?.naturalWidth)
    await switchTo('teacher/spreads', '.spreads')
    await get('.travelling-print').waitFor()
    assert.equal(await page.locator('main img[data-match]').count(), 1)
    await switchTo('teacher/single', '.rail')
    await page.keyboard.press('ArrowRight')
    await settled()
    assert.equal(await page.locator('.previous-room,.travelling-print,img[data-match]').count(), 0)
    assert.equal(await current('.exposure[tabindex="0"]'), 'test-1')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await switchTo('teacher', '.hung-print[aria-current]')
    assert.equal(await current('.hung-print[aria-current]'), 'test-1')
    assert.equal(await page.locator('.travelling-print').count(), 0)
    await page.close()
    console.log(
      'Carried prints, canvas location, visible overview rows, interrupted travel and reduced motion passed',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
