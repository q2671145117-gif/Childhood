import { useEffect, useLayoutEffect, useState, useMemo } from 'react'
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
    main.querySelector<HTMLElement>('.hall-far,.fair-sky,.passage-sky,.wall,.observatory-sky,.evening') ??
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

// Keep one verified, bounded response in RAM across route changes. Native
// looping over the public no-store endpoint can request every byte again.
function clipBuffer(url?: string) {
  let pending: Promise<string> | undefined
  let object: string | undefined
  let nativeSource: string | undefined
  const controller = new AbortController()
  function release() {
    controller.abort()
    if (object) URL.revokeObjectURL(object)
  }
  async function read() {
    const response = await fetch(url!, {
      signal: deadline(45000, controller.signal),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    const type = url!.endsWith('.mp4') ? 'video/mp4' : 'video/webm'
    const bytes = Number(response.headers.get('Content-Length'))
    if (
      !response.ok ||
      response.headers.get('Content-Type')?.split(';')[0] !== type ||
      bytes > 15 * 1024 * 1024
    ) {
      await response.body?.cancel()
      throw Error('无法加载背景视频')
    }
    const blob = await response.blob()
    if (controller.signal.aborted) throw new DOMException('Interrupted', 'AbortError')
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
    return (
      object ??
      (pending ??= read().finally(() => {
        pending = undefined
      }))
    )
  }
  function useNative(source: string) {
    nativeSource = source
    if (object) URL.revokeObjectURL(object)
    object = undefined
    return source
  }
  return { get, release, useNative }
}

export default function AmbientFilm({ path, covered }: { path: string; covered: boolean }) {
  const published = usePublicFilm()
  const [{ screen, video }] = useState(projector)
  // An explicit stop sticks across rooms. Opting in on a slow connection
  // applies only to the clip the reader chose.
  const [preference, setPreference] = useState<string | false | null>(null)
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [auto, allowAuto] = useState(() => !motion.matches && canPrefetch())
  const [seen, setSeen] = useState(false)
  const [failed, fail] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)
  const [playing, setPlaying] = useState(false)
  const [photos, showPhotos] = useState(false)
  const home = path === '#/'
  const film = home && published?.mode === 'rooms' ? null : published
  const [plane] = useState(() => {
    // Both approved encodings have 192 frames. Load the smaller one only
    // when the browser explicitly advertises VP9 support.
    const vp9 = video.canPlayType('video/webm; codecs="vp9"') === 'probably'
    const avc = video.canPlayType('video/mp4; codecs="avc1.64001F"')
    const nativeAvc = avc && 'webkitEnterFullscreen' in video
    return 'films/paper-plane.' + (!nativeAvc && (vp9 || !avc) ? 'webm' : 'mp4')
  })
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
  const run = enabled && requested && !failed && seen && visible && !covered

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection
    const visibility = () => setVisible(!document.hidden)
    const change = () => {
      allowAuto(!motion.matches && canPrefetch())
      setPreference((previous) => (previous === false ? false : null))
    }
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', change)
    connection?.addEventListener?.('change', change)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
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
      main.addEventListener('click', dial, true)
      main.addEventListener('pointerdown', dial, true)
    }
    return () => {
      wait.disconnect()
      window.removeEventListener('scroll', check)
      window.removeEventListener('cover-photos', covers)
      main.removeEventListener('click', dial, true)
      main.removeEventListener('pointerdown', dial, true)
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
  useEffect(() => {
    if (!run || !url) {
      video.pause()
      setPlaying(false)
      screen.removeAttribute('data-playing')
      return
    }
    let current = true
    const start = () => {
      if (!current || video.paused) return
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
    video.addEventListener('error', error)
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
      video.removeEventListener('error', error)
    }
  }, [run, url, video, screen, path, buffer, home])
  if (!enabled || !url || (home && !seen && !covered)) return null
  const label = failed
    ? '重新加载背景视频'
    : requested
      ? '关闭背景视频'
      : film
        ? '播放背景视频'
        : '播放纸飞机短片'
  const Icon = failed ? RotateCw : playing ? Pause : Play
  return (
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
  )
}
