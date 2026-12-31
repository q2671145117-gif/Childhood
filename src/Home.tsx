import { bridgeOpening, coverScroll } from './coverScroll'
import { useHomeAlbum } from './useHomeAlbum'
import { noteProof, noteDetail, PrintDetail } from './Proof'
import { memo, useCallback, useEffect, useMemo, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Scan, Images, Maximize } from 'lucide-react'
import { afterOpeningFrame, useHomeMotion } from './useHomeMotion'
import './home.css'
import { Title as Lettering } from './Marks'
import CoverDial from './CoverDial'
import { sequence } from './homeSequence'
import { meterCover } from './coverLight'
import { throwLight } from './aperture'
import { readComposition, spillLight, type Framing } from './coverComposition'
import './opening.css'
import './prologue.css'
import { useApproach } from './useApproach'
import { useAdjacent } from './useAdjacent'
import { canPrefetch } from './network'
import { LightAir } from './LightAir'
import { Sunlight } from './Sunlight'
import { StoryAlbum } from './StoryAlbum'
import type { Photo, GalleryProps, Settings } from './types'
import { FirstPicture } from './FirstPicture'
import { chosenCovers, coverSizes, savedSlide, firstPrint, releaseFirstPrint } from './cloud/firstCover'
import { cloud } from './cloud/environment'
import { seed, defaults } from './seed'
// Developing the first picture reveals the four paper prints. The rest
// of the scroll has not changed and should not be laid out again.
const Title = memo(Lettering)
const opening = defaults.covers.map((id) => seed.find((p) => p.id === id)!)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function Cover({ photos, open, onFirst }: GalleryProps & { onFirst: (settled: boolean) => void }) {
  const [frame, setFrame] = useState(() => ({
    current: savedSlide(photos.length),
    last: -1,
    dir: 1,
    ready: false,
  }))
  const { last, current, dir, ready } = frame
  const [request, setRequest] = useState({ index: current, direction: 1 })
  const [retries, setRetries] = useState<Record<number, number>>({})
  const firstPhoto = useRef(photos[current]).current
  const initial = firstPrint(firstPhoto)
  const rejected = (img?: HTMLImageElement) => !!(img?.complete && img.currentSrc && !img.naturalWidth)
  useLayoutEffect(() => releaseFirstPrint(), [])
  const [failed, setFailed] = useState(false)
  const [preview, setPreview] = useState(false)
  const [proofOpaque, setProofOpaque] = useState(() => rejected(initial?.proof))
  const framing = useRef<{ id: string; frame: number; crop: Framing } | null>(null)
  const ink = useRef<{ id: string; x: number; y: number; width: number; motion?: Animation } | null>(null)
  const glass = useRef<HTMLCanvasElement>(null)
  const target = useRef<HTMLImageElement>(null)
  const hero = useRef<HTMLElement>(null)
  const [opaque, setOpaque] = useState<Set<string>>(
    () => new Set(rejected(initial?.detail) ? [firstPhoto.id] : []),
  )
  const [playing, play] = useState(false)
  const gesture = useRef<{ id: number; x: number; y: number; dismiss: boolean; aimed?: boolean } | null>(null)
  const tapped = useRef(false)
  const photo = photos[current]
  const visible = ready || preview
  // Let the paper plane have the next turn on the connection. Once a
  // video frame is actually playing, keep one forward turn ready. A
  // photo session or a return from the album can use both directions.
  const [opening, expect] = useState<'waiting' | 'film' | 'photos'>(() =>
    reduced() || scrollY || history.state?.y || current !== 0 ? 'photos' : 'waiting',
  )
  const browsing = opening === 'photos' || playing || last >= 0
  useLayoutEffect(() => {
    const layer = hero.current
    if (browsing || photos.length < 2 || !layer) return
    const projection = (event: Event) => {
      if (event.target instanceof HTMLVideoElement) expect('film')
    }
    const stills = () => expect('photos')
    // An already-warm forward frame must not enable its reverse while the
    // cover is leaving the screen. Wait for a real return to the controls.
    let away = false
    const album = () => {
      if (scrollY > innerHeight * 0.22) away = true
      else if (away && scrollY <= innerHeight * 0.2) stills()
    }
    window.addEventListener('cover-photos', stills)
    window.addEventListener('cover-stills', stills)
    layer.addEventListener('playing', projection, true)
    window.addEventListener('scroll', album, { passive: true })
    return () => {
      window.removeEventListener('cover-photos', stills)
      window.removeEventListener('cover-stills', stills)
      layer.removeEventListener('playing', projection, true)
      window.removeEventListener('scroll', album)
    }
  }, [browsing, photos.length])
  const neighbours = useAdjacent(
    ready && (browsing || opening === 'film') && request.index === current && photos.length > 1,
    photo?.id,
    {
      delay: last < 0 && !reduced() ? 70 : 1480,
      aboveFold: true,
    },
  )
  const pending = !ready || request.index !== current
  // Start only the intended exposure while a finger is moving or the
  // reader rests on an arrow. Keep the very same <picture> on selection.
  const [aim, point] = useState<number>()
  const anticipate = (step: number) => {
    if (
      pending ||
      last >= 0 ||
      (neighbours && (browsing || step === 1)) ||
      failed ||
      !canPrefetch() ||
      document.hidden
    )
      return
    point((current + step + photos.length) % photos.length)
  }

  useEffect(() => {
    if (ready || failed || !photo) onFirst(true)
    else if (preview) onFirst(false)
  }, [ready, preview, failed, photo, onFirst])
  // The thumbnail may arrive seconds before the full exposure. Wait for
  // both the iris reveal and the sharp print, including reduced motion.
  useEffect(() => {
    const el = hero.current
    if (!ready || !el) return
    window.dispatchEvent(new Event('cover-developed'))
    let active = true
    const layers = [document.querySelector('.darkroom'), ...el.querySelectorAll('.frames, .live.first')]
    const fades = layers.flatMap((layer) =>
      (layer?.getAnimations?.() ?? []).map((animation) => animation.finished),
    )
    void Promise.allSettled(fades).then(() => {
      if (!active || !el.isConnected) return
      el.toggleAttribute('data-exposed', true)
    })
    return () => {
      active = false
      el.removeAttribute('data-exposed')
    }
  }, [ready])
  // Decode the browser's actual <picture> choice, including the portrait crop.
  // A later click cancels this handoff, leaving the displayed slide untouched.
  useLayoutEffect(() => {
    const img = target.current
    if (!pending || !img) return
    let active = true
    const fail = () => {
      if (!active || !img) return
      if (img.crossOrigin === 'anonymous') {
        // If a media host disallows canvas access, retry as a regular image.
        setOpaque((prev) => new Set(prev).add(photos[request.index].id))
      } else {
        setFailed(true)
        play(false)
      }
    }
    async function develop() {
      if (!img) return
      const source = img.currentSrc
      try {
        await img.decode()
      } catch {
        // A viewport change can replace the resource during decode.
        if (!img.complete || source !== img.currentSrc) return
        if (!img.naturalWidth) return fail()
      }
      if (!active || !img.naturalWidth || source !== img.currentSrc) return
      const { index, direction } = request
      noteDetail(photos[index], img)
      if (index !== current && (location.hash || '#/') === '#/' && !history.state?.light)
        history.replaceState({ ...history.state, slide: index }, '')
      setFailed(false)
      setFrame({ current: index, last: ready ? current : -1, dir: direction, ready: true })
    }
    img.addEventListener('load', develop)
    img.addEventListener('error', fail)
    if (img.complete) {
      if (img.naturalWidth) void develop()
      else if (img.currentSrc) fail()
    }
    return () => {
      active = false
      img.removeEventListener('load', develop)
      img.removeEventListener('error', fail)
    }
  }, [request, pending, current, ready, retries, opaque])

  useLayoutEffect(() => {
    const el = hero.current
    const img = el?.querySelector<HTMLImageElement>('.live img')
    const proof = el?.querySelector<HTMLImageElement>('.cover-proof')
    if (!el || !img || !visible || !photo) return
    if (proof?.crossOrigin === 'anonymous' && proof.naturalWidth) noteProof(firstPhoto)
    const light = ready ? img : proof
    if (!light) return
    const adaptive = photo.cloud || !/^h[1-5]$/.test(photo.id)
    // ResizeObserver always reports the initial size. Avoid sampling the
    // same decoded pixels twice in the first beat of the exposure.
    let sampled = ''
    function meter() {
      if (!el || !img || !light || !light.naturalWidth || !el.clientHeight) return
      const widthNow = el.clientWidth,
        heightNow = el.clientHeight
      const identity = light.currentSrc + ':' + widthNow + 'x' + heightNow
      if (sampled === identity) return
      sampled = identity
      if (adaptive) {
        const frame = widthNow / heightNow
        const previous = framing.current
        // When the first thumbnail is a scaled copy, compose once and hold
        // the same crop during the transition to the full print.
        if (!previous || previous.id !== photo.id || Math.abs(frame - previous.frame) > 0.008) {
          const scaled =
            Math.abs(light.naturalWidth / light.naturalHeight - photo.width / photo.height) < 0.04
          const crop = ready || scaled ? readComposition(light, frame) : undefined
          framing.current = crop ? { id: photo.id, frame, crop } : null
        }
        const plan = framing.current?.crop
        el.toggleAttribute('data-composed', !!plan)
        if (plan) {
          const at = plan.cropX * 100 + '% ' + plan.cropY * 100 + '%'
          img.style.objectPosition = at
          if (proof) proof.style.objectPosition = at
          spillLight(light, plan)
          el.style.setProperty('--mast-left', plan.left * 100 + '%')
          el.style.setProperty('--mast-top', plan.middle * 100 + '%')
          el.style.setProperty('--mast-width', plan.width * 100 + 'vw')
        }
      } else el.removeAttribute('data-composed')
      const previous = ink.current
      const moving = previous?.id === photo.id && previous.motion?.playState === 'running'
      if (!moving) previous?.motion?.cancel()
      const bounds = meterCover(el, light)
      if (!bounds || moving) return
      const title = el.querySelector<HTMLElement>('.mast')!
      const { x, y, width } = bounds
      const position = (ink.current = {
        id: photo.id,
        x,
        y,
        width,
        motion: undefined as Animation | undefined,
      })
      if (!previous || previous.id === photo.id || reduced() || !width) return
      const dx = previous.x - x + (previous.width - width) / 2
      const dy = previous.y - y
      if (Math.hypot(dx, dy) < 12) return
      // When the quiet space changes sides, dissolve the lettering at its
      // old position and refocus it in the new one, never across a subject.
      const from = 'translate(' + dx + 'px,' + dy + 'px) scale(' + previous.width / width + ')'
      position.motion = title.animate(
        [
          { transform: from, opacity: 1 },
          { transform: from, opacity: 0, filter: 'blur(5px)', offset: 0.32 },
          { transform: 'none', opacity: 0, filter: 'blur(8px)', offset: 0.4 },
          { transform: 'none', opacity: 1, filter: 'none' },
        ],
        { duration: 1210, easing: 'ease-in-out' },
      )
    }
    meter()
    const resize = new ResizeObserver(meter)
    resize.observe(el)
    light.addEventListener('load', meter)
    return () => {
      resize.disconnect()
      light.removeEventListener('load', meter)
    }
  }, [visible, ready, current, photo?.id, photo?.src])
  useLayoutEffect(() => {
    const img = hero.current?.querySelector<HTMLImageElement>('.live img')
    if (!glass.current || !img || last < 0 || !ready || reduced()) return
    return throwLight(glass.current, img, dir)
  }, [current, last, ready, dir])

  function move(d: number, automatic = false) {
    if (!automatic) {
      play(false)
      window.dispatchEvent(new Event('cover-photos'))
    }
    if (photos.length < 2) return
    setFailed(false)
    setRequest((prev) => {
      const from = failed && prev.direction !== d ? current : prev.index
      return { index: (from + d + photos.length) % photos.length, direction: d }
    })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        hero.current?.querySelector('.negative-strip')
      )
        return
      if (
        scrollY > innerHeight / 2 ||
        hero.current?.querySelector('.cover-tools[inert]') ||
        document.querySelector('dialog[open],.expanded')
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') move(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!photo) return <div className="empty">还没有照片</div>
  const numbered = photo.title.match(/^(\d{4}-\d{2}-\d{2})(?:\s*[·•]\s*(\d+))?$/)
  const dateOnly = numbered?.[1] === photo.date
  const caption = dateOnly
    ? photo.date.replaceAll('-', '.') + (numbered?.[2] ? ' · ' + numbered[2] : '')
    : photo.title
  const when = dateOnly ? '' : photo.date.replaceAll('-', ' . ')
  return (
    <section
      ref={hero}
      className="hero"
      data-cover={current}
      data-phase={ready ? 'ready' : preview ? 'preview' : 'waiting'}
      aria-busy={pending && !failed}
      aria-label="封面影展"
    >
      <button
        className="finder"
        aria-label={'放大封面 ' + photo.title}
        tabIndex={-1}
        onPointerDown={(e) => {
          tapped.current = false
          if (!e.isPrimary || e.button !== 0) {
            gesture.current = null
            return
          }
          gesture.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            dismiss: !!hero.current?.querySelector('.negative-strip'),
          }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const g = gesture.current
          if (!g || g.id !== e.pointerId || g.aimed || g.dismiss) return
          const dx = e.clientX - g.x
          if (Math.abs(dx) > Math.max(26, 2 * Math.abs(e.clientY - g.y))) {
            g.aimed = true
            anticipate(dx < 0 ? 1 : -1)
          }
        }}
        onPointerCancel={() => {
          gesture.current = null
        }}
        onPointerUp={(e) => {
          const g = gesture.current
          if (!g || g.id !== e.pointerId) return
          gesture.current = null
          const dx = e.clientX - g.x,
            dy = e.clientY - g.y
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.45) move(dx < 0 ? 1 : -1)
          else if (!g.dismiss && Math.hypot(dx, dy) < 9) tapped.current = true
        }}
        onClick={(e) => {
          if (visible && (tapped.current || !e.detail)) {
            if (hero.current?.querySelector('.film-light[data-playing]')) {
              window.dispatchEvent(new Event('cover-photos'))
              return
            }
            tapped.current = false
            if (e.currentTarget.tabIndex < 0)
              hero.current?.querySelector<HTMLButtonElement>('.frame-info')?.focus({ preventScroll: true })
            open(photos, current)
          }
        }}
      />
      <div className={'frames ' + (dir > 0 ? 'forward' : 'reverse')}>
        <canvas ref={glass} className="iris-projection" hidden aria-hidden />
        {last < 0 && firstPhoto.cloud && firstPhoto.thumb !== firstPhoto.src && (!ready || preview) && (
          <div className="proof-print" aria-hidden>
            <canvas className="cover-glow" width="54" height="48" />
            <FirstPicture
              key={String(proofOpaque)}
              photo={firstPhoto}
              preview={setPreview}
              failed={setProofOpaque}
            >
              <img
                className="cover-proof"
                crossOrigin={proofOpaque ? undefined : 'anonymous'}
                onError={() => setProofOpaque(true)}
                src={firstPhoto.thumb}
                alt=""
                fetchPriority="high"
                draggable={false}
                onLoad={() => setPreview(true)}
              />
            </FirstPicture>
          </div>
        )}
        {photos.map((p, i) =>
          i === last ||
          i === current ||
          i === request.index ||
          (last < 0 && aim === i) ||
          (neighbours &&
            (i === (current + 1) % photos.length ||
              (browsing && i === (current + photos.length - 1) % photos.length))) ? (
            <div
              className={
                i === current ? 'live ' + (last < 0 ? 'first' : '') : i === last ? 'after' : 'standby'
              }
              key={p.id}
              onAnimationEnd={(event) => {
                if (event.animationName === 'focus-cover') setPreview(false)
              }}
            >
              {(p.cloud || !/^h[1-5]$/.test(p.id)) && (
                <canvas className="cover-glow" aria-hidden width="54" height="48" />
              )}
              <FirstPicture
                key={(retries[i] || 0) + '-' + opaque.has(p.id)}
                photo={p}
                target={i === request.index ? target : undefined}
                alt={i === current ? p.title : ''}
                source={p.cloud && ready && i === current ? p.id : undefined}
              >
                {!p.cloud && p.id === 'h2' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/forest.webp" />
                )}
                {!p.cloud && p.id === 'h1' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/sky.webp" />
                )}
                <img
                  onLoad={(e) => noteDetail(p, e.currentTarget)}
                  data-print-source={p.cloud && ready && i === current ? p.id : undefined}
                  ref={i === request.index ? target : null}
                  crossOrigin={p.cloud && !opaque.has(p.id) ? 'anonymous' : undefined}
                  className={p.cloud ? undefined : 'photo-' + p.id}
                  src={p.cloud ? p.src : undefined}
                  srcSet={p.cloud && typeof p.metadata?.srcSet === 'string' ? p.metadata.srcSet : undefined}
                  sizes={coverSizes(p)}
                  decoding="async"
                  alt={i === current ? p.title : ''}
                  draggable="false"
                  fetchPriority={i === request.index ? 'high' : 'low'}
                />
              </FirstPicture>
            </div>
          ) : null,
        )}
      </div>
      <LightAir />
      <div className="cover-tools">
        <div className="mast-layer">{visible && <Title />}</div>
        {failed && (
          <button
            className="retry-cover"
            onClick={() => {
              setFailed(false)
              setRetries((prev) => ({ ...prev, [request.index]: (prev[request.index] || 0) + 1 }))
            }}
          >
            封面未能载入，点击重试
          </button>
        )}
        {photos.length > 1 && (
          <CoverDial
            photos={photos}
            index={current}
            playing={playing}
            play={play}
            busy={pending || failed}
            turning={ready && pending && !failed ? request.index : undefined}
            move={move}
            anticipate={anticipate}
            pick={(index) => {
              play(false)
              setFailed(false)
              setRequest({ index, direction: index < current ? -1 : 1 })
            }}
          />
        )}
        <button
          className="scroll"
          aria-label="往下看，走进小小的镜头"
          onClick={() =>
            document.querySelector('.story')?.scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth' })
          }
        >
          <svg
            viewBox="0 0 72 60"
            stroke="currentColor"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path className="fold-trail" strokeDasharray="2 5" d="M15 3C23 9 48 15 46 6C44-1 29 9 36 24" />
          </svg>
          <svg
            className="fold-arrow"
            viewBox="0 0 72 60"
            stroke="currentColor"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path fill="#ffda76" stroke="#ffda76" d="M15 22L37 33L59 21L36 53L32 36Z" />
            <path fill="currentColor" d="M15 22L37 33L32 36Z" />
            <path stroke="#534129" strokeOpacity=".61" d="M32 36L59 21M36 53L36 34" />
            <path d="M32 36L15 22L37 33L59 21L36 53" />
          </svg>
        </button>
        <div className="film-aperture">
          <button
            className="film-expand"
            aria-label="全幅观看短片"
            aria-haspopup="dialog"
            onClick={() => window.dispatchEvent(new Event('open-short'))}
          >
            <i className="film-clock" aria-hidden>
              <svg viewBox="0 0 42 42" fill="none" stroke="currentColor" strokeWidth=".95">
                <circle opacity=".55" cx="21" cy="21" r="19" />
                <circle
                  pathLength="1"
                  strokeDasharray="1"
                  strokeDashoffset="1"
                  strokeLinecap="round"
                  cx="21"
                  cy="21"
                  r="19"
                  stroke="#ffdb78"
                  strokeWidth="2.25"
                />
              </svg>
              <Maximize size={16} strokeWidth={1.55} />
            </i>
            <span>看全幅</span>
          </button>
          <button
            className="film-return"
            aria-label="切回封面照片"
            onClick={() => window.dispatchEvent(new Event('cover-photos'))}
          >
            <span>看照片</span>
            <Images size={21} strokeWidth={1.35} />
          </button>
        </div>
        <button
          className="frame-info"
          onClick={() => open(photos, current)}
          aria-label={'查看原幅 ' + caption + ' ' + when}
        >
          <span key={photo.id} aria-live="polite" className={dateOnly ? 'frame-date' : undefined}>
            {caption}
            {when && <small>{when}</small>}
          </span>
          <Scan strokeWidth={1.35} />
        </button>
      </div>
    </section>
  )
}
// Pull focus once as the type reaches the frame. After that, the reader can
// stop, reverse direction or return from an album without losing the text.
function observeHomeText(root: HTMLElement, labels: string) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  if (preference.matches) return
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.hasAttribute('data-ink')) continue
      observer.unobserve(target)
      target.setAttribute('data-ink', 'revealing')
    }
  })
  const restoredY = history.state?.y || 0
  const text = root.querySelectorAll(labels)
  for (const el of text) {
    if (restoredY && el.getBoundingClientRect().top + scrollY < restoredY + innerHeight) continue
    el.setAttribute('data-ink', 'waiting')
    observer.observe(el)
  }
  // Tab can move to a link before it scrolls into view. Keep its label
  // legible immediately, even after focus moves to the next control.
  function onFocus(event: FocusEvent) {
    const link = (event.target as Element).closest('a')
    if (!link) return
    for (const el of text) {
      if (!link.contains(el) && !el.contains(link)) continue
      observer.unobserve(el)
      el.removeAttribute('data-ink')
    }
  }
  function clear() {
    observer.disconnect()
    root.removeEventListener('focusin', onFocus)
    preference.removeEventListener('change', clear)
    text.forEach((el) => el.removeAttribute('data-ink'))
  }
  root.addEventListener('focusin', onFocus)
  preference.addEventListener('change', clear)
  return clear
}

