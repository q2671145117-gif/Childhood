import { useContext, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { Proof, PrintDetail } from './Proof'
import { PairLink } from './PairLink'
import type { Pair } from './homeSequence'
import { useApproach } from './useApproach'
import { canPrefetch } from './network'
import { layoutOfPair, turnPrints } from './turnPrints'
import { cue } from './cue'
import { Presentation, galleryPosition } from './scene'
import './diptychs.css'

// A default upload label is already printed as the date below the pair.
function caption(photo: Photo) {
  return /^(?:\d{4}-\d{2}-\d{2})(?:\s*[·•]\s*\d+)?$/.test(photo.title.trim()) ? '' : photo.title
}

function ExhibitionLink({ photo, photos }: { photo: Photo; photos: Photo[] }) {
  const present = useContext(Presentation)
  const kids = photo.category === 'kids'
  const path = kids ? '#/kids' : '#/teacher'
  return (
    <a
      className="duet-link"
      href={path}
      onClick={(e) => {
        if (e.button || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
        const position = galleryPosition(photos, photo)
        if (position >= 0) {
          e.preventDefault()
          present(path, { position }, true)
        }
      }}
    >
      {kids ? '小小摄影师' : '我的镜头'} <ArrowUpRight aria-hidden="true" />
    </a>
  )
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function Diptychs({ pairs, open, photos }: GalleryProps & { pairs: Pair[] }) {
  const collection = pairs.flatMap((pair) => [pair.teacher, pair.kids])
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const near = useApproach(root, pairs.length > 0, 0.78)
  const [index, setIndex] = useState<number>(history.state?.duet ?? 0)
  const length = pairs.length
  const current = Math.min(index, length - 1)
  const pair = pairs[current]
  const scrollSteps = length > 1 && pairs[0].teacher.date !== pairs[1].teacher.date ? length - 1 : 0
  const date = pair?.teacher.date
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const firstStep = 0.25
  // These overlapping prints all look visible to native lazy loading. Prepare
  // only neighbouring small proofs, retaining them for the return transition.
  const [prepared, setPrepared] = useState<Set<string>>(() => new Set())
  const anticipate = near && canPrefetch()
  useLayoutEffect(() => {
    if (!near) return
    setPrepared((previous) => {
      const next = new Set<string>()
      pairs.forEach((duo, i) => {
        for (const photo of [duo.teacher, duo.kids]) {
          if (
            i === current ||
            previous.has(photo.id) ||
            (anticipate && Math.abs(current - i) === 1 && photo.thumb !== photo.src)
          )
            next.add(photo.id)
        }
      })
      return next
    })
  }, [near, anticipate, current, pairs])
  const proof = (photo: Photo, i: number) =>
    near && (i === current || prepared.has(photo.id)) ? photo.thumb : undefined

  useLayoutEffect(() => {
    const el = root.current
    const frame = stage.current
    if (!el || !frame) return
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    let range = 0,
      pin = 0
    const update = () => {
      if (preference.matches) return
      const rect = el.getBoundingClientRect()
      if (rect.top > innerHeight || rect.bottom < 0) return
      // The prints settle onto the same paper as the introduction. Use a
      // separate entrance from the date changes so it also works with one pair.
      const reveal = clamp((innerHeight - rect.top) / (innerHeight * 0.76))
      frame.style.setProperty('--arrival', String((1 - reveal) ** 2))
      if (range <= 0) return
      const fraction = clamp((pin - rect.top) / range)
      const position = fraction * (length - 1 + 2 * firstStep) - firstStep
      const active = Math.min(length - 1, Math.max(0, Math.round(position)))
      setIndex(active)
      // Keep the horizon continuous through the cut between two pictures.
      frame.style.setProperty('--drift', String(0.5 * Math.sin(position * Math.PI)))
    }
    // Measure the sticky span on resize. A scroll only needs the paper's
    // location, so no layout reads follow the animation writes.
    const measure = () => {
      if (preference.matches) {
        frame.style.removeProperty('--arrival')
        frame.style.removeProperty('--drift')
        return
      }
      range = scrollSteps ? el.offsetHeight - frame.offsetHeight : 0
      if (range > 0) pin = parseFloat(getComputedStyle(frame).top)
      else frame.style.removeProperty('--drift')
      update()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(frame)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', measure)
    preference.addEventListener('change', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', measure)
      preference.removeEventListener('change', measure)
    }
  }, [length, scrollSteps])
  function select(next: number) {
    // A single day is a hand-turned loop. The other spreads follow the
    // scroll position, so stop at their first and last days.
    if (length < 2) return
    if (!scrollSteps) next = (next + length) % length
    if (next < 0 || next >= length) return
    const el = root.current!,
      frame = stage.current!
    const range = el.offsetHeight - frame.offsetHeight
    if (reduced() || !scrollSteps || range <= 0) {
      history.replaceState({ ...history.state, duet: next }, '')
      setIndex(next)
      return
    }
    const distance = (range * (next + firstStep)) / (length - 1 + 2 * firstStep)
    const top = el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(frame).top) + distance
    window.scrollTo({ top, behavior: 'smooth' })
  }
  const [reversed, reverse] = useState(!!history.state?.lookThrough)
  const pending = useRef<ReturnType<typeof layoutOfPair> | null>(null)
  const start = useRef<{ id: number; x: number; y: number } | null>(null)
  const moved = useRef(false)
  useLayoutEffect(() => {
    if (!pending.current || !stage.current) return
    const before = pending.current
    pending.current = null
    return turnPrints(stage.current, before)
  }, [reversed, current])
  function exchange() {
    const el = stage.current!
    if (el.hasAttribute('data-turning')) return
    cue('paper', reversed ? -1 : 1)
    history.replaceState({ ...history.state, lookThrough: !reversed }, '')
    if (!reduced()) {
      pending.current = layoutOfPair(el)
      el.toggleAttribute('data-reset', true)
    }
    reverse(!reversed)
  }
  if (!pair) return null
  const { teacher, kids } = pair
  const lead = reversed ? kids : teacher
  const detail = reversed ? teacher : kids
  const pose = (i: number) => (i < current ? 'past' : i === current ? 'present' : 'next')

  function exposure(eye: keyof Pair) {
    const child = eye === 'kids',
      full = reversed === child
    const p = pair[eye]
    const title = caption(p)
    const note = p.caption || title
    const byline = child ? p.child : ''
    const english = child ? 'Through their eyes' : 'Through my eyes'
    const large = '(max-width: 780px) 90vw, 55vw'
    const small = '(max-width: 780px) 46vw, 29vw'
    return (
      <figure key={eye} className={full ? 'duet-lead' : 'duet-child'}>
        <div className={full ? 'duet-enlarger' : 'duet-print'} data-exposure={eye}>
          <button
            className={full ? 'duet-large' : undefined}
            aria-label={'查看原幅 ' + p.title}
            onPointerDown={(e) => {
              moved.current = false
              if (!e.isPrimary || e.button !== 0) {
                start.current = null
                return
              }
              start.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerCancel={() => {
              start.current = null
            }}
            onPointerUp={(e) => {
              const origin = start.current
              if (!origin || e.pointerId !== origin.id) return
              start.current = null
              const dx = e.clientX - origin.x,
                dy = e.clientY - origin.y
              moved.current = Math.hypot(dx, dy) > 9
              if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.5) return
              select(current + (dx < 0 ? 1 : -1))
            }}
            onClick={(e) => {
              if (!moved.current || e.detail === 0) open(collection, current * 2 + (child ? 1 : 0))
            }}
          >
            {pairs.map((duo, i) => {
              const print = duo[eye]
              const active = i === current
              // Never leave a hole when the day changes. Warm only small
              // proofs of the neighbouring pairs. A failed large file also
              // leaves the corresponding photograph and link intact.
              return (
                <span key={print.id} className={pose(i)}>
                  <Proof
                    photo={print}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    data-print-source={active ? p.id : undefined}
                    src={proof(print, i)}
                    alt={active ? p.title : ''}
                  />
                  {near && active && print.src !== print.thumb && !print.src.startsWith('blob:') && (
                    <PrintDetail
                      photo={print}
                      key={print.src}
                      className="duet-detail"
                      alt=""
                      decoding="async"
                      draggable={false}
                      sizes={full ? large : small}
                      onLoad={(e) => e.currentTarget.toggleAttribute('data-ready', true)}
                      onError={(e) => e.currentTarget.removeAttribute('data-ready')}
                    />
                  )}
                </span>
              )
            })}
            {full && <Scan aria-hidden />}
          </button>
          {!full && (
            <svg
              aria-hidden
              className="duet-glint"
              key={p.id}
              viewBox="0 0 82 80"
              strokeWidth="3.3"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M8 30 Q11 21 10 10 M27 42 Q36 27 51 15 M38 61 Q52 56 64 57" />
            </svg>
          )}
        </div>
        <figcaption className={full ? 'duet-legend' : 'duet-credit'}>
          <ExhibitionLink photo={p} photos={photos} />
          {full ? (
            <strong key={p.id}>
              {title || (!byline && <em>{english}</em>)}
              {byline && <small>{byline} 摄</small>}
            </strong>
          ) : (
            <div key={p.id} className="duet-quote">
              {!note && !byline && <em>{english}</em>}
              {note && <p>{p.caption ? '「' + note + '」' : note}</p>}
              {byline && <small>{byline} 摄</small>}
            </div>
          )}
        </figcaption>
      </figure>
    )
  }
  return (
    <section
      ref={root}
      className="duets"
      style={{ '--steps': scrollSteps } as CSSProperties}
      aria-label="同一天，两种目光"
    >
      <div
        className="duet"
        ref={stage}
        data-stack={length > 1 || undefined}
        onKeyDown={(e) => {
          if (length < 2 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          e.stopPropagation()
          if (e.repeat) return
          select(current + (e.key === 'ArrowLeft' ? -1 : 1))
        }}
      >
        <div className="duet-light" aria-hidden="true">
          {pairs.map((duo, i) => (
            <Proof
              photo={duo[reversed ? 'kids' : 'teacher']}
              key={duo.teacher.id}
              alt=""
              src={proof(duo[reversed ? 'kids' : 'teacher'], i)}
              loading="lazy"
              className={pose(i)}
            />
          ))}
        </div>
        <div
          className="duet-layout"
          style={
            {
              '--lead-ratio': lead.width / lead.height,
              '--print-ratio': detail.width / detail.height,
            } as CSSProperties
          }
        >
          <div className="duet-heading">
            <button
              className="counterturn"
              aria-label="换主图，换个视角"
              aria-pressed={reversed}
              onClick={exchange}
              title={reversed ? '切换到老师的视角' : '切换到孩子的视角'}
            >
              <svg
                width="54"
                height="54"
                aria-hidden
                fill="none"
                viewBox="0 0 64 64"
                stroke="currentColor"
                strokeWidth="1.55"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <g className="turn-arrows" strokeWidth="2">
                  <path d="M6 34C5 7 40-4 54 18L53 7M54 18 43 17 M58 30C59 57 25 67 10 46L11 57M10 46 21 47" />
                </g>
                <g transform="rotate(-7 32 32)" strokeWidth="1.9">
                  <path fill="#fffbef" d="M18 26h7l2-4h9l2 4 8 1v15l-28-1Z" />
                  <circle cx="32" cy="33" r="6" fill="#ffda78" />
                  <path d="m40 30 2 .2M28 34q-.1-4 4-4" />
                </g>
              </svg>
              <span>换主图</span>
            </button>
            <em>Side by side</em>
            <h2>
              <PairLink date={date} pair={pair} photos={photos} />
            </h2>
          </div>
          {exposure('teacher')}
          {exposure('kids')}
          <div className="duet-steps">
            <a href={'#/dates/' + date} aria-label={'查看 ' + date + ' 的相册'}>
              {date.replaceAll('-', ' . ')} <ArrowUpRight size={15} />
            </a>
            {length > 1 && (
              <div role="group" aria-label={scrollSteps ? '按日期切换组图' : '切换同日组图'}>
                <button
                  aria-disabled={!!scrollSteps && current === 0}
                  aria-label="上一对照片"
                  onClick={() => select(current - 1)}
                >
                  <ArrowLeft />
                </button>
                <span aria-live="polite">
                  {String(current + 1).padStart(2, '0')}
                  <i>
                    <b style={{ transform: 'scaleX(' + (current + 1) / length + ')' }} />
                  </i>
                  {String(length).padStart(2, '0')}
                </span>
                <button
                  aria-disabled={!!scrollSteps && current === length - 1}
                  aria-label="下一对照片"
                  onClick={() => select(current + 1)}
                >
                  <ArrowRight />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
