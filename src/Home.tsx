import { useEffect, useMemo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, Scan, Images } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import './home.css'
import { opening as openingMusic } from './cue'
import { Title } from './Marks'
import CoverDial from './CoverDial'
import { HomeLinks } from './HomeLinks'
import { Diptychs } from './Diptychs'
import { sequence } from './homeSequence'
import { meterCover } from './coverLight'
import { throwLight } from './aperture'
import { readComposition, spillLight, type Framing } from './coverComposition'
import './opening.css'
import './prologue.css'
import { useApproach } from './useApproach'
import { useAdjacent } from './useAdjacent'
import { PhotoRibbon } from './PhotoRibbon'
import { LightAir } from './LightAir'
import { Sunlight } from './Sunlight'
import type { Photo, GalleryProps, Settings } from './types'
import { cloud } from './cloud/environment'
import { seed, defaults } from './seed'
const opening = defaults.covers.map((id) => seed.find((p) => p.id === id)!)
gsap.registerPlugin(ScrollTrigger)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function Hero({ photos, open, onFirst }: GalleryProps & { onFirst: (settled: boolean) => void }) {
  const [frame, setFrame] = useState(() => ({
    current: Math.min(history.state?.slide || 0, photos.length - 1),
    last: -1,
    dir: 1,
    ready: false,
  }))
  const { last, current, dir, ready } = frame
  const [request, setRequest] = useState({ index: current, direction: 1 })
  const [retries, setRetries] = useState<Record<number, number>>({})
  const firstPhoto = useRef(photos[current]).current
  const [failed, setFailed] = useState(false)
  const [preview, setPreview] = useState(false)
  const [proofOpaque, setProofOpaque] = useState(false)
  const framing = useRef<{ id: string; frame: number; crop: Framing } | null>(null)
  const ink = useRef<{ id: string; x: number; y: number; width: number; motion?: Animation } | null>(null)
  const glass = useRef<HTMLCanvasElement>(null)
  const target = useRef<HTMLImageElement>(null)
  const hero = useRef<HTMLElement>(null)
  const [opaque, setOpaque] = useState<Set<string>>(() => new Set())
  const [playing, play] = useState(false)
  const gesture = useRef<{ id: number; x: number; y: number; dismiss: boolean } | null>(null)
  const tapped = useRef(false)
  const photo = photos[current]
  const visible = ready || preview
  const neighbours = useAdjacent(ready && request.index === current && photos.length > 1, photo?.id, 1480)
  const pending = !ready || request.index !== current

  useEffect(() => {
    if (ready || failed || !photo) onFirst(true)
  }, [ready, failed, photo, onFirst])
  // The thumbnail may arrive seconds before the full exposure. Wait for
  // both the iris reveal and the sharp print, including reduced motion.
  useEffect(() => {
    const el = hero.current
    if (!ready || !el) return
    openingMusic('prepare')
    let active = true
    const layers = [document.querySelector('.darkroom'), ...el.querySelectorAll('.frames, .live.first')]
    const fades = layers.flatMap((layer) =>
      (layer?.getAnimations?.() ?? []).map((animation) => animation.finished),
    )
    void Promise.allSettled(fades).then(() => {
      if (!active || !el.isConnected) return
      el.toggleAttribute('data-exposed', true)
      openingMusic('play')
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
      if (index !== current && !history.state?.light)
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
    const light = ready ? img : proof
    if (!light) return
    const adaptive = photo.cloud || !/^h[1-5]$/.test(photo.id)
    let lit: string | undefined
    function meter() {
      if (!el || !img || !light || !light.naturalWidth || !el.clientHeight) return
      if (adaptive) {
        const frame = el.clientWidth / el.clientHeight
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
          const identity = img.currentSrc + frame
          if (ready && lit !== identity) {
            spillLight(img, plan)
            lit = identity
          }
          el.style.setProperty('--mast-left', plan.left * 100 + '%')
          el.style.setProperty('--mast-top', plan.middle * 100 + '%')
          el.style.setProperty('--mast-width', plan.width * 100 + 'vw')
        }
      } else el.removeAttribute('data-composed')
      meterCover(el, light)
      const title = el.querySelector<HTMLElement>('.mast')
      if (!title) return
      const previous = ink.current
      if (previous?.id === photo.id && previous.motion?.playState === 'running') return
      previous?.motion?.cancel()
      const { x, y, width } = title.getBoundingClientRect()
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
        hero.current?.hasAttribute('data-print') ||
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
            if (!hero.current?.hasAttribute('data-print'))
              hero.current?.querySelector<HTMLButtonElement>('.frame-info')?.focus({ preventScroll: true })
            open(photos, current)
          }
        }}
      />
      <div className={'frames ' + (dir > 0 ? 'forward' : 'reverse')}>
        <canvas ref={glass} className="iris-projection" hidden aria-hidden />
        {last < 0 && firstPhoto.cloud && firstPhoto.thumb !== firstPhoto.src && (!ready || preview) && (
          <img
            className="cover-proof"
            key={String(proofOpaque)}
            crossOrigin={proofOpaque ? undefined : 'anonymous'}
            onError={() => setProofOpaque(true)}
            src={firstPhoto.thumb}
            alt=""
            fetchPriority="high"
            draggable={false}
            onLoad={() => setPreview(true)}
          />
        )}
        {photos.map((p, i) =>
          i === last ||
          i === current ||
          i === request.index ||
          (neighbours &&
            (i === (current + 1) % photos.length || i === (current + photos.length - 1) % photos.length)) ? (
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
              <picture>
                {!p.cloud && p.id === 'h2' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/forest.webp" />
                )}
                {!p.cloud && p.id === 'h1' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/sky.webp" />
                )}
                <img
                  key={(retries[i] || 0) + '-' + opaque.has(p.id)}
                  ref={i === request.index ? target : null}
                  crossOrigin={p.cloud && !opaque.has(p.id) ? 'anonymous' : undefined}
                  className={p.cloud ? undefined : 'photo-' + p.id}
                  src={p.src}
                  srcSet={p.cloud && typeof p.metadata?.srcSet === 'string' ? p.metadata.srcSet : undefined}
                  sizes={'max(100vw, ' + Math.ceil((100 * p.width) / p.height) + 'vh)'}
                  decoding="async"
                  alt={i === current ? p.title : ''}
                  draggable="false"
                  fetchPriority={i === request.index ? 'high' : 'low'}
                />
              </picture>
            </div>
          ) : null,
        )}
      </div>
      {visible && <LightAir />}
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
            move={move}
            pick={(index) => {
              play(false)
              setFailed(false)
              setRequest({ index, direction: index < current ? -1 : 1 })
            }}
          />
        )}
        <button
          className="scroll"
          onClick={() =>
            document.querySelector('.story')?.scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth' })
          }
        >
          SCROLL
          <i />
        </button>
        <button
          className="film-return"
          aria-label="切回封面照片"
          onClick={() => window.dispatchEvent(new Event('cover-photos'))}
        >
          <span>看照片</span>
          <Images size={21} strokeWidth={1.35} />
        </button>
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
function Flight() {
  const flight = useRef<SVGSVGElement>(null)
  const trail = 'M0 101 C127 165 295 103 271 45 C246 -12 171 53 239 91 S437 148 603 17'
  useLayoutEffect(() => {
    const svg = flight.current!
    const path = svg.querySelector<SVGPathElement>('mask path')!
    const plane = svg.querySelector('g')!
    const length = path.getTotalLength()
    const move = (progress: number) => {
      const distance = progress * length
      const { x, y } = path.getPointAtLength(distance)
      const ahead = path.getPointAtLength(distance + 1)
      const angle = (Math.atan2(ahead.y - y, ahead.x - x) * 180) / Math.PI
      plane.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + angle + ')')
      path.setAttribute('stroke-dashoffset', String(1 - progress))
    }
    const match = gsap.matchMedia()
    move(0.995)
    match.add('(prefers-reduced-motion: no-preference)', () => {
      const state = { progress: 0.01 }
      move(state.progress)
      gsap.to(state, {
        progress: 0.995,
        duration: 0.92,
        ease: 'sine.inOut',
        onUpdate: () => move(state.progress),
        scrollTrigger: {
          trigger: svg,
          start: 'center 98%',
          toggleActions: 'play none none reverse',
        },
      })
      return () => move(0.995)
    })
    return () => match.revert()
  }, [])
  return (
    <svg className="flight" viewBox="-25 -20 680 178" ref={flight} aria-hidden="true" fill="none">
      <defs>
        <mask id="flight-ink">
          <path pathLength="1" strokeDasharray="1" d={trail} stroke="white" strokeWidth="6" />
        </mask>
      </defs>
      <path
        mask="url(#flight-ink)"
        d={trail}
        stroke="#728e9f"
        strokeWidth="1.7"
        strokeDasharray="5 9"
        strokeLinecap="round"
      />
      <g stroke="#5481a1" strokeWidth="2" strokeLinejoin="round">
        <path d="M-16 -23L37 0L-16 23L-8 4L-15 0L-7 -5Z" fill="#fff" />
        <path d="M-8 4L37 0L-7 -5L-15 0Z" fill="#f8d584" />
        <path d="M-15 0L37 0" />
      </g>
    </svg>
  )
}

