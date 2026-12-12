import { chromium } from 'playwright'
import { preview } from 'vite'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = '/Childhood-in-Light-63/'
const server = await preview({ base, preview: { host: '127.0.0.1', port: 4193, strictPort: true } })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const errors = []
try {
  for (const width of [1440, 390]) {
    const mobile = width < 500
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(res.url())
    })
    const get = (sel) => page.locator(sel).first()
    const click = (sel) => get(sel).click()
    const button = (name) => page.getByRole('button', { name, exact: true }).click()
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
    await page.goto(start)
    await check('.hero')
    assert(
      await get('.frames .live img').evaluate(async (img) => {
        await img.decode()
        return img.naturalWidth > 800
      }),
    )
    await button('下一张封面')
    await click('.frame-info')
    await check('.pv')
    await page.keyboard.press('ArrowRight')
    assert.equal(await get('.pv-heading strong').innerText(), '雨天的小红帽')
    await page.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await jump('teacher')
    await check('.reel')
    await button('下一张作品')
    await click('.exposure:not([aria-hidden=true])')
    await check('.pv')
    await button('放大')
    await button('恢复原幅')
    await button('关闭')
    await jump('kids')
    await check('.wall')
    await get('.gallery-head select').selectOption('阿禾')
    await click('.instant')
    await check('dialog.pv')
    await page.keyboard.press('Escape')
    await button('全部作品')
    assert.equal(await page.locator('.contact button').count(), 3)
    await jump('dates')
    await check('.ar-stream')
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
    await check('.ar-journal')
    await click('.ar-pages button')
    await check('.pv')
    await button('关闭')
    await jump('future')
    await click('.envelope')
    await check('.letter')
    assert.match(await get('.letter').innerText(), /纸飞机/)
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
    await check('.ar-journal')
    assert.equal(await page.locator('.ar-pages article').count(), 2)
    await jump('future')
    await click('.envelope')
    assert.match(await get('.letter').innerText(), /一封测试信/)
    await page.close()
    console.log('Passed gallery, viewer, archives, administration and persistence at width', width)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
