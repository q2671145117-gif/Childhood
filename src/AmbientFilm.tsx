import { projectFilm } from './projection'
import { useEffect, useLayoutEffect, useState, useMemo, useRef } from 'react'
import { Film, Pause, Play, RotateCw } from 'lucide-react'
import { usePublicFilm } from './film'
import { deadline, canPrefetch } from './network'
import './ambientFilm.css'

// The same silent player travels with the reader. Mount in the scenery,
// behind the prints, and wait for suspended rooms and decoded covers.
function findScreen(home: boolean) {
  const main = document.querySelector('main')
  if (!main || main.querySelector('.opening-wait')) return null
  if (home) return main.querySelector<HTMLElement>('.hero[data-exposed]')
  return (
    main.querySelector<HTMLElement>(
      '.hall-far,.fair-sky,.passage-sky,.wall,.observatory-sky,.coast-film,.evening',
    ) ??
    main.querySelector<HTMLElement>('.gallery,.annual,.screening') ??
    main
  )
}

function projector() {
  const screen = document.createElement('div')
  screen.className = 'film-light'
  screen.setAttribute('aria-hidden', 'true')
  const video = document.createElement('video')
  video.defaultMuted = true
  video.muted = true
  video.disablePictureInPicture = true
  video.disableRemotePlayback = true
  video.playsInline = true
  video.loop = true
  video.preload = 'none'
  screen.append(video)
  return { screen, video }
}

// The bundled plane moves from just left of centre to the sun and back.
// Ease the portrait crop about 2% each way to leave air around both wings.
// Follow the actual decoded frame, including a seek in the full-frame player.
// No video copies, pixel reads, or ongoing work outside a tall phone cover.
function followPlane(frame: HTMLElement, video: HTMLVideoElement) {
  const narrow = matchMedia('(max-aspect-ratio: 1/2) and (prefers-reduced-motion: no-preference)')
  let request: number | undefined
  const aim = (time: number) => {
    const center = 60.2 + 1.74 * Math.sin((time * Math.PI) / 4)
    frame.style.setProperty('--flight-x', (-center).toFixed(3) + '%')
  }
  const seek = () => aim(video.currentTime)
  const next: VideoFrameRequestCallback = (_, info) => {
    aim(info.mediaTime)
    request = video.requestVideoFrameCallback(next)
  }
  const stop = () => {
    if (request !== undefined) video.cancelVideoFrameCallback(request)
    request = undefined
    video.removeEventListener('timeupdate', seek)
    video.removeEventListener('seeked', seek)
  }
  const resize = () => {
    stop()
    if (!narrow.matches) return
    seek()
    video.addEventListener('seeked', seek)
    if (typeof video.requestVideoFrameCallback === 'function') request = video.requestVideoFrameCallback(next)
    else video.addEventListener('timeupdate', seek)
  }
  narrow.addEventListener('change', resize)
  resize()
  return () => {
    stop()
    narrow.removeEventListener('change', resize)
  }
}

