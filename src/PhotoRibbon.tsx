import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react'
import type { GalleryProps } from './types'
import './ribbon.css'

export function PhotoRibbon({ photos, open }: GalleryProps) {
  const strip = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ start: number; left: number } | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const manual = useRef<number | undefined>(history.state?.ribbon)
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const frames = Array.from(el.querySelectorAll('button'))
    const length = () => el.scrollWidth - el.clientWidth
    const bend = () => {
      const center = el.scrollLeft + el.clientWidth / 2
      const radius = Math.max(el.clientWidth / 2, 380)
      const offsets = frames.map((frame) => (frame.offsetLeft + frame.offsetWidth / 2 - center) / radius)
      for (const [i, offset] of offsets.entries()) {
        const d = Math.max(-1.6, Math.min(1.6, offset))
        frames[i].style.transform =
          'translateY(' + -d * d * radius * 0.095 + 'px) rotate(' + -d * 10.8 + 'deg)'
      }
      const max = length()
      if (manual.current !== undefined) manual.current = el.scrollLeft / (max || 1)
      previous.current!.disabled = el.scrollLeft <= 1
      next.current!.disabled = el.scrollLeft >= max - 1
    }
    const follow = () => {
      if (manual.current !== undefined || reduced()) return
      const rect = el.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > innerHeight) return
      const fraction = (innerHeight - rect.top) / (innerHeight + rect.height)
      el.scrollLeft = length() * (0.5 + (fraction - 0.5) * 0.72)
    }
    const measure = () => {
      el.scrollLeft = length() * (manual.current ?? 0.5)
      follow()
      bend()
    }
    const size = new ResizeObserver(measure)
    size.observe(el)
    measure()
    el.addEventListener('scroll', bend, { passive: true })
    el.addEventListener('scrollend', remember)
    document.addEventListener('click', remember, true)
    window.addEventListener('scroll', follow, { passive: true })
    return () => {
      size.disconnect()
      el.removeEventListener('scroll', bend)
      el.removeEventListener('scrollend', remember)
      document.removeEventListener('click', remember, true)
      window.removeEventListener('scroll', follow)
    }
  }, [photos.length])

  function takeOver() {
    const el = strip.current!
    manual.current = el.scrollLeft / (el.scrollWidth - el.clientWidth || 1)
  }
  function step(dir: number) {
    takeOver()
    const el = strip.current!
    const center = el.scrollLeft + el.clientWidth / 2
    const offsets = Array.from(
      el.querySelectorAll('button'),
      (frame) => frame.offsetLeft + frame.offsetWidth / 2 - center,
    )
    const target = dir > 0 ? offsets.find((dx) => dx > 8) : offsets.reverse().find((dx) => dx < -8)
    el.scrollBy({
      left: target ?? dir * el.clientWidth,
      behavior: reduced() ? 'instant' : 'smooth',
    })
  }
  function remember() {
    if (manual.current === undefined || history.state?.light || history.state?.ribbon === manual.current)
      return
    if (!location.hash || location.hash === '#/')
      history.replaceState({ ...history.state, ribbon: manual.current }, '')
  }
  if (photos.length < 4) return null
  return (
    <section className="ribbon" aria-label="时光相册选片">
      <div className="ribbon-head">
        <a href="#/dates">
          时光相册 <em>Photographic diary</em>
          <ArrowUpRight />
        </a>
        <div>
          <button ref={previous} aria-label="长卷向前翻" onClick={() => step(-1)}>
            <ArrowLeft />
          </button>
          <button ref={next} aria-label="长卷向后翻" onClick={() => step(1)}>
            <ArrowRight />
          </button>
        </div>
      </div>
      <div
        ref={strip}
        className="ribbon-strip"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          moved.current = false
          if (e.pointerType !== 'mouse') return
          drag.current = { start: e.clientX, left: e.currentTarget.scrollLeft }
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const dx = e.clientX - drag.current.start
          if (Math.abs(dx) > 5) {
            moved.current = true
            takeOver()
          }
          if (moved.current) e.currentTarget.scrollLeft = drag.current.left - dx
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onTouchStart={(e) => {
          touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
        }}
        onTouchMove={(e) => {
          if (!touch.current) return
          const dx = Math.abs(e.touches[0].clientX - touch.current.x)
          const dy = Math.abs(e.touches[0].clientY - touch.current.y)
          if (Math.max(dx, dy) < 5) return
          if (dx > dy) takeOver()
          touch.current = null
        }}
        onWheel={(e) => {
          if (e.deltaX || e.shiftKey) takeOver()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            step(e.key === 'ArrowRight' ? 1 : -1)
          }
        }}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) takeOver()
        }}
      >
        {photos.map((p, i) => (
          <button
            key={p.id}
            className="ribbon-shot"
            style={{ '--aspect': Math.min(1.62, Math.max(0.72, p.width / p.height)) } as CSSProperties}
            draggable={false}
            onClick={(e) => {
              if (moved.current && e.detail) return
              open(photos, i)
            }}
          >
            <img loading="lazy" src={p.thumb} alt={p.title} draggable={false} />
            <time dateTime={p.date}>{p.date.replaceAll('-', ' . ')}</time>
          </button>
        ))}
      </div>
    </section>
  )
}
