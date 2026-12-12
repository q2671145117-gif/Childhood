import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan, MailOpen, ChevronDown } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Title } from './Marks'
import { Diptychs, collectPairs } from './Diptychs'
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
  const [frame, setFrame] = useState({
    current: Math.min(history.state?.slide || 0, photos.length - 1),
    last: -1,
    dir: 1,
  })
  const { last, current, dir } = frame
  const gesture = useRef([0, 0])
  const photo = photos[current] || photos[0]
  function move(d: number) {
    if (photos.length < 2) return
    const next = (current + d + photos.length) % photos.length
    history.replaceState({ ...history.state, slide: next }, '')
    setFrame({ last: current, current: next, dir: d })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (scrollY > innerHeight / 2 || document.querySelector('dialog[open],.expanded')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') move(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!photo) return <div className="empty">还没有照片</div>
  return (
    <section
      className="hero"
      aria-label="封面影展"
      onTouchStart={(e) => {
        gesture.current = [e.touches[0].clientX, e.touches[0].clientY]
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - gesture.current[0],
          dy = e.changedTouches[0].clientY - gesture.current[1]
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1)
      }}
    >
      <div className={'frames ' + (dir > 0 ? 'forward' : 'reverse')}>
        {photos.map((p, i) =>
          i === last ||
          i === current ||
          i === (current + 1) % photos.length ||
          i === (current + photos.length - 1) % photos.length ? (
            <div
              className={
                i === current ? 'live ' + (last < 0 ? 'first' : '') : i === last ? 'after' : 'standby'
              }
              key={p.id}
            >
              <picture>
                {!p.cloud && p.id === 'h2' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/forest.webp" />
                )}
                {!p.cloud && p.id === 'h1' && (
                  <source media="(max-aspect-ratio:1/1)" srcSet="./photos/sky.webp" />
                )}
                <img
                  className={p.cloud ? undefined : 'photo-' + p.id}
                  src={p.src}
                  alt={i === current ? p.title : ''}
                  draggable="false"
                  fetchPriority={i === current ? 'high' : 'low'}
                />
              </picture>
            </div>
          ) : null,
        )}
      </div>
      <div className="mast-layer">
        <Title />
      </div>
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
        <span key={photo.id} aria-live="polite">
          {photo.title}
          <small>{photo.date.replaceAll('-', ' . ')}</small>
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

export function Home({ photos, open, settings }: GalleryProps & { settings: Settings }) {
  const byId = new Map(photos.map((p) => [p.id, p]))
  const chosen = settings.covers.map((id) => byId.get(id)).filter((p): p is Photo => !!p)
  const covers = chosen.length ? chosen : cloud ? opening : photos.slice(0, 5)
  const coverKey = covers.map((p) => p.id).join(',')
  const pairs = collectPairs(photos)
  const featured = new Set([...covers, ...pairs.flatMap((pair) => [pair.teacher, pair.kids])])
  const ribbon = photos
    .filter((p) => !featured.has(p))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-24)
  const wrapper = useRef<HTMLDivElement>(null)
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
      gsap.utils.toArray<HTMLElement>('.gate img').forEach((el) =>
        gsap.fromTo(
          el,
          { yPercent: -13 },
          {
            yPercent: 0,
            ease: 'none',
            scrollTrigger: {
              trigger: el.closest('.gate'),
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          },
        ),
      )
    })
    return () => media.revert()
  }, [coverKey, pairs.length, photos])
  const picks = ['p3', 'p1', 'k5', 'p5'].map((id, i) => photos.find((p) => p.id === id) || photos[i])
  return (
    <div ref={wrapper}>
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
                  srcSet={p.src.startsWith('blob:') ? undefined : p.src + ' 2x'}
                  loading="lazy"
                  alt={p.title}
                />
              </button>
            ),
        )}
        <div className="story-note">
          <em>Childhood in Light</em>
          <p>{settings.intro}</p>
          <Flight />
        </div>
      </section>
      <Diptychs pairs={pairs} open={open} />
      <section className="gates">
        {[
          ['teacher', '我的镜头', 'Through my eyes', 'h2'],
          ['kids', '小小摄影师', 'Through their eyes', 'k1'],
        ].map(([path, title, en, id]) => {
          const photo =
            photos.find((p) => p.id === id && p.category === path) || photos.find((p) => p.category === path)
          return (
            <a className="gate" href={'#/' + path} key={path}>
              {photo && (
                <picture>
                  {!photo.cloud && photo.id === 'h2' && (
                    <source media="(max-width:650px)" srcSet="./photos/forest.webp" />
                  )}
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
      <PhotoRibbon photos={ribbon} open={open} />
      <section className="indexes">
        {[
          ...(ribbon.length < 4 ? [['dates', '时光相册', 'Photographic diary']] : []),
          ['growth', '成长小册', 'Growing up'],
          ['future', '写给未来', 'Dear future'],
        ].map(([path, label, en]) => (
          <a key={path} href={'#/' + path}>
            {label}
            <em>{en}</em>
            <ArrowUpRight />
          </a>
        ))}
      </section>
    </div>
  )
}
export function Future({ letter, photos }: { letter: string; photos: Photo[] }) {
  const [reading, read] = useState(!!history.state?.reading)
  const back = photos.find((p) => p.id === 'h5') || photos[0] || (cloud && seed.find((p) => p.id === 'h5'))
  return (
    <section className={'future ' + (reading ? 'reading' : '')}>
      {back && <img className="sunset" alt="" src={back.src} />}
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
