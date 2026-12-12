import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan, MailOpen, ChevronDown } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Title } from './Marks'
import type { Photo, GalleryProps, Settings } from './types'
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
                {p.id === 'h2' && <source media="(max-aspect-ratio:1/1)" srcSet="./photos/forest.webp" />}
                {p.id === 'h1' && <source media="(max-aspect-ratio:1/1)" srcSet="./photos/sky.webp" />}
                <img
                  className={'photo-' + p.id}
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
export function Home({ photos, open, settings }: GalleryProps & { settings: Settings }) {
  const byId = new Map(photos.map((p) => [p.id, p]))
  const chosen = settings.covers.map((id) => byId.get(id)).filter((p): p is Photo => !!p)
  const covers = chosen.length ? chosen : photos.slice(0, 5)
  const coverKey = covers.map((p) => p.id).join(',')
  const wrapper = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (reduced() || !photos.length) return
    const ctx = gsap.context(() => {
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
      gsap.utils.toArray<HTMLElement>('.memory').forEach((el, i) => {
        const side = i % 2 ? 1 : -1
        gsap.fromTo(
          el,
          { xPercent: side * 50, yPercent: 25, rotation: side * 15, rotationY: side * 35 },
          {
            xPercent: side * -22,
            yPercent: -35,
            rotation: side * -9,
            rotationY: -side * 12,
            ease: 'none',
            scrollTrigger: { trigger: '.story', start: 'top bottom', end: 'bottom top', scrub: 0.65 },
          },
        )
      })
      gsap.utils
        .toArray<HTMLElement>('.gate img')
        .forEach((el) =>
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
    }, wrapper)
    return () => ctx.revert()
  }, [coverKey])
  const picks = ['p3', 'p1', 'k5', 'p5'].map((id, i) => photos.find((p) => p.id === id) || photos[i])
  return (
    <div ref={wrapper}>
      <Hero key={coverKey} photos={covers} open={open} />
      <section className="story">
        {picks.map(
          (p, i) =>
            p && (
              <button className={'memory m' + i} key={i} onClick={() => open(photos, photos.indexOf(p))}>
                <img src={p.thumb} loading="lazy" alt={p.title} />
              </button>
            ),
        )}
        <div>
          <em>Childhood in Light</em>
          <p>{settings.intro}</p>
        </div>
      </section>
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
                  {photo.id === 'h2' && <source media="(max-width:650px)" srcSet="./photos/forest.webp" />}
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
      <section className="indexes">
        {[
          ['dates', '时光相册', 'Photographic diary'],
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
  const back = photos.find((p) => p.id === 'h5') || photos[0]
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