// Keep one verified, bounded response in RAM across route changes. Native
// looping over the public no-store endpoint can request every byte again.
function clipBuffer(url?: string) {
  let pending: { controller: AbortController; source: Promise<string> } | undefined
  let object: string | undefined
  let nativeSource: string | undefined
  function cancel() {
    const request = pending
    pending = undefined
    request?.controller.abort()
  }
  function release() {
    cancel()
    if (object) URL.revokeObjectURL(object)
    object = undefined
  }
  async function read(signal: AbortSignal) {
    const response = await fetch(url!, {
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    const type = url!.endsWith('.mp4') ? 'video/mp4' : 'video/webm'
    const bytes = Number(response.headers.get('Content-Length'))
    if (
      signal.aborted ||
      !response.ok ||
      response.headers.get('Content-Type')?.split(';')[0] !== type ||
      bytes > 15 * 1024 * 1024
    ) {
      await response.body?.cancel()
      throw Error('无法加载背景视频')
    }
    const blob = await response.blob()
    if (signal.aborted) throw new DOMException('Interrupted', 'AbortError')
    if (!blob.size || blob.size > 15 * 1024 * 1024 || (bytes && bytes !== blob.size))
      throw Error('背景视频不完整')
    object = URL.createObjectURL(blob)
    return object
  }
  function get() {
    if (nativeSource) return nativeSource
    // Let WebKit use its native byte-range player for the bundled MP4.
    // Some WebKit ports report codec support but reject video blob URLs.
    if (!url || url.startsWith('blob:') || url === 'films/paper-plane.mp4') return url
    if (object) return object
    if (!pending) {
      const controller = new AbortController()
      const source = read(deadline(45000, controller.signal)).finally(() => {
        // A stop and restart may have replaced this read before it settled.
        if (pending?.controller === controller) pending = undefined
      })
      pending = { controller, source }
    }
    return pending.source
  }
  function useNative(source: string) {
    nativeSource = source
    if (object) URL.revokeObjectURL(object)
    object = undefined
    return source
  }
  return { get, cancel, release, useNative }
}

type Showing = {
  key: number
  url: string
  Player: typeof import('./Matinee').default
}

export default function AmbientFilm({ path, covered }: { path: string; covered: boolean }) {
  const release = usePublicFilm()
  const [{ screen, video }] = useState(projector)
  // An explicit stop sticks across rooms. Opting in on a slow connection
  // applies only to the clip the reader chose.
  const [preference, setPreference] = useState<string | false | null>(null)
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [auto, allowAuto] = useState(() => !motion.matches && canPrefetch())
  const [seen, setSeen] = useState(false)
  const [failed, fail] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)
  const [inExhibitDialog, setInExhibitDialog] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [stage, setStage] = useState<Showing>()
  const lastShow = useRef<Showing | undefined>(undefined)
  const [photos, showPhotos] = useState(false)
  const home = path === '#/'
  const [{ plane, webm, mp4 }] = useState(() => {
    // Both approved encodings have 192 frames. Load the smaller one only
    // when the browser explicitly advertises VP9 support.
    const vp9 = video.canPlayType('video/webm; codecs="vp9"')
    const avc = video.canPlayType('video/mp4; codecs="avc1.64001F"')
    const nativeAvc = avc && 'webkitEnterFullscreen' in video
    const webm = !!(vp9 || video.canPlayType('video/webm') || video.canPlayType('video/webm; codecs="vp8"'))
    const mp4 = !!(
      avc ||
      video.canPlayType('video/mp4') ||
      video.canPlayType('video/mp4; codecs="avc1.42E01F"')
    )
    const preferWebM = !nativeAvc && (vp9 === 'probably' || !avc)
    const plane = preferWebM && vp9 ? 'films/paper-plane.webm' : mp4 ? 'films/paper-plane.mp4' : undefined
    return { plane, webm, mp4 }
  })
  // Skip a known unsupported container before downloading a whole private-
  // cache response. A "maybe" still gets the normal native fallback.
  const published = release && !(release.name.endsWith('.mp4') ? mp4 : webm) ? null : release
  const film = home && published?.mode === 'rooms' ? null : published
  const url = film === undefined ? undefined : (film?.url ?? plane)
  // Visiting the homepage between two rooms must not evict the rooms-only
  // publication. Release that file only on change, withdrawal or unmount.
  const bundled = useMemo(() => clipBuffer(plane), [plane])
  const custom = useMemo(() => clipBuffer(published?.url), [published?.url])
  useEffect(() => () => bundled.release(), [bundled])
  useEffect(() => () => custom.release(), [custom])
  const buffer = film ? custom : bundled
  const enabled = home || (!!film && film.mode !== 'home')
  const requested = preference !== false && (preference === url || auto) && !(photos && home)
  const run = enabled && requested && !failed && seen && visible && !covered && !inExhibitDialog
  useEffect(() => {
    // A stop applies across rooms. A temporary pause for a dialog or route
    // still shares the download, and completed clips stay ready to resume.
    if (preference === false || !auto) {
      if (preference !== plane) bundled.cancel()
      if (preference !== published?.url) custom.cancel()
    }
  }, [preference, auto, plane, published?.url, bundled, custom])

  // A full-frame screening borrows this decoder. Keep the underlying
  // short in its original time position, without a second media request.
  const showing = home && enabled && !failed && stage && stage.url === url ? stage : undefined
  useEffect(() => {
    if (!home || !playing || !run || showing || motion.matches) return
    const ring = document.querySelector<SVGCircleElement>('.film-clock circle:last-child')
    if (!ring) return
    let last = 0
    const tick = () => {
      if (!Number.isFinite(video.duration) || !video.duration) return
      const at = video.currentTime / video.duration
      ring.style.transitionDuration = at < last ? '0s' : '.25s'
      ring.style.strokeDashoffset = String(1 - at)
      last = at
    }
    tick()
    video.addEventListener('timeupdate', tick)
    return () => video.removeEventListener('timeupdate', tick)
  }, [home, playing, video, motion, run, showing])
  useLayoutEffect(() => {
    if (showing || !stage) return
    setStage(undefined)
    if (home && history.state?.short === stage.key)
      history.replaceState({ ...history.state, short: undefined }, '')
  }, [showing, stage, home])
  useEffect(() => {
    if (!home || !url || !playing) return
    let valid = true
    let waiting = false
    const open = async () => {
      if (waiting || document.querySelector('dialog[open]')) return
      const button = document.querySelector<HTMLButtonElement>('.film-expand')
      if (!button) return
      waiting = true
      button.setAttribute('aria-busy', 'true')
      try {
        const { default: Player } = await import('./Matinee')
        if (
          !valid ||
          !button.isConnected ||
          button.closest('[inert]') ||
          !screen.hasAttribute('data-playing') ||
          history.state?.light ||
          document.querySelector('dialog[open],.top.expanded,.viewer-wait')
        )
          return
        const show = { Player, url, key: Date.now() }
        history.pushState({ ...history.state, short: show.key }, '')
        lastShow.current = show
        setStage(show)
        button.removeAttribute('data-unavailable')
      } catch {
        button.toggleAttribute('data-unavailable', true)
      } finally {
        waiting = false
        button.removeAttribute('aria-busy')
      }
    }
    window.addEventListener('open-short', open)
    return () => {
      valid = false
      window.removeEventListener('open-short', open)
    }
  }, [url, home, screen, playing])
  useLayoutEffect(() => {
    const restore = () => {
      const last = lastShow.current
      if (history.state?.short && (!last || history.state.short !== last.key || failed)) {
        history.replaceState({ ...history.state, short: undefined }, '')
        setStage(undefined)
        return
      }
      setStage(last && history.state?.short === last.key ? last : undefined)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [failed])
  useEffect(() => {
    lastShow.current = undefined
  }, [url])

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection
    const visibility = () => setVisible(!document.hidden)
    const checkDialog = () =>
      setInExhibitDialog(
        !!document.querySelector('.prism[open], .compare[open], .postcard[open], .island-press[open]'),
      )
    checkDialog()
    window.addEventListener('exhibit-dialog', checkDialog)
    const change = () => {
      allowAuto(!motion.matches && canPrefetch())
      // Preserve an explicit choice for this clip across network changes.
    }
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', change)
    connection?.addEventListener?.('change', change)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('exhibit-dialog', checkDialog)
      motion.removeEventListener('change', change)
      connection?.removeEventListener?.('change', change)
    }
  }, [motion])
  useLayoutEffect(() => {
    fail(false)
    setPlaying(false)
    return () => {
      video.pause()
      screen.removeAttribute('data-playing')
      if (video.hasAttribute('src')) {
        video.removeAttribute('src')
        video.load()
      }
    }
  }, [url, video, screen])

  useLayoutEffect(() => {
    if (!enabled) return
    const main = document.querySelector('main')!
    const attach = () => {
      const target = findScreen(home)
      if (!target) {
        wait.observe(main, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-exposed'],
        })
        return
      }
      if (screen.parentElement !== target) target.append(screen)
      wait.disconnect()
      // A catalog refresh or a change of author can replace the scenery.
      // Observe only the ancestors of the screen, never the moving prints.
      for (let el: HTMLElement | null = target; el && el !== main.parentElement; el = el.parentElement)
        wait.observe(el, { childList: true })
      check()
      if (home && target.querySelector('.projector-key[aria-pressed="true"],.negative-strip'))
        showPhotos(true)
    }
    function check() {
      setSeen(screen.isConnected && (!home || scrollY < innerHeight * 0.22))
    }
    function covers() {
      showPhotos(true)
    }
    function dial(event: Event) {
      if (event.target instanceof Element && event.target.closest('.switch')) covers()
    }
    const wait = new MutationObserver(() => {
      if (screen.isConnected) return
      setSeen(false)
      attach()
    })
    attach()
    if (home) {
      window.addEventListener('scroll', check, { passive: true })
      window.addEventListener('cover-photos', covers)
      // Restoring the photo play control changes the spacing. Keep the
      // arrows still under the fingertip until click has chosen its target.
      main.addEventListener('click', dial, true)
    }
    return () => {
      wait.disconnect()
      window.removeEventListener('scroll', check)
      window.removeEventListener('cover-photos', covers)
      main.removeEventListener('click', dial, true)
      screen.remove()
      setSeen(false)
      showPhotos(false)
    }
  }, [path, enabled, home, screen])
  useLayoutEffect(() => {
    screen.toggleAttribute('data-plane', !film)
    screen.style.setProperty(
      '--density',
      String(!film?.name ? 0.94 : home ? 0.55 + film.intensity * 0.0045 : 0.16 + film.intensity * 0.0024),
    )
  }, [home, film, screen])
  useLayoutEffect(() => {
    if (home && !film && !showing && playing && run) return followPlane(screen, video)
  }, [home, film, showing, playing, run, screen, video])
  useLayoutEffect(() => {
    if (home && film) return projectFilm(screen, video)
  }, [home, film?.name, screen, video])
  useEffect(() => {
    if (showing) return
    if (!run || !url) {
      video.pause()
      setPlaying(false)
      const returnToCover = home && screen.parentElement?.querySelector('.film-return:focus')
      screen.removeAttribute('data-playing')
      if (returnToCover)
        screen.parentElement?.querySelector<HTMLButtonElement>('.frame-info')?.focus({ preventScroll: true })
      return
    }
    let current = true
    const start = () => {
      if (!current || video.paused) return
      // An unhurried reader may already have tabbed to the photo controls
      // by the time the first video frame arrives. Don't hide their focus.
      if (home && screen.parentElement?.querySelector(':is(.frame-info,.projector-key):focus-visible')) {
        showPhotos(true)
        return
      }
      screen.toggleAttribute('data-playing', true)
      setPlaying(true)
    }
    let attempt = 0
    const startPlayer = (source: string) => {
      if (!current) return
      const id = ++attempt
      if (video.getAttribute('src') !== source || video.error) video.src = source
      video.muted = true
      video
        .play()
        .then(start)
        .catch((e) => {
          if (!current || id !== attempt) return
          if (e.name === 'NotAllowedError') setPreference(false)
          else error()
        })
    }
    const error = () => {
      if (!current) return
      // A successful transfer followed by a blob decode failure can still
      // play through the native range reader. Never retry a failed download.
      if (video.getAttribute('src')?.startsWith('blob:') && !url.startsWith('blob:')) {
        startPlayer(buffer.useNative(film ? url : 'films/paper-plane.mp4'))
      } else fail(true)
    }
    // WebKit can reject play() before dispatching the old blob's error.
    // Replacing src clears video.error. Don't stop a healthy range player
    // when that queued event finally arrives.
    const mediaError = () => {
      if (video.error) error()
    }
    // Some native players rewind a looping MP4 but pause at frame zero.
    // This listener exists only while the reader wants the backdrop running.
    const loop = () => {
      const source = video.getAttribute('src')
      if (
        source &&
        !document.hidden &&
        video.paused &&
        video.loop &&
        video.currentTime < 0.1 &&
        screen.hasAttribute('data-playing') &&
        (!home || scrollY < innerHeight * 0.22)
      )
        startPlayer(source)
    }
    video.addEventListener('seeked', loop)
    video.addEventListener('playing', start)
    video.addEventListener('error', mediaError)
    const source = buffer.get()
    if (typeof source === 'string') startPlayer(source)
    else
      void source?.then(startPlayer, () => {
        if (current) fail(true)
      })
    return () => {
      current = false
      video.removeEventListener('seeked', loop)
      video.removeEventListener('playing', start)
      video.removeEventListener('error', mediaError)
    }
  }, [run, url, video, screen, path, buffer, home, showing])
  if (!enabled || !url || (home && !seen && !covered && !showing)) return null
  const label = failed
    ? '重新加载背景视频'
    : requested
      ? '关闭背景视频'
      : film
        ? '播放背景视频'
        : '播放纸飞机短片'
  const Icon = failed ? RotateCw : playing ? Pause : Play
  return (
    <>
      {showing && (
        <showing.Player
          video={video}
          slot={screen}
          plane={!film}
          close={() => {
            if (history.state?.short === showing.key) history.back()
            else setStage(undefined)
          }}
          onFailure={() => fail(true)}
        />
      )}
      <button
        type="button"
        className="film-key"
        aria-label={label}
        title={label}
        aria-pressed={playing}
        aria-busy={run && !playing}
        onClick={() => {
          if (!requested || failed) {
            if (home) {
              document.querySelector<HTMLButtonElement>('.projector-key[aria-pressed="true"]')?.click()
              showPhotos(false)
            }
            fail(false)
            setPreference(url)
          } else setPreference(false)
        }}
      >
        <Film aria-hidden size={21} strokeWidth={1.45} />
        <Icon aria-hidden size={10} strokeWidth={2} />
      </button>
    </>
  )
}
