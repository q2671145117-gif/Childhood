// Isolated gradient proofs. No real gallery, storage, secrets or web service.
// Checks both the interactive table and the decoded file, including its seam.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { accepted } from './film-endpoint.mjs'
import { chromium, webkit, firefox } from 'playwright'

const engine = process.env.PLANE_BROWSER || 'chromium'
const folder = mkdtempSync(join(tmpdir(), 'childhood-montage-'))
const site = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: join(folder, 'vite'),
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const ffmpeg = (...args) =>
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-v', 'error', '-threads', '1', ...args], {
    maxBuffer: 10 << 20,
  })
const marker = 'no-gallery-data'
const input = (n) => join(folder, marker + n + '.png')
const sample = (n, size, blue) => {
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'color=s=' + size + ',format=gbrp,geq=r=32+183*X/W:g=32+183*Y/H:b=' + blue,
    '-frames:v',
    '1',
    '-threads',
    '1',
    input(n),
  )
}
const wrong = join(folder, 'invalid.jpg')
function inspect(path, w, h, expected) {
  const { streams, format } = JSON.parse(
    execFileSync(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-show_format',
      '-of',
      'json',
      path,
    ]),
  )
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_type, 'video')
  assert.deepEqual([streams[0].width, streams[0].height], [w, h])
  assert(Math.abs(Number(format.duration) - 4) < 0.05)
  const bytes = readFileSync(path)
  assert(!bytes.includes(marker))
  assert(bytes.length > 1000 && bytes.length < 15 * 1024 * 1024)
  const image = ffmpeg(
    '-i',
    path,
    '-vf',
    'scale=90:90',
    '-pix_fmt',
    'rgb24',
    '-fps_mode',
    'passthrough',
    '-f',
    'rawvideo',
    '-',
  )
  const unit = 90 * 90 * 3
  assert.equal(image.length / unit, 96)
  const px = (frame) => [...image.subarray(unit * frame + 3 * 4095, unit * frame + 3 * 4095 + 3)]
  let diff = 0
  for (let i = 0; i < unit; i++) diff += Math.abs(image[i] - image[95 * unit + i])
  assert(diff / unit < 5, 'loop jumps at first frame ' + diff / unit)
  for (const [n, blue] of expected) {
    assert(Math.abs(px(n)[2] - blue) < 25, 'unexpected print ' + n + ' got ' + px(n) + ' expected ' + blue)
  }
  console.log(w + '×' + h, '96 frames, silent, seam Δ', (diff / unit).toFixed(2))
}

