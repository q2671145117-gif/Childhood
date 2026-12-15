import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import type { Pair } from './homeSequence'
import { useApproach } from './useApproach'
import './diptychs.css'

// A default upload label is already printed as the date below the pair.
function caption(photo: Photo) {
  return /^(?:\d{4}-\d{2}-\d{2})(?:\s*[·•]\s*\d+)?$/.test(photo.title.trim()) ? '' : photo.title
}

function ExhibitionLink({ kids = false }: { kids?: boolean }) {
  return (
    <a className="duet-link" href={kids ? '#/kids' : '#/teacher'}>
      {kids ? '小小摄影师' : '我的镜头'} <ArrowUpRight aria-hidden="true" />
    </a>
  )
}

function preview(p: Photo, sizes: string) {
  return {
    src: p.src.startsWith('blob:') ? p.thumb : p.src,
    srcSet: typeof p.metadata?.srcSet === 'string' ? p.metadata.srcSet : undefined,
    sizes,
  }
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function Diptychs({ pairs, open }: { pairs: Pair[]; open: GalleryProps['open'] }) {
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

  useLayoutEffect(() => {
    const el = root.current
    const frame = stage.current
    if (!el || !frame) return
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (preference.matches) {
        frame.style.removeProperty('--arrival')
        frame.style.removeProperty('--drift')
        return
      }
      if (rect.top > innerHeight || rect.bottom < 0) return
      // The prints settle onto the same paper as the introduction. Use a
      // separate entrance from the date changes so it also works with one pair.
      const reveal = clamp((innerHeight - rect.top) / (innerHeight * 0.76))
      frame.style.setProperty('--arrival', String((1 - reveal) ** 2))
      if (!scrollSteps) return
      const range = el.offsetHeight - frame.offsetHeight
      if (range <= 0) return
      const fraction = clamp((parseFloat(getComputedStyle(frame).top) - rect.top) / range)
      const position = fraction * (length - 1 + 2 * firstStep) - firstStep
      const active = Math.min(length - 1, Math.max(0, Math.round(position)))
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
  }, [length, scrollSteps])
  function select(next: number) {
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
  if (!pair) return null

  const { teacher, kids } = pair
  const pose = (i: number) => (i < current ? 'past' : i === current ? 'present' : 'next')
  const childNote = kids.caption || caption(kids)
  return (
    <section
      ref={root}
      className="duets"
      style={{ '--steps': scrollSteps } as CSSProperties}
      aria-label="同一天，两种目光"
    >
      <div className="duet" ref={stage}>
        <div className="duet-light" aria-hidden="true">
          {pairs.map(({ teacher }, i) => (
            <img
              key={teacher.id}
              alt=""
              src={near ? teacher.thumb : undefined}
              loading="lazy"
              className={pose(i)}
            />
          ))}
        </div>
        <div
          className="duet-layout"
          style={
            {
              '--lead-ratio': teacher.width / teacher.height,
              '--print-ratio': kids.width / kids.height,
            } as CSSProperties
          }
        >
          <div className="duet-heading">
            <em>Side by side</em>
            <h2>同一天，两种目光</h2>
          </div>
          <figure className="duet-lead">
            <button
              className="duet-large"
              onClick={() => open(collection, current * 2)}
              aria-label={'查看原幅 ' + teacher.title}
            >
              {pairs.map(({ teacher }, i) => (
                <img
                  key={teacher.id}
                  draggable="false"
                  loading="lazy"
                  decoding="async"
                  {...(near && preview(teacher, '(max-width: 780px) 90vw, 55vw'))}
                  className={pose(i)}
                  alt={i === current ? teacher.title : ''}
                />
              ))}
              <Scan aria-hidden="true" />
            </button>
            <figcaption className="duet-legend">
              <ExhibitionLink />
              <strong key={teacher.id}>{caption(teacher) || <em>Through my eyes</em>}</strong>
            </figcaption>
          </figure>
          <figure className="duet-child">
            <div className="duet-print">
              <button onClick={() => open(collection, current * 2 + 1)} aria-label={'查看原幅 ' + kids.title}>
                {pairs.map(({ kids }, i) => (
                  <span key={kids.id} className={pose(i)}>
                    <img
                      loading="lazy"
                      decoding="async"
                      draggable="false"
                      {...(near && preview(kids, '(max-width: 780px) 46vw, 29vw'))}
                      alt={i === current ? kids.title : ''}
                    />
                  </span>
                ))}
              </button>
              <svg
                aria-hidden="true"
                className="duet-glint"
                key={kids.id}
                viewBox="0 0 82 80"
                strokeWidth="3.3"
                strokeLinecap="round"
                fill="none"
              >
                <path d="M8 30 Q11 21 10 10 M27 42 Q36 27 51 15 M38 61 Q52 56 64 57" />
              </svg>
            </div>
            <figcaption className="duet-credit">
              <ExhibitionLink kids />
              <div key={kids.id} className="duet-quote">
                {!childNote && !kids.child && <em>Through their eyes</em>}
                {childNote && <p>{kids.caption ? '「' + childNote + '」' : childNote}</p>}
                {kids.child && <small>{kids.child} 摄</small>}
              </div>
            </figcaption>
          </figure>
          <div className="duet-steps">
            <a href={'#/dates/' + date} aria-label={'查看 ' + date + ' 的相册'}>
              {date.replaceAll('-', ' . ')} <ArrowUpRight size={15} />
            </a>
            {length > 1 && (
              <div role="group" aria-label={scrollSteps ? '按日期切换组图' : '切换同日组图'}>
                <button disabled={current === 0} aria-label="上一对照片" onClick={() => select(current - 1)}>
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
