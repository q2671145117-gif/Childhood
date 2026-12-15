import { useEffect, useMemo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan, MailOpen, ChevronDown } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Title } from './Marks'
import { HomeLinks } from './HomeLinks'
import { Diptychs } from './Diptychs'
import { sequence } from './homeSequence'
import { meterCover } from './coverLight'
import { canPrefetch } from './network'
import { PhotoRibbon } from './PhotoRibbon'
import { Sunlight } from './Sunlight'
import type { Photo, GalleryProps, Settings } from './types'
import { cloud } from './cloud/environment'
import { seed, defaults } from './seed'
const opening = defaults.covers.map((id) => seed.find((p) => p.id === id)!)
gsap.registerPlugin(ScrollTrigger)
const pad = (i: number) => String(i).padStart(2, '0')
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function Hero({ photos, open }: GalleryProps) {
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
  const target = useRef<HTMLImageElement>(null)
  const hero = useRef<HTMLElement>(null)
  const [opaque, setOpaque] = useState<Set<string>>(() => new Set())
  const gesture = useRef<number[] | null>(null)
  const photo = photos[current]
  const visible = ready || preview
  const pending = !ready || request.index !== current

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
      } else setFailed(true)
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
    if (!el || !img || !ready) return
    const meter = () => meterCover(el, img)
    // Only re-meter after a resize, a change in art direction, or a new cover.
    const resize = new ResizeObserver(meter)
    resize.observe(el)
    img.addEventListener('load', meter)
    el.addEventListener('transitionend', onPosition)
    function onPosition(event: TransitionEvent) {
      if (event.propertyName === 'left' && (event.target as Element).matches('.mast')) meter()
    }
    return () => {
      resize.disconnect()
      img.removeEventListener('load', meter)
      el.removeEventListener('transitionend', onPosition)
    }
  }, [ready, current, photo?.src])

  function move(d: number) {
    if (photos.length < 2) return
    setFailed(false)
    setRequest((prev) => {
      const from = failed && prev.direction !== d ? current : prev.index
      return { index: (from + d + photos.length) % photos.length, direction: d }
    })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (scrollY > innerHeight / 2 || document.querySelector('dialog[open],.expanded')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') move(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!photo) return <div className="empty">还没有照片</div>
  const numbered = photo.title.match(/^(\d{4}-\d{2}-\d{2})(?:\s*[·•]\s*(\d+))?$/)
  const dateOnly = numbered?.[1] === photo.date
  return (
    <section
      ref={hero}
      className="hero"
      data-phase={ready ? 'ready' : preview ? 'preview' : 'waiting'}
      aria-busy={pending && !failed}
      aria-label="封面影展"
      onTouchStart={(e) => {
        gesture.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null
      }}
      onTouchEnd={(e) => {
        if (!gesture.current) return
        const dx = e.changedTouches[0].clientX - gesture.current[0],
          dy = e.changedTouches[0].clientY - gesture.current[1]
        gesture.current = null
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1)
      }}
    >
      <div className={'frames ' + (dir > 0 ? 'forward' : 'reverse')}>
        {last < 0 && firstPhoto.cloud && firstPhoto.thumb !== firstPhoto.src && (!ready || preview) && (
          <img
            className="cover-proof"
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
          (ready &&
            canPrefetch() &&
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
        <div className="switch">
          <button aria-label="上一张封面" onClick={() => move(-1)}>
            <ArrowLeft />
          </button>
          <button aria-label="下一张封面" onClick={() => move(1)}>
            <ArrowRight />
          </button>
          <span>{pad(current + 1)}</span>
          <div className="meter">
            <i style={{ width: ((current + 1) / photos.length) * 100 + '%' }} />
          </div>
          <span>{pad(photos.length)}</span>
        </div>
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
        className="frame-info"
        onClick={() => open(photos, current)}
        aria-label={'查看原幅 ' + photo.title}
      >
        <span key={photo.id} aria-live="polite" className={dateOnly ? 'frame-date' : undefined}>
          {dateOnly
            ? photo.date.replaceAll('-', '.') + (numbered?.[2] ? ' · ' + numbered[2] : '')
            : photo.title}
          {!dateOnly && <small>{photo.date.replaceAll('-', ' . ')}</small>}
        </span>
        <Scan strokeWidth={1.35} />
      </button>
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
    '.story-note > em, .story-note p span, .duet-heading > *, .duet-legend, .duet-credit, .gate div, .ribbon-head a > *, .indexes a span',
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
  const hasPair = pairs.length > 0
  const hasRibbon = ribbon.length >= 4
  useLayoutEffect(() => {
    const ambient = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries)
        target.toggleAttribute('data-resting', !isIntersecting)
    })
    wrapper.current?.querySelectorAll('.sunlight, .hero').forEach((el) => ambient.observe(el))
    return () => ambient.disconnect()
  }, [hasRibbon])
  useLayoutEffect(() => observeHomeText(wrapper.current!), [hasPair, hasRibbon])
  useLayoutEffect(() => {
    if (!covers.length) return
    const media = gsap.matchMedia(wrapper)
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.to('.frames', {
        yPercent: 23,
        scale: 1.06,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
      })
      gsap.to('.mast-layer', {
        yPercent: -10,
        opacity: 0,
        rotation: -6,
        scrollTrigger: { trigger: '.hero', start: 'top top', end: '55% top', scrub: true },
      })
      // Finish the entrance before the story reaches the header. Its resting
      // layout also works without JS animations or with reduced motion.
      gsap.utils.toArray<HTMLElement>('.memory').forEach((el, i) => {
        const side = i % 2 ? 1 : -1
        const high = i === 0 || i === 3
        gsap.from(el, {
          xPercent: side * (high ? 65 : 48),
          yPercent: high ? 20 : 12,
          z: high ? -210 : -100,
          rotation: side * 16,
          rotationY: side * 42,
          ease: 'power1.out',
          scrollTrigger: {
            trigger: '.story',
            start: high ? 'top 95%' : 'top 63%',
            end: high ? 'top 24%' : 'top 16%',
            scrub: 0.24,
          },
        })
      })
      gsap.to('.hero', {
        scale: 0.9,
        transformOrigin: '50% 75%',
        ease: 'power1.inOut',
        scrollTrigger: { trigger: '.story', start: 'top 97%', end: 'top 20%', scrub: true },
      })
      gsap.from('.indexes a > svg', {
        rotation: -10,
        yPercent: 22,
        opacity: 0,
        stagger: 0.17,
        duration: 0.78,
        ease: 'power2.out',
        scrollTrigger: { trigger: '.indexes', start: 'top 94%', once: true },
      })
    })
    return () => media.revert()
  }, [coverKey, pairs.length, photos])
  return (
    <div className="home" ref={wrapper}>
      <Hero key={coverKey} photos={covers} open={open} />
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
              >
                <img
                  src={p.thumb}
                  srcSet={typeof p.metadata?.srcSet === 'string' ? p.metadata.srcSet : undefined}
                  sizes="(max-width: 600px) 30vw, (max-width: 850px) 22vw, 18vw"
                  loading="lazy"
                  fetchPriority="low"
                  alt={p.title}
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
      <Diptychs pairs={pairs} open={open} />
      {!hasPair && (
        <section className="gates">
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
                    <img src={photo.src} alt="" loading="lazy" />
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
      <HomeLinks showDates={!hasRibbon} />
    </div>
  )
}
export function Future({ letter, photos }: { letter: string; photos: Photo[] }) {
  const [reading, read] = useState(!!history.state?.reading)
  const back = photos.find((p) => p.id === 'h5') || photos[0] || (cloud && seed.find((p) => p.id === 'h5'))
  return (
    <section className={'future ' + (reading ? 'reading' : '')}>
      {back && (
        <img
          className="sunset"
          alt=""
          src={back.src}
          srcSet={typeof back.metadata?.srcSet === 'string' ? back.metadata.srcSet : undefined}
          sizes="100vw"
        />
      )}
      <button
        aria-expanded={reading}
        className="envelope"
        onClick={() => {
          history.replaceState({ ...history.state, reading: !reading }, '')
          read(!reading)
        }}
      >
        <span className="flap" />
        <span className="stamp">
          <MailOpen strokeWidth={1.1} />
        </span>
        <span className="to">
          写给未来<em>Dear future,</em>
        </span>
        <span className="unseal">
          {reading ? '收起信纸' : '轻触拆信'} <ChevronDown size={15} />
        </span>
      </button>
      {reading && (
        <article className="letter">
          {letter || '等待一封信。'}
          <button
            onClick={() => {
              history.replaceState({ ...history.state, reading: false }, '')
              read(false)
              window.scrollTo(0, 0)
            }}
          >
            收起信纸
          </button>
        </article>
      )}
    </section>
  )
}