let browser, context
async function exercise(width) {
  const mobile = width < 700
  const unsupported = width === 320
  const size = { width, height: mobile ? (unsupported ? 568 : 844) : 900 }
  const options = {
    viewport: size,
    hasTouch: mobile,
    isMobile: mobile && engine !== 'firefox',
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  }
  // WebKit's private profile rejects File writes in IndexedDB. Use a
  // clean temporary profile for the positive save → publish → withdraw path.
  context =
    engine === 'webkit'
      ? await webkit.launchPersistentContext(join(folder, 'profile-' + width), options)
      : await browser.newContext(options)
  const p = await context.newPage()
  const root = site.resolvedUrls.local[0]
  p.setDefaultTimeout(15000)
  const errors = []
  const requests = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('**/*', (route) => {
    const u = route.request().url()
    if (u.startsWith(root) || u.startsWith('blob:') || u.startsWith('data:')) {
      if (u.includes('/src/montage/')) requests.push(new URL(u).pathname)
      return route.continue()
    }
    errors.push('external request')
    return route.abort()
  })
  await p.addInitScript((unsupported) => {
    if (unsupported) Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    const make = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL)
    window.testURLs = new Set()
    URL.createObjectURL = (blob) => {
      const uri = make(blob)
      if (/^(video|image)\//.test(blob.type)) window.testURLs.add(uri)
      return uri
    }
    URL.revokeObjectURL = (uri) => {
      window.testURLs.delete(uri)
      revoke(uri)
    }
  }, unsupported)
  const screen = async (name) => {
    if (process.env.CHECK_ART)
      await p.screenshot({
        path: join(process.env.CHECK_ART, 'montage-' + engine + '-' + width + '-' + name + '.jpg'),
        quality: 95,
      })
  }
  const l = (s) => p.locator(s)
  const editor = l('dialog.montage')
  const studio = l('dialog.film-studio')
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const act = async (target) => (mobile ? target.tap() : target.click())
  const choose = async (...files) => editor.locator('input[type=file]').setInputFiles(files)
  const note = (s) => editor.locator('[role=status]').filter({ hasText: s }).waitFor()
  const shots = editor.locator('[data-frame]')
  const current = editor.locator('[data-frame][aria-current=true]')
  const frame = editor.locator('.mt-lightbox canvas')
  const tell = async () =>
    frame.evaluate((el) => [...el.getContext('2d').getImageData(el.width / 2, el.height / 2, 1, 1).data])
  const slider = editor.locator('.mt-clock input')
  const zoom = editor.locator('.mt-lens input')
  const create = l('.mt-create')
  const give = l('.mt-deliver')
  const fit = async () => {
    assert(
      await editor.evaluate((d) => {
        const ok = (el) => el.scrollWidth <= el.clientWidth + 1
        const r = d.getBoundingClientRect()
        return (
          r.top >= -1 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1 &&
          [d, ...d.querySelectorAll('.mt-work,.mt-watch,.mt-lens,.mt-clock,.mt-edit,.mt-foot')].every(ok)
        )
      }),
    )
  }
  const clean = () => p.waitForFunction(() => window.testURLs.size === 0)
  const storage = () =>
    p.evaluate(async () => {
      const db = await (await import('/src/film.ts')).localFilmDB()
      try {
        const draft = await db.get('draft', 'film'),
          live = await db.get('live', 'film')
        return [draft?.clip?.file?.size || 0, live?.file?.size || 0]
      } finally {
        db.close()
      }
    })
  await p.goto(root + '#/admin')
  await btn('背景视频').click()
  await l('.film-make:enabled').waitFor()
  assert(requests.every((u) => u.endsWith('/Entry.tsx')))
  await act(l('.film-make'))
  await editor.waitFor()
  await screen('empty')
  await fit()
  await choose(input(1), wrong)
  await note('均未加入')
  assert.equal(await shots.count(), 0)
  await choose(...Array(9).fill(input(2)))
  await note('最多 8 张')
  assert.equal(await shots.count(), 0)
  await choose(input(1), input(2))
  await frame.waitFor()
  if (mobile) await btn('播放短片预览').waitFor()
  else await act(btn('暂停短片预览'))
  await fit()
  await screen('opening')
  await act(shots.first())
  assert((await tell())[2] < 70)
  await act(btn('满屏'))
  await act(btn('竖屏 9:16'))
  await screen('focus')
  await act(l('.mt-float'))
  await l('.montage[data-wide]').waitFor()
  await fit()
  const at = await frame.boundingBox()
  const x = at.x + at.width / 2,
    y = at.y + at.height / 2
  const drag = async (a, b) => {
    await p.mouse.move(a, y)
    await p.mouse.down()
    await p.mouse.move(b, y, { steps: 6 })
    await l('.mt-cross').waitFor()
    await p.mouse.up()
    await l('.mt-cross').waitFor({ state: 'detached' })
  }
  const first = await tell()
  await drag(x + at.width * 0.4, x - at.width * 0.4)
  assert((await tell())[0] > first[0] + 23)
  if (mobile && engine === 'chromium') {
    const cd = await p.context().newCDPSession(p)
    const touch = (type, r) =>
      cd.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: r
          ? [
              { x: x - r, y, id: 1 },
              { x: x + r, y, id: 2 },
            ]
          : [],
      })
    await touch('touchStart', 28)
    for (const r of [32, 36, 40, 46]) await touch('touchMove', r)
    await touch('touchEnd', 0)
    await p.waitForFunction(() => +document.querySelector('.mt-lens input').value > 1.35)
    await l('.mt-cross').waitFor({ state: 'detached' })
    await cd.detach()
  }
  await zoom.press('End')
  assert.equal(+(await zoom.inputValue()), 1.8)
  await act(shots.nth(1))
  assert.equal(+(await zoom.inputValue()), 1)
  await act(shots.nth(0))
  assert.equal(+(await zoom.inputValue()), 1.8)
  await screen('detail')
  if (mobile) {
    await p.setViewportSize({ width: size.height, height: size.width })
    await fit()
    await screen('landscape')
    await p.setViewportSize(size)
  }
  await p.goBack()
  await l('.montage:not([data-wide])').waitFor()
  assert.equal(+(await zoom.inputValue()), 1.8)
  await p.goForward()
  await l('.montage[data-wide]').waitFor()
  await p.keyboard.press('Escape')
  await l('.montage:not([data-wide])').waitFor()
  await act(btn('恢复居中取景'))
  assert.deepEqual(await tell(), first)
  await act(btn('撤销取景'))
  assert.equal(+(await zoom.inputValue()), 1.8)
  await p.keyboard.press('Control+Shift+z')
  assert.equal(+(await zoom.inputValue()), 1)
  await frame.press('Shift+ArrowLeft')
  assert((await tell())[0] > first[0])
  await p.keyboard.press('Control+z')
  assert.deepEqual(await tell(), first)
  if (unsupported) {
    assert(await create.isDisabled())
    await note('只能预览')
    await act(btn('移出当前照片'))
    await act(btn('移出当前照片'))
    assert.equal(await shots.count(), 0)
    await act(btn('撤销移出'))
    assert.equal(await shots.count(), 1)
    await fit()
    // Multiple physical keypresses must stay inside the discard prompt.
    for (let k = 0; k < 3; k++) {
      await p.keyboard.press('Escape')
      await btn('继续编辑').waitFor()
      await p.keyboard.press('Escape')
      await frame.waitFor()
      assert(await editor.evaluate((d) => d.open))
    }
    await act(btn('关闭照片成片'))
    await act(btn('丢弃并退出'))
    await editor.waitFor({ state: 'detached' })
    await clean()
    assert.deepEqual(await storage(), [0, 0])
    assert.deepEqual(errors, [])
    await p.close()
    return
  }
  await act(btn('后移'))
  assert.equal(await current.getAttribute('data-frame'), '1')
  await act(shots.first())
  assert((await tell())[2] > 180)
  await shots.first().press('Alt+ArrowRight')
  assert.equal(await current.getAttribute('data-frame'), '1')
  assert.equal(await p.locator(':focus').getAttribute('data-frame'), '1')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await current.getAttribute('data-frame'), '0')
  if (!mobile) {
    const [s, t] = await Promise.all([shots.first().boundingBox(), shots.nth(1).boundingBox()])
    await p.mouse.move(s.x + 10, s.y + 10)
    await p.mouse.down()
    await p.mouse.move(t.x + 24, t.y + 10, { steps: 8 })
    await p.mouse.up()
    assert.equal(await current.getAttribute('data-frame'), '1')
    await btn('撤销调序').click()
    assert.equal(await current.getAttribute('data-frame'), '0')
  }
  await choose(input(1), wrong)
  await note('均未加入')
  assert.equal(await shots.count(), 2)
  await choose(...Array(6).fill(input(1)))
  await shots.nth(7).waitFor()
  assert.equal(await editor.locator('.mt-more').count(), 0)
  if (mobile && engine === 'chromium') {
    const tape = editor.locator('.mt-frames')
    await act(shots.first())
    await tape.evaluate((el) => (el.scrollLeft = 0))
    const r = await tape.boundingBox()
    const cd = await p.context().newCDPSession(p)
    const point = (type, offset) =>
      cd.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: offset === undefined ? [] : [{ x: r.x + offset, y: r.y + r.height * 0.48, id: 1 }],
      })
    await point('touchStart', 26)
    await editor.locator('[data-from="true"]').waitFor({ timeout: 3000 })
    for (let k = 1; k <= 9; k++) await point('touchMove', 26 + ((r.width - 36) * k) / 9)
    await editor.locator('[data-to="true"][data-frame="7"]').waitFor({ timeout: 4000 })
    await point('touchEnd')
    assert.equal(await current.getAttribute('data-frame'), '7')
    await act(btn('撤销调序'))
    assert.equal(await current.getAttribute('data-frame'), '0')
    await point('touchStart', r.width - 26)
    for (let k = 1; k <= 8; k++) await point('touchMove', r.width - 26 - ((r.width - 52) * k) / 8)
    await point('touchEnd')
    await p.waitForFunction(() => document.querySelector('.mt-frames').scrollLeft > 50)
    assert.equal(await current.getAttribute('data-frame'), '0')
    await cd.detach()
  }
  await act(shots.nth(7))
  await act(btn('移出当前照片'))
  assert.equal(await shots.count(), 7)
  await act(btn('撤销移出'))
  assert.equal(await shots.count(), 8)
  await act(btn('撤销添加'))
  assert.equal(await shots.count(), 2)
  await act(shots.nth(0))
  await act(btn('全幅'))
  if (!mobile) await act(btn('横屏 16:9'))
  else await act(btn('方形 1:1'))
  await l('.mt-length input').press('Home')
  if (mobile) await l('.mt-quality input').check()
  await act(btn('试看首尾衔接'))
  await p.waitForFunction(() => +document.querySelector('.mt-clock input').value < 1.1)
  await act(btn('暂停短片预览'))
  await slider.press('Home')
  assert.equal(await slider.inputValue(), '0')
  await act(create)
  await btn('停止生成').waitFor()
  assert(await slider.isDisabled())
  await act(btn('停止生成'))
  await note('已停止生成')
  assert.equal(await give.count(), 0)
  assert.equal(await shots.count(), 2)
  await clean()
  await act(create)
  await btn('停止生成').waitFor()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  })
  await note('离开前台')
  assert.equal(await give.count(), 0)
  await clean()
  const produce = async (style, width, height, expected) => {
    await act(btn(style))
    await screen(style)
    await act(create)
    await give.waitFor({ timeout: 35000 }).catch(async (e) => {
      console.log(await l('.mt-foot').innerText())
      throw e
    })
    const link = editor.locator('a[download]')
    const uri = await link.getAttribute('href')
    await act(btn(style))
    assert.equal(await link.getAttribute('href'), uri, 'same style lost the render')
    const event = p.waitForEvent('download')
    await link.click()
    const file = await event
    const path = join(folder, file.suggestedFilename())
    await file.saveAs(path)
    inspect(path, width, height, expected)
    await accepted(readFileSync(path), path.endsWith('.mp4') ? 'video/mp4' : 'video/webm')
    await screen('download')
    return readFileSync(path).length
  }
  const expect = [
    [10, 34],
    [60, 211],
  ]
  if (!mobile) {
    await produce('全幅', 1280, 720, expect)
    await act(btn('满屏'))
    await give.waitFor({ state: 'detached' })
    await clean()
    await act(btn('竖屏 9:16'))
    await produce('满屏', 720, 1280, expect)
    await act(btn('横屏 16:9'))
    await clean()
  }
  let bytes = mobile ? await produce('相纸', 720, 720, expect) : await produce('相纸', 1280, 720, expect)
  await fit()
  const parkedAt = await slider.inputValue()
  assert.deepEqual(await storage(), [0, 0])
  await act(give)
  await editor.waitFor({ state: 'detached' })
  await studio.locator('.film-meta a').waitFor()
  await btn('保存草稿').waitFor()
  await studio.getByText(/已去掉声音/).waitFor()
  assert.equal(await studio.getByText(/会保留原声/).count(), 0)
  assert.equal(await studio.locator('video').evaluate((v) => Math.round(v.duration)), 4)
  assert.deepEqual(await storage(), [0, 0])
  await screen('preview')
  const adjust = btn('调整照片')
  const original = await studio.locator('.film-meta a').getAttribute('href')
  await act(adjust)
  await give.waitFor()
  assert.equal(await btn('相纸').getAttribute('aria-pressed'), 'true')
  assert.equal(await shots.count(), 2)
  assert.equal(await slider.inputValue(), parkedAt)
  await act(btn('胶卷'))
  await act(btn('关闭照片成片'))
  await act(btn('返回试播'))
  assert.equal(await studio.locator('.film-meta a').getAttribute('href'), original)
  await act(adjust)
  assert.equal(await btn('胶卷').getAttribute('aria-pressed'), 'true')
  await act(btn('撤销画面'))
  assert.equal(await btn('相纸').getAttribute('aria-pressed'), 'true')
  await act(btn('重做画面'))
  if (mobile) await act(btn('竖屏 9:16'))
  bytes = mobile ? await produce('胶卷', 540, 960, expect) : await produce('胶卷', 1280, 720, expect)
  await act(give)
  await p.waitForFunction((uri) => {
    const link = document.querySelector('dialog.film-studio .film-meta a')
    return link?.href && link.href !== uri
  }, original)
  assert.deepEqual(await storage(), [0, 0])
  assert.equal(await studio.locator('video').evaluate((v) => v.videoHeight), mobile ? 960 : 720)
  await act(adjust)
  await give.waitFor()
  await p.keyboard.press('Escape')
  await editor.waitFor({ state: 'detached' })
  if (mobile) {
    const savedUrl = await studio.locator('.film-meta a').getAttribute('href')
    await p.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name !== 'draft') return put.apply(this, args)
        IDBObjectStore.prototype.put = put
        throw new DOMException('blocked', 'QuotaExceededError')
      }
    })
    await act(btn('保存草稿'))
    await studio.getByRole('alert').filter({ hasText: '本机草稿未保存' }).waitFor()
    assert.deepEqual(await storage(), [0, 0])
    assert.equal(await studio.locator('.film-meta a').getAttribute('href'), savedUrl)
  }
  await act(btn('保存草稿'))
  await studio.getByText('草稿已保存，确认发布后生效。').waitFor()
  assert.deepEqual(await storage(), [bytes, 0])
  assert.equal(await adjust.count(), 0)
  await act(btn('照片成片'))
  await editor.locator('.mt-open').waitFor()
  assert.equal(await shots.count(), 0)
  await act(btn('关闭照片成片'))
  assert(await btn('发布背景').isDisabled())
  await studio.getByRole('checkbox').check()
  await act(btn('发布背景'))
  await studio.getByText('背景视频已发布。').waitFor()
  assert.deepEqual(await storage(), [bytes, bytes])
  await act(btn('撤回发布'))
  await studio.getByText(/已撤回/).waitFor()
  assert.deepEqual(await storage(), [bytes, 0])
  await act(studio.getByRole('button', { name: '关闭', exact: true }))
  await clean()
  assert.deepEqual(errors, [])
  await p.close()
}
try {
  writeFileSync(wrong, '<svg/>')
  sample(1, '920x540', 34)
  sample(2, '440x700', 211)
  await site.listen()
  if (engine !== 'webkit')
    browser = await { chromium, firefox }[engine].launch(
      engine === 'chromium'
        ? {
            executablePath:
              process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          }
        : {},
    )
  for (const width of [390, 1440, 320]) {
    console.log(engine, width)
    try {
      await exercise(width)
    } finally {
      await context?.close()
      context = undefined
    }
  }
} finally {
  await browser?.close()
  await site.close()
  rmSync(folder, { recursive: true, force: true })
}
