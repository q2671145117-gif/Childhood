// node tests/film-studio.mjs [--screenshots] · requires Chromium and ffmpeg.
// Generate only test shapes. Neither credentials nor media leave this browser.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const dir = mkdtempSync(join(tmpdir(), 'childhood-films-'))
const origin = 'https://film.example.invalid'
const config = {
  url: origin,
  key: 'sb_publishable_test_1234567890',
  archive: origin + '/functions/v1/archive',
}

function sample(duration) {
  const path = join(dir, 'sample-' + duration + '.webm')
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=' + (duration > 30 ? 1 : 8) + ':d=' + duration,
    '-threads',
    '1',
    '-c:v',
    'libvpx',
    '-deadline',
    'realtime',
    path,
  ])
  return path
}

async function exercise(browser, server, cloud, width, clips) {
  const mobile = width === 390
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 900 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(9000)
  const app = server.resolvedUrls.local[0]
  const errors = []
  if (mobile) await page.addInitScript(() => Object.defineProperty(AbortSignal, 'any', { value: undefined }))
  const uploaded = new Map()
  let offline = false
  let slowRead
  let staleReply = false
  let reads = 0
  let previews = 0
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '3g', saveData: true, downlink: 0.8 },
    }),
  )
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
  let state = { version: crypto.randomUUID(), draft: null, live: null }
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(
    ({ cloud, host }) => {
      window.urls = new Set()
      const create = URL.createObjectURL.bind(URL)
      const revoke = URL.revokeObjectURL.bind(URL)
      URL.createObjectURL = (blob) => {
        const url = create(blob)
        if (blob.type.startsWith('video/')) window.urls.add(url)
        return url
      }
      URL.revokeObjectURL = (url) => {
        window.urls.delete(url)
        revoke(url)
      }
      if (cloud)
        sessionStorage.setItem(
          'childhood-studio-v2:' + host,
          JSON.stringify({
            access_token: 'mock-admin',
            refresh_token: 'mock-refresh',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            user: { id: 'test-only' },
          }),
        )
    },
    { cloud, host: new URL(origin).host },
  )
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.url().startsWith(app)) return route.continue()
    const url = new URL(req.url())
    const path = url.pathname
    const reply = (json, status = 200) => route.fulfill({ json, status, headers })
    if (cloud && url.origin === origin) {
      if (req.url() === config.archive) return reply({ albums: [], photos: [], children: [] })
      if (path === '/rest/v1/rpc/childhood_public_settings') return reply(null)
      if (path === '/rest/v1/rpc/childhood_public_film') {
        if (req.headers().authorization || req.headers().apikey !== config.key)
          errors.push('private public request')
        return reply(state.live)
      }
      if (path === '/functions/v1/childhood-film/media/' + state.live?.name) {
        reads++
        if (req.headers().authorization || req.headers().cookie) errors.push('private media request')
        if (reads === 1) return reply(null, 503)
        return route.fulfill({ headers, contentType: 'video/webm', body: uploaded.get(state.live.name) })
      }
      if (req.headers().authorization !== 'Bearer mock-admin') errors.push('missing admin token')
      if (path === '/rest/v1/rpc/cms_is_admin') return reply(true)
      if (path === '/rest/v1/rpc/childhood_site_read')
        return reply({ version: '1', draft: null, published: false, pending: false })
      if (path === '/rest/v1/cms_items') return reply([])
      if (path === '/rest/v1/rpc/childhood_film_read') {
        if (slowRead) return slowRead.then(() => reply(state))
        return reply(state)
      }
      if (path === '/functions/v1/childhood-film/upload') {
        if (offline) return route.abort('internetdisconnected')
        if (
          req.headers()['x-film-version'] !== state.version ||
          req.headers()['content-type'] !== 'video/webm'
        )
          return reply({}, 409)
        const name = crypto.randomUUID() + '.webm'
        uploaded.set(name, req.postDataBuffer())
        state = { ...state, draft: name, version: crypto.randomUUID() }
        return reply(state)
      }
      if (path === '/functions/v1/childhood-film/preview/' + state.draft) {
        previews++
        return route.fulfill({ headers, contentType: 'video/webm', body: uploaded.get(state.draft) })
      }
      if (path === '/rest/v1/rpc/childhood_film_write') {
        if (staleReply) return reply(state)
        const { p_version, p_action, p_mode, p_intensity, p_consent } = req.postDataJSON()
        if (p_version !== state.version) return reply({}, 409)
        if (p_action === 'publish' && p_consent === true)
          state.live = { name: state.draft, mode: p_mode, intensity: p_intensity }
        else if (p_action === 'unpublish') state.live = null
        else if (p_action === 'discard') state.draft = state.live?.name ?? null
        else return reply({}, 400)
        state.version = crypto.randomUUID()
        return reply(state)
      }
    }
    errors.push('unexpected ' + req.method() + ' ' + path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '背景视频' })
  const picker = dialog.locator('input[type=file]')
  const submit = button(cloud ? '上传为草稿' : '保存草稿')
  const publish = button('发布背景')
  const consent = dialog.getByRole('checkbox')
  const player = dialog.locator('video')
  const damaged = { name: 'invalid.mp4', mimeType: 'video/mp4', buffer: Buffer.from('invalid') }
  const focused = (target) => target.evaluate((el) => el === document.activeElement)
  const activate = (target) => (mobile ? target.tap() : target.press('Enter'))
  const review = async () =>
    page.evaluate(async () => {
      const { readPublicFilm } = await import('/src/film.ts')
      const source = await readPublicFilm()
      if (!source) return null
      const { mode, intensity, url } = source
      source.revoke()
      return { mode, intensity, publicUrl: url.startsWith('https:') }
    })
  async function fit(stage) {
    assert(
      await dialog.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth &&
          node.getBoundingClientRect().bottom <= innerHeight &&
          node.getBoundingClientRect().right <= innerWidth,
      ),
    )
    if (process.argv.includes('--screenshots') && cloud)
      await page.screenshot({ path: '/tmp/film-' + stage + '-' + width + '.png' })
  }
  try {
    await page.goto(app + '#/admin')
    await button('背景视频').click()
    await button('选择背景视频').waitFor()
    assert(await focused(button('选择背景视频')))
    await fit('empty')
    assert.equal(await review(), null)
    await picker.evaluate((input) => {
      const files = new DataTransfer()
      files.items.add(new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'large.mp4', { type: 'video/mp4' }))
      input.files = files.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await dialog.getByRole('alert').filter({ hasText: '超过 15 MB' }).waitFor()
    await picker.setInputFiles(damaged)
    await dialog.getByText('读取失败').waitFor()
    assert(await submit.isDisabled())
    await picker.setInputFiles(clips.audio)
    await dialog.getByRole('alert').filter({ hasText: '未找到视频画面' }).waitFor()
    assert(await submit.isDisabled())
    await picker.setInputFiles(clips.long)
    await dialog.getByText(/超过 30 秒/).waitFor()
    assert(await submit.isDisabled())
    if (cloud) {
      // Chromium plays VP9 in MP4, but this service accepts VP9 only in
      // WebM. The editor must catch that before sending even one byte.
      await picker.setInputFiles(clips.other)
      await dialog.getByRole('alert').filter({ hasText: '无法直接上传' }).waitFor()
      assert(await player.evaluate((v) => v.readyState >= 2))
      assert(await submit.isDisabled())
      await button('本机剪辑').waitFor()
      assert.equal(uploaded.size, 0)
    }
    await picker.setInputFiles(clips.first)
    await dialog.locator('button.adm-primary:enabled').waitFor()
    assert(await player.evaluate((v) => v.muted && v.duration <= 30))
    if (mobile) {
      assert(await player.evaluate((v) => v.paused))
      await button('静音试播').click()
    }
    await button('暂停预览').click()
    assert(await player.evaluate((v) => v.paused))
    assert.equal(uploaded.size, 0)
    if (cloud) {
      const source = await player.getAttribute('src')
      offline = true
      await submit.click()
      await dialog.getByRole('alert').filter({ hasText: '刷新' }).waitFor()
      offline = false
      await button('刷新视频').click()
      await dialog.getByText(/已刷新，本机选片/).waitFor()
      assert.equal(await player.getAttribute('src'), source)
      assert.equal(uploaded.size, 0)
      assert(await submit.isEnabled())
    }
    await submit.click()
    await dialog.locator('input[type=checkbox]:enabled').waitFor()
    assert(await publish.isDisabled())
    assert.equal(await review(), null)
    if (cloud) {
      assert.equal(previews, 0, 'use the approved upload for the first preview')
      await dialog.getByText(/完整加载 100 次/).waitFor()
    }
    await button('关闭').click()
    await page.waitForFunction(() => window.urls.size === 0)
    assert(await focused(button('背景视频')))
    await page.reload()
    await button('背景视频').click()
    await dialog.locator('input[type=checkbox]:enabled').waitFor()
    assert.equal(await review(), null)
    if (cloud) {
      assert.equal(previews, 1)
      await consent.check()
      await button('刷新视频').click()
      await dialog.locator('input[type=checkbox]:enabled').waitFor()
      assert(!(await consent.isChecked()), 'a refresh must revoke old consent')
      assert.equal(previews, 1, 'refreshing the same immutable draft never downloads it twice')
    }
    await consent.check()
    await button('首页与展厅').click()
    assert(!(await consent.isChecked()))
    await dialog.getByRole('slider').press('Home')
    await dialog.getByRole('slider').press('ArrowRight')
    await dialog.getByRole('slider').press('PageUp')
    const intensity = await dialog.getByRole('slider').evaluate((el) => el.valueAsNumber)
    assert(intensity > 0 && intensity < 50)
    await fit('preview')
    if (cloud) {
      staleReply = true
      await consent.check()
      await publish.click()
      await dialog.getByRole('alert').waitFor()
      assert.equal(await review(), null)
      assert(await publish.isDisabled())
      staleReply = false
    }
    await consent.check()
    await publish.click()
    await dialog.getByText('背景视频已发布。').waitFor()
    const shown = { mode: 'all', intensity, publicUrl: cloud }
    assert.deepEqual(await review(), shown)
    // A second tab saves a private draft while this tab is trimming a
    // different file. No refresh may forget the clip or silently overwrite it.
    await picker.setInputFiles(clips.long)
    await button('本机剪辑').waitFor()
    await player.evaluate(async (v) => {
      v.currentTime = 14.5
      await v.play()
    })
    await button('本机剪辑').click()
    const start = dialog.getByLabel('开始秒数')
    assert(Number(await start.inputValue()) >= 14.4, 'begin the edit around the moving playhead')
    await start.fill('9.4')
    await start.press('Enter')
    assert(await focused(start))
    if (cloud) {
      // Stop a blocked refresh, not the edit underneath it. A late response
      // must not close the cut or apply anything after cancellation.
      const gate = Promise.withResolvers()
      slowRead = gate.promise
      const waiting = page.waitForRequest('**/rest/v1/rpc/childhood_film_read')
      try {
        await button('刷新视频').click()
        await waiting
        assert(await focused(button('取消读取')))
        if (mobile) await button('取消读取').tap()
        else await page.keyboard.press('Escape')
        await dialog.getByText(/已停止读取/).waitFor()
        await dialog.locator('[aria-label="预览位置"]:focus').waitFor()
      } finally {
        slowRead = undefined
        gate.resolve()
      }
      assert.equal(await start.inputValue(), '9.4')
      assert(await button('刷新视频').isEnabled())
    } else {
      const end = dialog.getByLabel('结束秒数')
      const original = [await player.getAttribute('src'), await start.inputValue(), await end.inputValue()]
      const kept = async () => {
        assert.deepEqual(
          [await player.getAttribute('src'), await start.inputValue(), await end.inputValue()],
          original,
        )
        assert.equal(await page.evaluate(() => window.urls.size), 1)
      }
      await picker.setInputFiles(damaged)
      await dialog.getByRole('alert').filter({ hasText: '当前选片未变' }).waitFor()
      await kept()
      // A phone picker can supply metadata long before the first picture.
      // Cancel while only the replacement is stalled. The old player stays put.
      await player.evaluate((v) => {
        const hold = (event) => {
          if (!event.target.inert || event.target.src === v.src) return
          document.removeEventListener('loadeddata', hold, true)
          event.stopImmediatePropagation()
          window.pendingReader = event.target
        }
        document.addEventListener('loadeddata', hold, true)
      })
      await picker.setInputFiles(clips.second)
      await page.waitForFunction(() => !!window.pendingReader)
      assert(await focused(button('取消读取')))
      if (mobile) await button('取消读取').tap()
      else await page.keyboard.press('Escape')
      await page.waitForFunction(
        () => !window.pendingReader.isConnected && !window.pendingReader.hasAttribute('src'),
      )
      await kept()
      assert(await player.evaluate((v) => Math.abs(v.currentTime - 9.4) < 0.01))

      // A policy refusal is recoverable and must not discard a cut.
      await player.evaluate((v) => {
        v.play = async () => {
          delete v.play
          throw new DOMException('temporary', 'NotAllowedError')
        }
      })
      await activate(button(mobile ? '看接缝' : '静音试播'))
      const retry = dialog.getByText(/暂时无法试播/)
      await retry.waitFor()
      await kept()
      await activate(button('静音试播'))
      await retry.waitFor({ state: 'detached' })
      await activate(button('暂停预览'))
      await kept()
    }
    await button('刷新视频').click()
    await dialog.getByText(/已刷新，本机选片/).waitFor()
    assert.equal(await start.inputValue(), '9.4')
    await button('返回原片').click()
    if (!cloud) {
      // A rejected promise can settle after the same video element has
      // already been reused for a new file.
      await player.evaluate((v) => {
        v.play = () => {
          delete v.play
          return new Promise((_, reject) => {
            window.rejectOld = () => reject(new DOMException('previous file', 'NotAllowedError'))
          })
        }
      })
      await activate(button('静音试播'))
      await picker.setInputFiles(clips.first)
      await page.waitForFunction(() => document.querySelector('dialog video')?.duration === 2)
      await button('本机剪辑').click()
      await page.evaluate(() => window.rejectOld())
      await page.evaluate(() => new Promise(requestAnimationFrame))
      assert.equal(await start.inputValue(), '0.0')
      assert.equal(await dialog.getByText(/无法试播|无法播放/).count(), 0)
      await button('返回原片').click()
    }
    await button('取消选择').click()
    await picker.setInputFiles(clips.second)
    await dialog.locator('button.adm-primary:enabled').waitFor()
    await button('首页').click()
    const newDraft = crypto.randomUUID() + '.webm'
    if (cloud) {
      uploaded.set(newDraft, uploaded.get(state.draft))
      state = { ...state, draft: newDraft, version: crypto.randomUUID() }
    } else {
      await page.evaluate(async (name) => {
        const db = await (await import('/src/film.ts')).localFilmDB()
        const draft = await db.get('draft', 'film')
        await db.put('draft', { version: crypto.randomUUID(), clip: { ...draft.clip, name } }, 'film')
        db.close()
      }, newDraft)
    }
    const localSrc = await player.getAttribute('src')
    await submit.click()
    await dialog.getByRole('alert').filter({ hasText: '刷新' }).waitFor()
    await button('刷新视频').click()
    await button('核对新草稿').waitFor()
    assert.equal(await player.getAttribute('src'), localSrc)
    assert.equal(await button('首页').getAttribute('aria-pressed'), 'true')
    assert.equal(await submit.count(), 0)
    await button('核对新草稿').click()
    const verified = button('已核对，返回选片')
    await page.waitForFunction(() => document.querySelector('dialog video')?.duration === 2)
    await fit('review')
    assert(await dialog.locator('.film-options').evaluate((el) => getComputedStyle(el).position !== 'fixed'))
    await button('暂不替换').click()
    await page.waitForFunction(() => document.querySelector('dialog video')?.duration === 3)
    assert.equal(await button('替换草稿').count(), 0)
    await button('核对新草稿').click()
    await verified.click()
    await page.waitForFunction(() => document.querySelector('dialog video')?.duration === 3)
    assert.deepEqual(await review(), shown)
    if (cloud) {
      assert.equal(uploaded.size, 2)
      assert.equal(previews, 2, 're-inspection should not need another private download')
    }
    await button('替换草稿').click()
    await dialog.locator('input[type=checkbox]:enabled').waitFor()
    await fit('replace')
    assert.deepEqual(await review(), shown)
    await button('放弃草稿').click()
    await dialog.getByText('已放弃草稿。').waitFor()
    await page.waitForFunction(() => document.querySelector('dialog video')?.duration === 2)
    await picker.setInputFiles(clips.second)
    await submit.click()
    await button('展厅').click()
    await consent.check()
    await publish.click()
    await dialog.getByText('背景视频已发布。').waitFor()
    assert.deepEqual(await review(), { ...shown, mode: 'rooms' })
    await button('撤回发布').click()
    await dialog.getByText(/已撤回/).waitFor()
    assert.equal(await review(), null)
    await button('关闭').click()
    await page.waitForFunction(() => window.urls.size === 0)
    if (!cloud) {
      await page.evaluate(async () => (await import('/src/film.ts')).resetLocalFilm())
      await button('背景视频').click()
      await button('选择背景视频').waitFor()
    } else {
      assert.equal(uploaded.size, 4)
      state.live = { name: state.draft, mode: 'all', intensity }
      await page.goto(app + '#/')
      await button('播放背景视频').waitFor()
      assert.equal(reads, 0)
      await button('播放背景视频').click()
      await button('重新加载背景视频').waitFor()
      await page.locator('.hero .frame-info').waitFor()
      await button('重新加载背景视频').click()
      await page.locator('.hero .film-light[data-playing]').waitFor()
      await page.goto(app + '#/growth')
      await page.locator('main>.film-light[data-playing]').waitFor()
      await page.waitForTimeout(3300)
      await button('关闭背景视频').click()
      await button('播放背景视频').click()
      await page.locator('.film-light[data-playing]').waitFor()
      assert.equal(reads, 2)
      state.live = null
      await page.evaluate(async () => (await import('/src/film.ts')).filmChanged())
      await page.waitForFunction(() => !document.querySelector('.film-light') && window.urls.size === 0)
    }
    assert.deepEqual(errors, [])
    console.log(cloud ? '模拟云端' : '本机演示', width, '通过')
  } catch (error) {
    console.error({
      cloud,
      width,
      errors,
      dialog: await dialog.textContent({ timeout: 500 }).catch(() => null),
    })
    throw error
  } finally {
    await page.close()
  }
}

let browser
try {
  const clips = {
    first: sample(2),
    second: sample(3),
    long: sample(31),
    other: join(dir, 'vp9.mp4'),
    audio: join(dir, 'audio.mp4'),
  }
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=1',
    '-c:a',
    'aac',
    clips.audio,
  ])
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    clips.first,
    '-c:v',
    'libvpx-vp9',
    '-threads',
    '1',
    '-deadline',
    'realtime',
    clips.other,
  ])
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const cloud of [false, true]) {
    const server = await createServer({
      mode: 'test',
      define: { __CHILDHOOD_CLOUD__: JSON.stringify(cloud ? config : null) },
      envDir: false,
      cacheDir: join(dir, 'cache-' + cloud),
      server: { host: '127.0.0.1', port: 0, hmr: false },
      logLevel: 'error',
    })
    try {
      await server.listen()
      for (const width of [1440, 390]) await exercise(browser, server, cloud, width, clips)
    } finally {
      await server.close()
    }
  }
} finally {
  await browser?.close()
  rmSync(dir, { recursive: true, force: true })
}