// Pull focus once as the type reaches the frame. After that, the reader can
// stop, reverse direction or return from an album without losing the text.
function observeHomeText(root: HTMLElement) {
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
  const text = root.querySelectorAll(
    '.story-note > em, .story-note p span, .duet-heading > em, .duet-heading > h2, .duet-legend, .duet-credit, .gate div, .ribbon-head a > *, .indexes a span',
  )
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

export function Home({ photos, open, settings }: GalleryProps & { settings: Settings }) {
  const byId = new Map(photos.map((p) => [p.id, p]))
  const chosen = settings.covers.map((id) => byId.get(id)).filter((p): p is Photo => !!p)
  const covers = chosen.length ? chosen : cloud ? opening : photos.slice(0, 5)
  const coverKey = covers.map((p) => p.id).join(',')
  const { pairs, picks, ribbon } = useMemo(() => sequence(photos, settings.covers), [photos, settings.covers])
  const wrapper = useRef<HTMLDivElement>(null)
  // Nearby off-screen pictures can still steal bandwidth from the cover
  // despite loading="lazy". Keep their geometry, activate on scroll or decode.
  const [mounted, prepareStory] = useState(() => (history.state?.y ?? 0) > 0)
  useEffect(() => {
    if (mounted) return
    const reveal = () => prepareStory(true)
    window.addEventListener('scroll', reveal, { once: true, passive: true })
    return () => window.removeEventListener('scroll', reveal)
  }, [mounted])
  const hasPair = pairs.length > 0
  const gates = useRef<HTMLElement>(null)
  const nearGates = useApproach(gates, !hasPair, 0.82)
  const hasRibbon = ribbon.length >= 4
  useLayoutEffect(() => {
    const ambient = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries)
        target.toggleAttribute('data-resting', !isIntersecting)
    })
    wrapper.current?.querySelectorAll('.sunlight, .hero, .indexes').forEach((el) => ambient.observe(el))
    return () => ambient.disconnect()
  }, [hasRibbon])
  useLayoutEffect(() => observeHomeText(wrapper.current!), [hasPair, hasRibbon])
  useLayoutEffect(() => {
    if (!covers.length) return
    const media = gsap.matchMedia(wrapper)
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const hero = wrapper.current!.querySelector<HTMLElement>('.hero')!
      const finder = hero.querySelector<HTMLButtonElement>('.finder')!
      const tools = hero.querySelector<HTMLElement>('.cover-tools')!
      // One print all the way from the opening shot to the page. The
      // wrapper ends exactly one viewport later, even with a long intro.
      const print = (small: boolean) => {
        if (small === hero.hasAttribute('data-print')) return
        hero.toggleAttribute('data-print', small)
        tools.inert = small
        finder.tabIndex = small ? 0 : -1
      }
      const travel = gsap.timeline({
        scrollTrigger: {
          trigger: '.prologue',
          start: 'top top',
          endTrigger: '.story',
          end: 'top top',
          invalidateOnRefresh: true,
          scrub: true,
          onUpdate: ({ progress }) => print(progress > 0.2),
          onRefresh: ({ progress }) => print(progress > 0.2),
        },
      })
      travel
        .to(tools, { opacity: 0, yPercent: -3, duration: 0.205, ease: 'power1.out' }, 0)
        .to(
          hero,
          {
            duration: 0.76,
            scale: () =>
              innerHeight <= 500 ? 0.166 : innerHeight < 670 ? 0.18 : innerWidth < 610 ? 0.218 : 0.205,
            ease: 'power2.inOut',
          },
          0,
        )
        .to(hero, { rotation: 3.65, duration: 0.5, ease: 'power2.inOut' }, 0)
        .to(hero, { rotation: -2.9, duration: 0.36, ease: 'sine.inOut' }, 0.5)
        .to(
          hero,
          {
            yPercent: () =>
              innerHeight <= 500
                ? -50 + Math.max(0.257, 67 / innerHeight + 0.097) * 100
                : innerWidth < 610
                  ? -26
                  : innerHeight < 700
                    ? -25.5
                    : -27.5,
            duration: 0.55,
            ease: 'power1.in',
          },
          0.45,
        )
        .to('.frames', { scale: 1.064, yPercent: 1.8, duration: 0.68, ease: 'power2.out' }, 0)
      gsap.utils.toArray<HTMLElement>('.memory').forEach((el, i) => {
        const side = i % 2 ? 1 : -1
        const high = i === 0 || i === 3
        travel.from(
          el,
          {
            xPercent: side * (high ? -104 : 41),
            y: () => -hero.offsetHeight * (high ? (i === 0 ? 0.34 : 0.52) : 0.6),
            z: high ? -340 : -180,
            rotation: side * (high ? 19 : 11),
            rotationY: -side * 39,
            ease: high ? 'sine.out' : 'power2.out',
            duration: high ? 0.66 : 0.51,
          },
          high ? 0.16 : 0.31,
        )
      })
      travel.to({}, { duration: 1 }, 0)
      if (!history.state?.y)
        gsap.from('.indexes .desk-object', {
          rotation: -10,
          yPercent: 22,
          opacity: 0,
          stagger: 0.17,
          duration: 0.78,
          ease: 'power2.out',
          scrollTrigger: { trigger: '.indexes', start: 'top 94%', once: true },
        })
      return () => print(false)
    })
    return () => media.revert()
  }, [coverKey, pairs.length, photos])
  return (
    <div className="home" ref={wrapper} data-staging={!mounted || undefined}>
      <div className="prologue">
        <div className="print-path">
          <Hero key={coverKey} photos={covers} open={open} onFirst={prepareStory} />
        </div>
        <section className="story">
          <Sunlight />
          {picks.map(
            (p, i) =>
              p && (
                <button
                  className={'memory m' + i}
                  key={i}
                  style={{ '--ratio': p.width / p.height } as CSSProperties}
                  onClick={() => open(photos, photos.indexOf(p))}
                  aria-label={'查看原幅，' + p.title}
                >
                  <img
                    data-print-source={p.id}
                    src={mounted ? p.thumb : undefined}
                    srcSet={
                      mounted && !covers.includes(p) && typeof p.metadata?.srcSet === 'string'
                        ? p.metadata.srcSet
                        : undefined
                    }
                    sizes="(max-width: 600px) 30vw, (max-width: 850px) 22vw, 18vw"
                    loading="lazy"
                    fetchPriority="low"
                    alt=""
                  />
                </button>
              ),
          )}
          <div className="story-note">
            <em>Childhood in Light</em>
            <p>
              {settings.intro.split(/\r?\n/).map((line, i) => (
                <span key={i} style={{ '--line': Math.min(i, 3) } as CSSProperties}>
                  {line || <br />}
                </span>
              ))}
            </p>
            <Flight />
          </div>
        </section>
      </div>
      <Diptychs pairs={pairs} open={open} photos={photos} />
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
                    <img
                      width={photo.width}
                      height={photo.height}
                      src={nearGates ? photo.src : undefined}
                      srcSet={
                        nearGates && typeof photo.metadata?.srcSet === 'string'
                          ? photo.metadata.srcSet
                          : undefined
                      }
                      sizes="(max-width: 700px) 86vw, 40vw"
                      alt=""
                      loading="lazy"
                    />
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
      <PhotoRibbon photos={ribbon} open={open} />
      <HomeLinks photos={photos} />
    </div>
  )
}
