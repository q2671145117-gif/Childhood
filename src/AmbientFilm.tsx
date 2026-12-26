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
  if (home) return main.querySelector<HTMLElement>('.hero[data-phase="ready"]')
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
    if (!url || url.startsWith('blob:')) return url
    return (
      object ??
      (pending ??= read().finally(() => {
        pending = undefined
      }))
    )
  }
  return { get, release }
}

export default function AmbientFilm({ path, covered }: { path: string; covered: boolean }) {
  const film = usePublicFilm()
  const [{ screen, video }] = useState(projector)
  const [preference, setPreference] = useState<boolean | null>(null)
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [auto, allowAuto] = useState(() => !motion.matches && canPrefetch())
  const [seen, setSeen] = useState(false)
  const [failed, fail] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)
  const [playing, setPlaying] = useState(false)
  const [photos, showPhotos] = useState(false)
  const home = path === '#/'
  // The original sky short is an optional screening. Never download it
  // automatically or show it instead of a curator's published background.
  const [sample, startSample] = useState(false)
  const [plane] = useState(
    () => 'films/paper-plane.' + (video.canPlayType('video/mp4; codecs="avc1.4D401F"') ? 'mp4' : 'webm'),
  )
  const url = film?.url ?? plane
  const buffer = useMemo(() => clipBuffer(url), [url])
  useEffect(() => () => buffer.release(), [buffer])
  const enabled = film ? film.mode === 'all' || film.mode === (home ? 'home' : 'rooms') : home
  const requested = (film ? (preference ?? auto) : sample) && !(photos && home)
  const run = enabled && requested && !failed && seen && visible && !covered

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden)
    const change = () => {
      allowAuto(!motion.matches && canPrefetch())
      setPreference(null)
      startSample(false)
    }
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', change)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', change)
    }
  }, [motion])
  useLayoutEffect(() => {
    fail(false)
    startSample(false)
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
      if (!target) return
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
    wait.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-phase'] })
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
      startSample(false)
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
    const error = () => {
      if (!current) return
      fail(true)
    }
    video.addEventListener('playing', start)
    video.addEventListener('error', error)
    const startPlayer = (source: string) => {
      if (!current) return
      if (video.getAttribute('src') !== source || video.error) video.src = source
      video.muted = true
      video
        .play()
        .then(start)
        .catch((e) => {
          if (!current) return
          if (e.name === 'NotAllowedError') {
            if (screen.hasAttribute('data-plane')) startSample(false)
            else setPreference(false)
          } else error()
        })
    }
    const source = buffer.get()
    if (typeof source === 'string') startPlayer(source)
    else void source?.then(startPlayer, error)
    return () => {
      current = false
      video.removeEventListener('playing', start)
      video.removeEventListener('error', error)
    }
  }, [run, url, video, screen, path, buffer])
  if (!enabled || (home && !seen && !covered)) return null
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
          if (film) setPreference(true)
          else startSample(true)
        } else if (film) setPreference(false)
        else startSample(false)
      }}
    >
      <Film aria-hidden size={21} strokeWidth={1.45} />
      <Icon aria-hidden size={10} strokeWidth={2} />
    </button>
  )
}
