import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import './diptychs.css'

type Pair = { teacher: Photo; kids: Photo }

// Only pair images which still share a shooting day. Never guess that a child
// depicted in the first photograph is the author of the second.
export function collectPairs(photos: Photo[]) {
  const days = new Map<string, Partial<Pair>>()
  // Pair the original prints by subject, but give newly added work priority.
  const prints = new Map([
    ['h4', 'k8'], // the last ray of sunlight and the box of crayons
    ['p6', 'k6'], // the butterfly net and the cloud
    ['h3', 'k3'], // raincoat and reflections in a puddle
    ['h5', 'k10'], // sunset and long shadows
  ])
  const priority = new Set([...prints.keys(), ...prints.values()])
  const recent = new Set<string>()
  for (const photo of photos) {
    if (photo.src.startsWith('blob:')) recent.add(photo.date)
    const day = days.get(photo.date) ?? {}
    const previous = day[photo.category]
    if (!previous || (priority.has(photo.id) && !previous.src.startsWith('blob:'))) {
      day[photo.category] = photo
    }
    days.set(photo.date, day)
  }
  const rank = (pair: Pair) =>
    recent.has(pair.teacher.date) ? 0 : prints.get(pair.teacher.id) === pair.kids.id ? 1 : 2
  const newest = (a: Pair, b: Pair) => b.teacher.date.localeCompare(a.teacher.date)
  return Array.from(days.values())
    .filter((day): day is Pair => !!day.teacher && !!day.kids)
    .sort((a, b) => rank(a) - rank(b) || newest(a, b))
    .slice(0, 4)
    .sort(newest)
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function Diptychs({ pairs, open }: { pairs: Pair[]; open: GalleryProps['open'] }) {
  const collection = pairs.flatMap((pair) => [pair.teacher, pair.kids])
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState<number>(history.state?.duet ?? 0)
  const length = pairs.length
  const current = Math.min(index, length - 1)
  const pair = pairs[current]
  const date = pair?.teacher.date
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const firstStep = 0.2

  useLayoutEffect(() => {
    const el = root.current
    const frame = stage.current
    if (!el || !frame || length < 2) return
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.top > innerHeight || rect.bottom < 0 || preference.matches) return
      const range = rect.height - frame.offsetHeight
      if (range <= 0) return
      const fraction = clamp((parseFloat(getComputedStyle(frame).top) - rect.top) / range)
      const position = fraction * (length - 1 + 2 * firstStep) - firstStep
      const active = Math.max(0, Math.round(position))
      setIndex(active)
      // Keep the horizon continuous through the cut between two pictures.
      frame.style.setProperty('--drift', String(0.5 * Math.sin(position * Math.PI)))
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    observer.observe(frame)
    window.addEventListener('scroll', update, { passive: true })
    preference.addEventListener('change', update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      preference.removeEventListener('change', update)
    }
  }, [length])
  function select(next: number) {
    const el = root.current!,
      frame = stage.current!
    const range = el.offsetHeight - frame.offsetHeight
    if (reduced() || range <= 0) {
      history.replaceState({ ...history.state, duet: next }, '')
      setIndex(next)
      return
    }
    const distance = (range * (next + firstStep)) / (length - 1 + 2 * firstStep)
    const top = el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(frame).top) + distance
    window.scrollTo({ top, behavior: 'smooth' })
  }
  if (!pair) return null

  return (
    <section
      ref={root}
      className="duets"
      style={{ '--steps': length - 1 } as CSSProperties}
      aria-label="同一天，两种目光"
    >
      <div className="duet" ref={stage}>
        <button
          className="duet-large"
          onClick={() => open(collection, current * 2)}
          aria-label={'查看原幅 ' + pair.teacher.title}
        >
          {pairs.map(({ teacher }, i) => (
            <img
              key={teacher.id}
              draggable="false"
              loading="lazy"
              decoding="async"
              src={teacher.src.startsWith('blob:') ? teacher.thumb : teacher.src}
              className={
                (i < current ? 'past ' : i === current ? 'present ' : 'next ') + 'shot-' + teacher.id
              }
              alt={i === current ? teacher.title : ''}
            />
          ))}
          <span className="duet-legend" key={date}>
            <span>老师的镜头</span>
            <strong>{pair.teacher.title}</strong>
          </span>
          <Scan strokeWidth={1.2} />
        </button>
        <div className="duet-notes">
          <div className="duet-heading">
            <em>Side by side</em>
            <h2>同一天，两种目光</h2>
          </div>
          <div className="duet-print">
            <button
              onClick={() => open(collection, current * 2 + 1)}
              aria-label={'查看原幅 ' + pair.kids.title}
            >
              {pairs.map(({ kids }, i) => (
                <span key={kids.id} className={i < current ? 'past' : i === current ? 'present' : 'next'}>
                  <img
                    loading="lazy"
                    decoding="async"
                    draggable="false"
                    src={kids.thumb}
                    alt={i === current ? kids.title : ''}
                  />
                </span>
              ))}
            </button>
            <svg
              aria-hidden="true"
              className="duet-glint"
              key={date}
              viewBox="0 0 82 80"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M8 30 Q11 21 10 10 M27 42 Q36 27 51 15 M38 61 Q52 56 64 57" />
            </svg>
          </div>
          <div className="duet-quote" key={date}>
            <p>「{pair.kids.caption || pair.kids.title}」</p>
            <small>{pair.kids.child || '小小摄影师'} 的镜头</small>
          </div>
          <div className="duet-steps">
            <a href={'#/dates/' + date} aria-label={'查看 ' + date + ' 的相册'}>
              {date.replaceAll('-', ' . ')} <ArrowUpRight size={15} />
            </a>
            {length > 1 && (
              <div role="group" aria-label="按日期切换组图">
                <button disabled={current === 0} aria-label="上一对照片" onClick={() => select(current - 1)}>
                  <ArrowLeft />
                </button>
                <span aria-live="polite">
                  {String(current + 1).padStart(2, '0')} <i>/</i> {String(length).padStart(2, '0')}
                </span>
                <button
                  disabled={current === length - 1}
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