// Observe the two parts independently. The later chapters can arrive
// during a scroll without replaying the introduction or resetting its fold.
function observePaper(root: HTMLElement, pages: string, labels: string) {
  const clear = observeHomeText(root, labels)
  const ambient = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries)
        target.toggleAttribute('data-resting', !isIntersecting)
    },
    { rootMargin: '0px 0px -1px' },
  )
  root.querySelectorAll(pages).forEach((el) => ambient.observe(el))
  return () => {
    clear?.()
    ambient.disconnect()
  }
}

const Hero = memo(Cover)

// Keep the first paint independent of the entire long page beneath it.
// Returning to a position (including Back from another room) never stages.
// A key press or gesture gets the real page before its first scroll.
function useBelowFold() {
  const [show, reveal] = useState(() => !!history.state?.y || !!scrollY)
  const [mounted, prepare] = useState(show)
  const [developed, finish] = useState(show)
  const schedule = useRef<(() => void) | null>(null)
  const onFirst = useCallback((sharp: boolean) => {
    // Lazy loading still covers the next screen on many phones. On a slow
    // or metered connection keep the paper in place until the first scroll.
    if (sharp) {
      finish(true)
      if (canPrefetch()) prepare(true)
    }
    schedule.current?.()
  }, [])
  useLayoutEffect(() => {
    if (show) return
    const events = ['scroll', 'keydown', 'wheel', 'pointerdown', 'touchstart']
    let frame = 0
    const cancel = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      schedule.current = null
      for (const event of events) window.removeEventListener(event, showPage, true)
    }
    const showPage = () => {
      cancel()
      reveal(true)
    }
    const afterPaint = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(showPage)
        })
    }
    schedule.current = afterPaint
    // Slow networks must not keep the rest of the document out of reach.
    const timer = window.setTimeout(afterPaint, 1250)
    for (const event of events) window.addEventListener(event, showPage, { capture: true, passive: true })
    return cancel
  }, [show])
  useLayoutEffect(() => {
    if (mounted) return
    const scroll = () => prepare(true)
    window.addEventListener('scroll', scroll, { once: true, passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [mounted])
  return { staged: show, mounted, developed, onFirst }
}

export function Home({ photos, open, settings }: GalleryProps & { settings: Settings }) {
  const covers = useMemo(() => {
    const chosen = chosenCovers(photos, settings.covers)
    return chosen.length ? chosen : cloud ? opening : photos.slice(0, 5)
  }, [photos, settings.covers])
  // Editing copy must not restart the opening. A replaced media file,
  // including a changed responsive set under the same ID, needs a new decode.
  const coverKey = useMemo(
    () => JSON.stringify(covers.map((p) => [p.id, p.src, p.thumb, p.metadata?.srcSet, p.width, p.height])),
    [covers],
  )
  const wrapper = useRef<HTMLDivElement>(null)
  // Nearby off-screen pictures can still steal bandwidth from the cover
  // despite loading="lazy". Keep their geometry, activate on scroll or decode.
  const { staged, mounted, developed, onFirst } = useBelowFold()
  const motion = useHomeMotion(staged && developed)
  const { album, notice, retry, tried } = useHomeAlbum(staged && (developed || mounted))
  const chapters = staged && album
  // The two introductory screens already restore short scrolls. Reserve
  // the rest before RoutePosition runs, without making the cover wait for
  // the lower album. Never scroll again when those pages arrive.
  const [bookmark] = useState(() => {
    const y = history.state?.y
    return Number.isFinite(y) && y > innerHeight ? Number(y) : 0
  })
  // Sorting shooting days and pairing the two viewpoints serves only
  // the chapters below. Keep those passes off the first photo's paint.
  const { pairs, picks, ribbon } = useMemo(
    () => (staged ? sequence(photos, settings.covers) : { pairs: [], picks: [], ribbon: [] }),
    [staged, photos, settings.covers],
  )
  useEffect(() => {
    const hero = wrapper.current?.querySelector<HTMLElement>('.hero')
    if (hero && motion && developed) return motion.windOnCover(hero)
  }, [motion, developed, coverKey])
  const hasPair = pairs.length > 0
  const gates = useRef<HTMLElement>(null)
  const nearGates = useApproach(gates, !!chapters && !hasPair, 0.82)
  const hasRibbon = ribbon.length >= 4
  useLayoutEffect(() => {
    if (staged) return observePaper(wrapper.current!, '.story, .hero', '.story-note > em, .story-note p span')
  }, [staged, coverKey])
  useLayoutEffect(() => {
    if (!chapters) return
    return observePaper(
      wrapper.current!,
      '.ribbon, .indexes, .duet, .departure',
      '.duet-heading > em, .duet-heading > h2, .duet-legend, .duet-credit, .gate div, .ribbon-head a > *, .departure-name > *, .indexes a span',
    )
  }, [chapters, hasPair, hasRibbon])
  useLayoutEffect(() => {
    if (!chapters || !motion || history.state?.y) return
    // Never hide an already visible desk under the reader's hand.
    const desk = wrapper.current!.querySelector('.indexes')
    if (!desk || desk.getBoundingClientRect().top < innerHeight) return
    const media = motion.gsap.matchMedia(wrapper)
    media.add('(prefers-reduced-motion: no-preference)', () => {
      motion.gsap.from('.indexes .desk-object', {
        rotation: -10,
        yPercent: 22,
        opacity: 0,
        stagger: 0.17,
        duration: 0.78,
        ease: 'power2.out',
        scrollTrigger: { trigger: desk, start: 'top 94%', once: true },
      })
    })
    return () => media.revert()
  }, [chapters, motion])
  useLayoutEffect(() => {
    if (!staged || !covers.length) return
    if (!motion) return bridgeOpening(wrapper.current!)
    const { gsap, ScrollTrigger } = motion
    return afterOpeningFrame(() => {
      const media = gsap.matchMedia(wrapper)
      media.add('(prefers-reduced-motion: no-preference)', () => {
        const path = coverScroll(wrapper.current!)
        path.measure()
        const trigger = ScrollTrigger.create({
          trigger: path.start,
          start: 'top top',
          endTrigger: path.end,
          end: 'top top',
          invalidateOnRefresh: true,
          onUpdate: ({ progress }) => path.render(progress),
          onRefresh: ({ progress }) => {
            path.measure()
            path.render(progress, true)
          },
        })
        path.render(trigger.progress)
        return () => {
          trigger.kill()
          path.clear()
        }
      })
      return () => media.revert()
    })
  }, [staged, coverKey, pairs.length, photos, motion])
  return (
    <div
      className="home"
      ref={wrapper}
      data-still={!motion || undefined}
      data-staging={!mounted || undefined}
    >
      <div className="prologue">
        <div className="print-path">
          <Hero key={coverKey} photos={covers} open={open} onFirst={onFirst} />
        </div>
        {staged ? (
          <StoryAlbum
            photos={photos}
            open={open}
            intro={settings.intro}
            picks={picks}
            covers={covers}
            mounted={mounted}
          />
        ) : (
          <section className="story" aria-hidden="true" />
        )}
      </div>
      {chapters && (
        <>
          <chapters.Diptychs pairs={pairs} open={open} photos={photos} />
          {!hasPair && (
            <section ref={gates} className="gates">
              {[
                ['teacher', '我的镜头', 'Through my eyes', 'h2'],
                ['kids', '小小摄影师', 'Through their eyes', 'k1'],
              ].map(([path, title, en, id]) => {
                const photo =
                  photos.find((p) => p.id === id && p.category === path) ||
                  photos.find((p) => p.category === path)
                return (
                  <a className="gate" href={'#/' + path} key={path}>
                    {photo && (
                      <picture>
                        {nearGates ? (
                          <PrintDetail
                            key={photo.src}
                            photo={photo}
                            width={photo.width}
                            height={photo.height}
                            sizes="(max-width: 700px) 86vw, 40vw"
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <img width={photo.width} height={photo.height} alt="" />
                        )}
                      </picture>
                    )}
                    <div>
                      <em>{en}</em>
                      <h2>
                        {title} <ArrowUpRight />
                      </h2>
                    </div>
                  </a>
                )
              })}
            </section>
          )}
          <chapters.PhotoRibbon Sunlight={Sunlight} photos={ribbon} open={open} />
          <chapters.Departure photos={photos} />
          <chapters.HomeLinks photos={photos} />
        </>
      )}
      {(notice || bookmark > 0) && !chapters && (
        <div style={bookmark ? { minHeight: 'calc(' + bookmark + 'px + 100lvh - 200svh)' } : undefined}>
          <div className="album-notice" role="status" data-loading={notice !== 'failed' || undefined}>
            <Images size={36} strokeWidth={1.15} aria-hidden />
            <span>
              {notice === 'failed'
                ? '暂时没能载入后面的相册'
                : bookmark
                  ? '正在翻到上次读到的地方…'
                  : '正在载入后面的相册…'}
            </span>
            <div>
              {(notice === 'failed' || notice === 'retrying') && (
                <button onClick={retry} disabled={notice === 'retrying'}>
                  重试载入相册
                </button>
              )}
              {(notice === 'slow' || (tried && notice === 'failed')) && (
                <button onClick={() => location.reload()}>刷新页面</button>
              )}
              {bookmark > 0 && (
                <button
                  onClick={() => {
                    document.querySelector<HTMLAnchorElement>('.brand')?.focus({ preventScroll: true })
                    window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' })
                  }}
                >
                  先看封面
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
