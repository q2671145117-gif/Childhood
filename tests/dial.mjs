// The carousel must not project a photo until the visitor chooses it.
// All source files are fixtures. External requests are blocked.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium, firefox, webkit } from 'playwright'
const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: 'node_modules/.vite-dial-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'carousel-long-roll',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            code +
            `
      for(let i=0;i<750;i++){
        const original=seed[i%20]
        seed.push({...original,id:'slide-'+i,title:'样片 '+(i+1),src:original.src+'?detail='+i,thumb:original.thumb+'?proof='+i})
      }
    `
          )
      },
    },
  ],
})
const errors = []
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
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ]) {
    const phone = width < 600
    const p = await browser.newPage({
      viewport: { width, height },
      locale: 'zh-CN',
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(15000)
    const images = []
    let reject = -1
    await p.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (!url.href.startsWith(base)) return r.abort()
      if (url.searchParams.get('proof') === String(reject)) return r.abort()
      return r.continue()
    })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (r.resourceType() === 'image' && new URL(r.url()).pathname.includes('/photos/'))
        images.push(new URL(r.url()).search)
    })
    await p.addInitScript((metered) => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { saveData: metered, effectiveType: '4g', rtt: 50, downlink: 10 },
      })
    }, width === 320)
    const q = (s) => p.locator(s)
    const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
    const dial = q('.dial-room[open]'),
      entry = q('.slide-dial-key'),
      wheel = q('.dial-rotor')
    const number = dial.locator('input[type=text]')
    const rail = dial.locator('input[type=range]')
    const accepted = dial.locator('.dial-take')
    const check = async (n) => {
      await p.waitForFunction(
        (v) => document.querySelector('.dial-rotor')?.getAttribute('aria-valuenow') === String(v),
        n,
      )
      assert.equal(await number.inputValue(), String(n))
      assert.equal(await rail.inputValue(), String(n))
      assert.equal(Number(await q('.dial-detent[data-now] b').textContent()), n)
    }
    const layout = async () => {
      await p.waitForTimeout(540)
      const sizes = await dial.evaluate((d) => {
        const r = (n) => d.querySelector(n).getBoundingClientRect()
        return [
          d.scrollWidth - d.clientWidth,
          d.scrollHeight - d.clientHeight,
          Math.floor(r('.dial-choices').bottom - innerHeight),
          r('.dial-heading').top,
          r('.dial-take').height,
        ]
      })
      assert(
        sizes[0] <= 1 && sizes[1] <= 1 && sizes[2] <= 0 && sizes[3] >= 0 && sizes[4] >= 43,
        JSON.stringify(sizes),
      )
    }
    const exit = async () => {
      await dial.waitFor({ state: 'detached' })
      await p.waitForFunction(() => !history.state?.slideDial)
      assert.equal(new URL(p.url()).hash, '#/screening')
    }
    const snapshot = () =>
      p.evaluate(async () => {
        const { tray } = await import('/src/selection.ts')
        return [tray.read(), tray.position()]
      })
    const current = (n) =>
      q('.projected-slide[data-visible=true] img[data-print-source="slide-' + (n - 1) + '"]').waitFor()
    await p.goto(base + '#/screening')
    await q('.bill-project').waitFor()
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.toggle('slide-0')
    })
    await current(1)
    await p.keyboard.press('j')
    assert.equal(await entry.count(), 0)
    assert.equal(await dial.count(), 0)
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.batch(
        Array.from({ length: 750 }, (_, i) => 'slide-' + i),
        'add',
      )
    })
    await entry.waitFor()
    await p.evaluate(() => document.fonts.ready)
    await button('开始放映').click()
    await button('暂停放映').waitFor()
    await p.keyboard.press('j')
    await dial.waitFor()
    await layout()
    await check(1)
    assert.equal((await snapshot())[0].length, 750)
    const [ids] = await snapshot()
    assert(await wheel.evaluate((n) => n === document.activeElement))
    await q('.glass-key canvas[data-lit]').waitFor()
    const settled = images.length
    await p.keyboard.press('PageUp')
    await check(13)
    await p.keyboard.press('PageDown')
    await check(1)
    await p.keyboard.press('ArrowRight')
    await check(2)
    await p.keyboard.press('ArrowLeft')
    await check(1)
    await p.keyboard.press('End')
    await check(750)
    await p.keyboard.press('ArrowRight')
    await check(1)
    await p.goBack()
    await exit()
    await button('开始放映').waitFor()
    assert.deepEqual(await snapshot(), [ids, ids[0]])
    await p.goForward()
    await dial.waitFor()
    await check(1)
    await p.keyboard.press('Escape')
    await exit()
    assert.equal(
      images.slice(settled).filter((u) => u.includes('detail=') && !['?detail=1', '?detail=0'].includes(u))
        .length,
      0,
    )
    assert.deepEqual(await snapshot(), [ids, ids[0]])
    await entry.click()
    await dial.waitFor()
    await layout()
    console.log(engine, width, 'history | focus | keyboard | pause')
    const plate = await wheel.boundingBox()
    const at = (deg) => {
      const a = (deg * Math.PI) / 180
      return {
        x: plate.x + plate.width * (0.5 + 0.39 * Math.sin(a)),
        y: plate.y + plate.height * (0.5 - 0.39 * Math.cos(a)),
      }
    }
    const click = async (deg) => {
      const { x, y } = at(deg)
      await p.mouse.click(x, y)
    }
    const point = async (deg) => {
      const { x, y } = at(deg)
      await p.mouse.move(x, y)
    }
    // Clockwise tap, a tap just before south, then drag across the north seam.
    await click(90)
    await check(4)
    await p.waitForTimeout(470)
    await click(178)
    await check(748)
    await p.keyboard.press('Home')
    await check(1)
    await p.waitForTimeout(475)
    const arc = [33, 22, 11, 3, -12, -23, -33, -45, -57]
    if (phone && engine === 'chromium') {
      const client = await p.context().newCDPSession(p)
      for (const [i, a] of arc.entries()) {
        await client.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [at(a)],
        })
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await client.detach()
    } else {
      await point(arc[0])
      await p.mouse.down()
      for (const a of arc.slice(1)) await point(a)
      await p.mouse.up()
    }
    await check(4)
    await p.waitForTimeout(450)
    await point(33)
    await p.mouse.down()
    await point(-27)
    await check(6)
    await p.evaluate(() => window.dispatchEvent(new Event('resize')))
    await p.mouse.up()
    await check(4)
    assert.deepEqual(await snapshot(), [ids, ids[0]])
    await button('往后拨一张').click()
    await check(5)
    await button('往前拨一张').click()
    await check(4)
    if (phone) {
      await p.setViewportSize({ width: height, height: width })
      await layout()
      await check(4)
      await p.setViewportSize({ width, height })
      await layout()
    }
    await wheel.focus()
    await p.keyboard.press('Home')
    await check(1)
    const before = images.length
    for (const value of ['', '-1', '4.1', '1e2', '0', '751']) {
      await number.fill(value)
      assert(await accepted.isDisabled())
      assert(await dial.locator('.dial-play').isDisabled())
      assert.equal(await number.getAttribute('aria-invalid'), 'true')
      await number.press('Enter')
      assert(await dial.isVisible())
    }
    console.log(engine, width, 'tap | seam | drag | interrupted contact | input limits')
    // Slider can travel across the entire show with no new files in transit.
    const slider = await rail.boundingBox()
    const slide = (frac) => p.mouse.move(slider.x + slider.width * frac, slider.y + slider.height * 0.5)
    await slide(0.1)
    await p.mouse.down()
    await slide(0.5)
    await p.waitForTimeout(560)
    await slide(0.92)
    await p.waitForTimeout(555)
    assert.equal(images.length, before)
    await p.mouse.up()
    await number.fill('４７０')
    await check(470)
    await p.waitForTimeout(720)
    if (width === 320) {
      assert.equal(images.length, before)
      await button(/看小样/).click()
    }
    await q('.glass-key img[data-lit]').waitFor()
    assert.deepEqual(images.slice(before), ['?proof=469'])
    assert.deepEqual(await snapshot(), [ids, ids[0]])
    // A missing image stays local to this one stop. Retry, then project.
    reject = 470
    await number.fill('471')
    if (width === 320) await button(/看小样/).click()
    await button(/重试小样/).waitFor()
    reject = -1
    await button(/重试小样/).click()
    await q('.glass-key img[data-lit]').waitFor()
    await button('放到银幕上').click()
    await exit()
    await current(471)
    assert.deepEqual(await snapshot(), [ids, ids[470]])
    await button('开始放映').waitFor()
    await entry.click()
    await check(471)
    await number.fill('4')
    await number.press('Enter')
    await exit()
    await current(4)
    await button('开始放映').waitFor()
    await entry.click()
    await check(4)
    await button('往后拨一张').click()
    await check(5)
    await dial.locator('.dial-play').click()
    await exit()
    await current(5)
    await button('暂停放映').click()
    await entry.click()
    await check(5)
    await q('.glass-key canvas[data-lit]').waitFor()
    await p.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.toggle('slide-4')
    })
    await exit()
    assert(!(await snapshot())[0].includes('slide-4'))
    assert(!(await q('.glass-key').count()))
    console.log(engine, width, 'metered data | one settled proof | retry | still | play | withdrawal')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await app.close()
}
