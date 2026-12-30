// Sound, source tags and all magenta frames must stay outside every local export.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { accepted } from './film-endpoint.mjs'
import { chromium, webkit, firefox } from 'playwright'

const engine = process.env.PLANE_BROWSER || 'chromium'
const folder = mkdtempSync(join(tmpdir(), 'childhood-splice-'))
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
const marker = 'synthetic-original'
const warm = join(folder, 'red.mp4')
const blue = join(folder, 'blue.mp4')
const green = join(folder, 'green.webm')
const leaf = join(folder, 'leaf.png')
const wrong = join(folder, 'bad.mp4')
function sample(path, size, color, start, end) {
  // The selected span is a single solid colour in each recording, with
  // magenta immediately outside. Add sound and a disallowed source tag.
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'color=c=0xff00ff:s=' + size + ':r=24:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=330:duration=4',
    '-vf',
    'drawbox=x=0:y=0:w=iw:h=ih:t=fill:color=' + color + ":enable='between(n," + start + ',' + end + ")'",
    '-c:v',
    path.endsWith('.mp4') ? 'libx264' : 'libvpx',
    '-threads',
    '2',
    '-g',
    '48',
    '-metadata',
    'title=' + marker,
    path,
  )
}
async function inspect(path, blend, width, height, mixed) {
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
  assert.deepEqual([streams[0].width, streams[0].height], [width, height])
  const count = mixed ? 108 : blend ? 72 : 96
  assert(Math.abs(Number(format.duration) - count / 24) < 0.05)
  const bytes = readFileSync(path)
  assert(!bytes.includes(marker))
  assert(bytes.length > 1000 && bytes.length < 15 * 1024 * 1024)
  const images = ffmpeg(
    '-i',
    path,
    '-vf',
    'scale=64:36',
    '-pix_fmt',
    'rgb24',
    '-fps_mode',
    'passthrough',
    '-f',
    'rawvideo',
    '-',
  )
  const unit = 64 * 36 * 3
  assert.equal(images.length / unit, count)
  const color = (i, x) => [...images.subarray(unit * i + 3 * (64 * 18 + x), unit * i + 3 * (64 * 18 + x + 1))]

  const colors = [
    [238, 79, 32],
    [25, 121, 228],
  ]
  if (mixed) colors.splice(1, 0, [57, 194, 89])
  for (let i = 0; i < count; i++) {
    const length = count / colors.length
    const part = Math.floor(i / length)
    const p = blend ? Math.max(0, ((i % length) - 24) / 12) : 0
    const fraction = p * p * (3 - 2 * p)
    const next = colors[(part + 1) % colors.length]
    const target = colors[part].map((v, c) => v + (next[c] - v) * fraction)

    const pixel = color(i, 32)
    assert(
      pixel.every((v, c) => Math.abs(v - target[c]) <= 22),
      'Outside trim or inaccurate join. Frame ' + i + ' has ' + pixel + ' expected ' + target.map(Math.round),
    )
    if (part === colors.length - 1 && !fraction) assert(color(i, 4)[2] > 68, 'missing portrait side light')
  }

  if (mixed) {
    // The white line at four fifths of the print should move right
    // between the first and last clear green frames as we push in.
    const line = (i) => {
      let total = 0,
        weight = 0
      for (let x = 40; x < 60; x++) {
        const bright = Math.max(0, color(i, x)[0] - 85)
        total += bright * x
        weight += bright
      }
      assert(weight > 80)
      return total / weight
    }
    assert(line(59) - line(36) > 0.55, 'the still frame did not push in')
  }
  await accepted(bytes, path.endsWith('.mp4') ? 'video/mp4' : 'video/webm')
  console.log(
    [width, height].join('×'),
    count,
    'frames verified, no sound or source tags, server validation passed',
  )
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
      if (u.includes('/src/splice/')) requests.push(new URL(u).pathname)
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
      // Reproduce a local player that rejects a valid MP4 while the
      // browser's own frame decoder can still read it.
      if (window.rejectNext && blob instanceof File && blob.type === 'video/mp4') {
        window.rejectNext = false
        blob = new Blob(['unreadable'], { type: 'video/mp4' })
      }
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
        path: join(process.env.CHECK_ART, 'splice-' + engine + '-' + width + '-' + name + '.jpg'),
        quality: 95,
      })
  }
  const l = (s) => p.locator(s)
  const editor = l('dialog.splice')
  const studio = l('dialog.film-studio')
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const act = async (target) => (mobile ? target.tap() : target.click())
  const choose = async (...files) => editor.locator('input[type=file]').setInputFiles(files)
  const note = (s) => editor.locator('[role=status]').filter({ hasText: s }).waitFor()
  const shots = editor.locator('[data-frame]')
  const current = editor.locator('[data-frame][aria-current=true]')
  const frame = editor.locator('.mt-lightbox canvas')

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
  await l('.film-join:enabled').waitFor()
  assert(requests.every((u) => u.endsWith('/Entry.tsx')))
  assert.equal(requests.length, 0)
  if (!mobile) {
    await p.evaluate(() => {
      window.rejectNext = true
    })
    await studio.locator('input[type=file]').setInputFiles([warm, blue])
  } else {
    await act(btn('拼接视频'))
    await editor.waitFor()
    await screen('empty')
    await fit()
    await choose(warm, wrong)
    await note('均未加入')
    assert.equal(await shots.count(), 0)
    await clean()
    await choose(warm, blue)
  }
  await shots
    .nth(1)
    .waitFor({ timeout: 26000 })
    .catch(async (e) => {
      console.log(await editor.innerText())
      throw e
    })
  if (!mobile) {
    assert(requests.some((name) => name.endsWith('accurate.ts')))
    await btn('暂停短片预览').waitFor()
    await act(btn('暂停短片预览'))
  }
  await act(shots.first())
  await p.waitForFunction(() => document.querySelectorAll('.splice .film-cells [data-ready]').length === 8)
  await screen('opened')
  await fit()
  const field = (side) => editor.getByLabel(side + '秒数')
  const set = async (side, t) => {
    const el = field(side)
    await el.fill(String(t))
    await el.press('Enter')
    await el.blur()
    assert.equal(+(await el.inputValue()), t)
  }
  const head = editor.getByRole('slider', { name: '片段起点' })
  await head.press('ArrowRight')
  assert.equal(await field('开始').inputValue(), '0.1')
  await act(btn('撤销选段'))
  assert.equal(await field('开始').inputValue(), '0.0')
  await set('开始', 0.5)
  await set('结束', 2.5)
  const poster = async (warm) =>
    p.waitForFunction((wantWarm) => {
      const el = document.querySelector('.splice [data-frame="0"] canvas')
      const [r, , b] = el.getContext('2d').getImageData(76, 56, 1, 1).data
      return r > 200 && (wantWarm ? b < 80 : b > 190)
    }, warm)
  await poster(true)
  await set('开始', 2.8)
  assert.equal(await field('结束').inputValue(), '4.0')
  await poster(false)
  await act(btn('撤销选段'))
  assert.equal(await field('开始').inputValue(), '0.5')
  await poster(true)
  await act(shots.nth(1))
  await set('结束', 2)
  await act(btn('铺满'))
  await zoom.press('End')
  assert.equal(await zoom.inputValue(), '1.8')
  await frame.press('Shift+ArrowDown')
  await act(btn('恢复居中取景'))
  assert.equal(await zoom.inputValue(), '1')
  await act(btn('全幅'))
  await act(btn('前移'))
  assert.equal(await current.getAttribute('data-frame'), '0')
  await act(btn('撤销调序'))
  assert.equal(await current.getAttribute('data-frame'), '1')
  await act(btn('移出当前视频'))
  assert.equal(await shots.count(), 1)
  await act(btn('撤销移出'))
  assert.equal(await shots.count(), 2)
  assert.equal(await field('结束').inputValue(), '2.0')
  await act(btn('放大短片预览'))

  await btn('收起大画面').waitFor()
  await p.goBack()
  await btn('放大短片预览').waitFor()
  await fit()

  const still = async (i) => {
    await act(shots.nth(i))
    const active = (name) => btn(name).getAttribute('aria-pressed')
    assert.equal(await active(mobile ? '静止' : '推近'), 'true')
    assert.equal(await field('停留').inputValue(), '3.5')
    const seconds = editor.getByRole('slider', { name: '照片停留时间' })
    await seconds.press('ArrowRight')
    await seconds.press('ArrowRight')
    assert.equal(await field('停留').inputValue(), '3.7')
    await act(btn('撤销停留时间'))
    assert.equal(await field('停留').inputValue(), '3.6')
    await act(btn('撤销停留时间'))
    assert.equal(await field('停留').inputValue(), '3.5')
    await set('停留', 2)
    await act(btn('拉远'))
    await act(btn('撤销运镜'))
    assert.equal(await active(mobile ? '静止' : '推近'), 'true')
    await act(btn('重做运镜'))
    assert.equal(await active('拉远'), 'true')
    await act(btn('推近'))
    await act(btn('铺满'))
    await zoom.press('End')
    await frame.press('ArrowRight')
    await fit()
    if (unsupported)
      assert(await editor.locator('.mt-work').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
    await screen('still')
    await act(btn('全幅'))
    assert.equal(await active('推近'), 'true')
    assert.equal(await field('停留').inputValue(), '2.0')
  }
  if (unsupported) {
    await choose(leaf)
    await shots.nth(2).waitFor()
    await still(2)
    assert(await create.isDisabled())
    await note('只能预览')
    await act(btn('调成片'))
    await act(btn('方形'))
    await act(btn('调片段'))
    await p.setViewportSize({ width: 568, height: 320 })
    await fit()
    await act(btn('调成片'))
    await fit()
    await p.keyboard.press('Escape')
    await act(btn('继续编辑'))
    await p.keyboard.press('Escape')
    await act(btn('丢弃并退出'))
    await clean()
    assert.deepEqual(errors, [])
    return
  }
  await choose(green)
  await shots.nth(2).waitFor()
  await act(btn('撤销添加'))
  assert.equal(await shots.count(), 2)
  await choose(...Array(7).fill(warm))
  await note('最多 8 段')
  assert.equal(await shots.count(), 2)
  const blend = editor.locator('.mt-quality input').first()
  const compact = editor.locator('.mt-quality input').last()
  await act(compact)
  await p.waitForFunction(() => document.querySelector('.splice .mt-clock input').max === '3')
  await act(btn('试看首尾衔接'))
  await p.waitForFunction(() => +document.querySelector('.splice .mt-clock input').value < 1)
  await act(btn('暂停短片预览'))
  await act(shots.first())
  await act(create)
  await act(btn('停止生成'))
  await note('已停止生成')
  assert.equal(await give.count(), 0)
  assert.equal(await shots.count(), 2)
  await act(create)
  await btn('停止生成').waitFor()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await note('离开前台')
  const produce = async (smooth, mixed = false) => {
    await act(create)
    await give.waitFor({ timeout: 40000 }).catch(async (e) => {
      console.log(await l('.mt-foot').innerText())
      throw e
    })
    const event = p.waitForEvent('download')
    await editor.locator('a[download]').click()
    const file = await event
    const path = join(folder, file.suggestedFilename())
    await file.saveAs(path)
    await inspect(path, smooth, 960, 540, mixed)
  }
  if (!mobile) {
    await act(blend)
    await produce(false)
    await act(blend)
    await give.waitFor({ state: 'detached' })
  }
  await produce(true)
  await screen('done')
  await act(give)
  await editor.waitFor({ state: 'detached' })
  await btn('保存草稿').waitFor()
  await studio.getByText(/已去掉声音/).waitFor()
  assert.deepEqual(await storage(), [0, 0])
  const href = await studio.locator('.film-meta a').getAttribute('href')
  // Dropping another batch on a finished preview must never silently
  // replace the current movie with the first of the new files.
  await studio
    .locator('.film-workspace > div')
    .first()
    .evaluate((target) => {
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      const file = (id) => new File(['test'], id, { type: 'video/mp4' })
      Object.defineProperty(drop, 'dataTransfer', { value: { files: [file('a.mp4'), file('b.mp4')] } })
      target.dispatchEvent(drop)
    })
  await studio.getByText(/当前选片已保留/).waitFor()
  assert.equal(await studio.locator('.film-meta a').getAttribute('href'), href)
  assert.equal(await editor.count(), 0)
  await act(btn('调整片段'))
  await give.waitFor()
  assert.equal(await shots.count(), 2)
  await act(shots.first())
  assert.equal(await field('开始').inputValue(), '0.5')
  await act(btn('后移'))
  await act(btn('关闭拼接视频'))
  await act(btn('返回试播'))
  assert.equal(await studio.locator('.film-meta a').getAttribute('href'), href)
  await act(btn('调整片段'))
  assert.equal(await current.getAttribute('data-frame'), '1')
  await act(btn('撤销调序'))
  assert.equal(await current.getAttribute('data-frame'), '0')
  await act(btn('关闭拼接视频'))
  await act(btn('返回试播'))
  await act(btn('保存草稿'))
  await studio.getByText('草稿已保存，确认发布后生效。').waitFor()
  const [bytes, live] = await storage()
  assert(bytes > 1000 && live === 0)
  assert.equal(await btn('调整片段').count(), 0)
  await act(btn('拼接视频'))
  await editor.locator('.mt-open').waitFor()
  assert.equal(await shots.count(), 0)
  if (mobile) await choose(warm, leaf, blue)
  else {
    await act(btn('关闭拼接视频'))
    const picker = studio.locator('input[type=file]')
    assert.match(await picker.getAttribute('accept'), /image\/png/)
    await picker.setInputFiles([warm, leaf, blue])
  }
  await shots.nth(2).waitFor({ timeout: 26000 })
  await act(shots.first())
  await set('开始', 0.5)
  await set('结束', 2.5)
  await act(shots.nth(2))
  await set('结束', 2)
  await still(1)
  assert(await editor.locator('.mt-frames').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await choose(leaf, wrong)
  await note('均未加入')
  assert.equal(await shots.count(), 3)
  assert.equal(await editor.locator('.sp-print').count(), 1)
  await act(compact)
  assert.equal(await slider.getAttribute('max'), '4.5')
  await act(btn('播放短片预览'))
  await p.waitForFunction(() => {
    const el = document.querySelector('.splice .mt-lightbox canvas')
    const [r, g, b] = el.getContext('2d').getImageData(el.width / 2, el.height / 2, 1, 1).data
    return r < 95 && g > 160 && b < 120
  })
  await act(btn('暂停短片预览'))
  await produce(true, true)
  await act(btn('关闭拼接视频'))
  await act(btn('丢弃并退出'))
  assert.deepEqual(await storage(), [bytes, 0])

  // A single photo from the general picker opens the local editor.
  // It must never replace the saved video or fall through as an upload.
  await studio.locator('input[type=file]').setInputFiles(leaf)
  await editor.locator('.sp-still').waitFor()
  await act(btn('移出当前照片'))
  assert.equal(await shots.count(), 0)
  await act(btn('撤销移出'))
  assert.equal(await shots.count(), 1)
  await act(btn('关闭拼接视频'))
  await act(btn('丢弃并退出'))
  assert.deepEqual(await storage(), [bytes, 0])
  await act(studio.getByRole('button', { name: '关闭', exact: true }))
  await clean()
  assert.deepEqual(errors, [])
  await p.close()
}
try {
  sample(warm, '512x288', '0xee4f20', 12, 59)
  sample(blue, '288x512', '0x1979e4', 0, 47)
  sample(green, '320x320', '0x39c259', 0, 47)
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'color=c=0x39c259:s=960x540,drawbox=x=744:y=0:w=48:h=ih:t=fill:color=white',
    '-frames:v',
    '1',
    '-threads',
    '1',
    leaf,
  )
  writeFileSync(wrong, 'invalid mp4')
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
