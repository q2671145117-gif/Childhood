import { useLayoutEffect, useRef, useState, type CSSProperties, type ComponentType } from 'react'
import { ArrowUpRight, Pause, Play } from 'lucide-react'
import type { GalleryProps } from './types'
import { useApproach } from './useApproach'
import './ribbon.css'

const wrap = (x: number, span: number) => ((x % span) + span) % span
const reducedMotion = '(prefers-reduced-motion: reduce)'
type Phase = 'waiting' | 'focusing' | 'ready'
type RowProps = GalleryProps & {
  start: number
  row: number
  near: boolean
  playing: boolean
  positions: number[]
}

function visibleFrames(parent: HTMLElement) {
  return Array.from(parent.querySelectorAll('img')).filter((img) => {
    const { left, right } = img.getBoundingClientRect()
    return right > 0 && left < innerWidth
  })
}

function RibbonRow({ photos, open, start, row, near, playing, positions }: RowProps) {
  const items = row === 0 ? photos.slice(0, start) : photos.slice(start)
  const selection = items.map((p) => [p.id, p.width, p.height].join(':')).join(',')
  const track = useRef<HTMLDivElement>(null)
  const [copies, setCopies] = useState(2)
  const [height, setHeight] = useState(0)
  const dragging = useRef<{ id: number; x: number; initial: number } | null>(null)
  const examining = useRef(false)
  const restUntil = useRef(0)
  const moved = useRef(false)
  const advance = useRef<(delta: number) => void>(() => {})
  const speed = useRef(0)
  const syncMotion = useRef<() => void>(() => {})
  const [focus, setFocus] = useState(-1)

  useLayoutEffect(() => {
    // CSS fixes both row heights. Until the ribbon approaches the viewport,
    // keep one accessible set, without a loop, observers or layout reads.
    if (!near) return
    const el = track.current!
    const belt = el.firstElementChild as HTMLElement
    const group = belt.firstElementChild as HTMLElement
    let span = 0
    // One transform for the entire row. Include the trailing gutter in each
    // measured repeat, retaining fractional pixels all the way around the seam.
    function render(delta: number) {
      if (!span) return
      positions[row] = wrap(positions[row] + delta / span, 1)
      belt.style.transform = 'translate3d(' + -positions[row] * span + 'px,0,0)'
    }
    advance.current = render
    function measure() {
      const width = el.clientWidth
      speed.current = Math.min(46, Math.max(22, width * 0.023)) * (row ? -0.91 : 1)
      const bounds = group.getBoundingClientRect()
      span = bounds.width
      // The mobile row is often far shorter than 34vh. Tell srcset the actual
      // slot width in CSS pixels and let the browser account for display density.
      setHeight(bounds.height)
      if (span) setCopies(1 + Math.ceil(width / span))
      render(0)
    }
    // The same exposure can cross the viewport twice in one wrap. Prepare
    // only its twins near the viewport so the browser doesn't defer a twin
    // until the first frame on the other side of the seam.
    const warm = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const index = (entry.target as HTMLElement).dataset.index
          for (const img of belt.querySelectorAll<HTMLImageElement>('[data-index="' + index + '"] img')) {
            if (!img.complete) img.loading = 'eager'
          }
          warm.unobserve(entry.target)
        }
      },
      { rootMargin: innerHeight + 'px 200px' },
    )
    belt.querySelectorAll('button').forEach((button) => warm.observe(button))
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    resize.observe(group)
    measure()
    return () => {
      warm.disconnect()
      resize.disconnect()
    }
  }, [copies, selection, row, positions, near])

  // Pausing the reel shouldn't remeasure the prints or restart image warming.
  useLayoutEffect(() => {
    if (!playing || focus !== -1) return
    let visible = false
    let handle: number | undefined
    let wake: number | undefined
    let last = 0
    let running = 0
    function tick(now: number) {
      const seconds = last ? Math.min(0.064, (now - last) / 1000) : 0
      last = now
      // Coast to a stop only on the row under the mouse.
      running = examining.current
        ? Math.max(0, running - seconds / 0.21)
        : Math.min(1, running + seconds / 1.1)
      if (examining.current && !running) {
        handle = undefined
        last = 0
        return
      }
      if (running) advance.current(seconds * speed.current * running * (2 - running))
      handle = requestAnimationFrame(tick)
    }
    function sync() {
      clearTimeout(wake)
      const remaining = restUntil.current - performance.now()
      if (!visible || dragging.current || remaining > 0) {
        if (handle !== undefined) cancelAnimationFrame(handle)
        handle = undefined
        last = running = 0
        if (visible && !dragging.current) wake = window.setTimeout(sync, remaining)
      } else if (handle === undefined && !examining.current) {
        handle = requestAnimationFrame(tick)
      }
    }
    syncMotion.current = sync
    const visibility = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        visible = entry.isIntersecting && entry.intersectionRatio > 0
        sync()
      },
      { threshold: 0.0001 },
    )
    visibility.observe(track.current!)
    return () => {
      visibility.disconnect()
      visibility.takeRecords()
      syncMotion.current = () => {}
      clearTimeout(wake)
      if (handle !== undefined) cancelAnimationFrame(handle)
    }
  }, [playing, focus])

  return (
    <div
      className="ribbon-strip"
      ref={track}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        moved.current = false
        setFocus(-1)
        dragging.current = { id: e.pointerId, x: e.clientX, initial: e.clientX }
        syncMotion.current()
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const gesture = dragging.current
        if (e.pointerType === 'mouse' && !gesture) examining.current = true
        if (!gesture || gesture.id !== e.pointerId) return
        if (Math.abs(e.clientX - gesture.initial) > 5) moved.current = true
        if (moved.current) {
          if (e.pointerType !== 'mouse') e.currentTarget.toggleAttribute('data-dragging', true)
          advance.current(gesture.x - e.clientX)
          gesture.x = e.clientX
        }
      }}
      onPointerLeave={() => {
        examining.current = false
        syncMotion.current()
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId !== dragging.current?.id) return
        dragging.current = null
        e.currentTarget.removeAttribute('data-dragging')
        if (moved.current && e.pointerType !== 'mouse') restUntil.current = performance.now() + 1100
        syncMotion.current()
      }}
      onBlur={() => setFocus(-1)}
      onFocus={(e) => {
        if (!e.target.matches(':focus-visible') || dragging.current) return
        setFocus(Number(e.target.dataset.index))
        const bounds = e.target.getBoundingClientRect()
        advance.current(bounds.left + bounds.width / 2 - e.currentTarget.clientWidth / 2)
        // A key can jump beyond the observer's margin in one turn. Start the
        // new visible frames now, without measuring on every drag or tick.
        for (const img of visibleFrames(e.currentTarget)) {
          if (!img.complete) img.loading = 'eager'
        }
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const buttons = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([aria-hidden])'),
        )
        const index = buttons.indexOf(e.target as HTMLButtonElement)
        buttons[wrap(index + (e.key === 'ArrowLeft' ? -1 : 1), items.length)].focus({ preventScroll: true })
      }}
    >
      <div className="ribbon-belt">
        {Array.from({ length: near ? copies : 1 }, (_, n) => (
          <div key={n} className="ribbon-set">
            {items.map((p, i) => (
              <button
                key={p.id}
                className={'ribbon-shot' + (focus === i ? ' focused' : '')}
                data-index={i}
                style={{ '--aspect': p.width / p.height } as CSSProperties}
                aria-hidden={n ? true : undefined}
                tabIndex={n ? -1 : 0}
                draggable={false}
                onClick={(e) => {
                  if (moved.current && e.detail) return
                  open(photos, row ? start + i : i)
                }}
              >
                <img
                  loading="lazy"
                  decoding="async"
                  src={!near || !height ? undefined : p.src.startsWith('blob:') ? p.thumb : p.src}
                  srcSet={
                    near && height > 0 && typeof p.metadata?.srcSet === 'string'
                      ? p.metadata.srcSet
                      : undefined
                  }
                  sizes={Math.ceil((height * p.width) / p.height) + 'px'}
                  data-print-source={p.id}
                  alt={p.title}
                  draggable={false}
                />
                <time dateTime={p.date}>{p.date.replaceAll('-', '.')}</time>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function PhotoRibbon({ photos, open, Sunlight }: GalleryProps & { Sunlight: ComponentType }) {
  const [playing, setPlaying] = useState(
    () => !matchMedia(reducedMotion).matches && history.state?.ribbonPaused !== true,
  )
  const positions = useRef<number[]>(history.state?.ribbonRows ?? [0.062, 0.32])
  const windowRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>(() =>
    matchMedia(reducedMotion).matches || history.state?.ribbonSeen ? 'ready' : 'waiting',
  )
  const hasRows = photos.length >= 4
  const near = useApproach(windowRef, hasRows, 1)
  const ready = near && hasRows && playing && phase === 'ready'
  const [uncovered, setUncovered] = useState(false)
  useLayoutEffect(() => {
    if (!ready) return
    // Both rows share one check when a menu or dialog changes. Include
    // portals under body and dialogs that stay mounted between openings.
    const update = () => {
      setUncovered(
        !document.hidden && !document.querySelector('dialog[open], .top.expanded, .top [data-open]'),
      )
    }
    const observer = new MutationObserver(update)
    observer.observe(document.body, { childList: true })
    observer.observe(document.getElementById('root')!, { childList: true })
    observer.observe(document.documentElement, { subtree: true, attributeFilter: ['open'] })
    const header = document.querySelector('.top')
    if (header) observer.observe(header, { subtree: true, attributeFilter: ['class', 'data-open'] })
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [ready])
  useLayoutEffect(() => {
    const viewport = windowRef.current
    if (!near || !viewport || phase !== 'waiting') return
    let generation = 0
    let deadline = 0
    function cancel() {
      generation++
      clearTimeout(deadline)
    }
    // A quick jump can beat native lazy loading. Decode the first visible
    // frames together before pulling focus; a stalled request can't block the strip.
    const observer = new IntersectionObserver(
      ([entry]) => {
        cancel()
        if (!entry.isIntersecting || entry.intersectionRatio < 0.08) return
        const current = generation
        const reveal = () => {
          if (current === generation) setPhase('focusing')
        }
        const visible = visibleFrames(viewport)
        deadline = window.setTimeout(reveal, 2500)
        Promise.allSettled(
          visible.map((img) => {
            img.fetchPriority = 'high'
            img.loading = 'eager'
            return img.decode()
          }),
        ).then(reveal)
      },
      { threshold: 0.08 },
    )
    observer.observe(viewport)
    return () => {
      cancel()
      observer.disconnect()
    }
  }, [phase, hasRows, near])
  useLayoutEffect(() => {
    const preference = matchMedia(reducedMotion)
    const onChange = () => {
      if (preference.matches) setPhase('ready')
      setPlaying(!preference.matches && !history.state?.ribbonPaused)
    }
    const remember = (event: Event) => {
      if (event.type === 'click' && !(event.target as Element).closest('a, .ribbon-shot')) return
      if ((!location.hash || location.hash === '#/') && !history.state?.light)
        history.replaceState(
          { ...history.state, ribbonRows: positions.current, ribbonSeen: phase === 'ready' },
          '',
        )
    }
    preference.addEventListener('change', onChange)
    document.addEventListener('click', remember, true)
    window.addEventListener('pagehide', remember)
    return () => {
      preference.removeEventListener('change', onChange)
      document.removeEventListener('click', remember, true)
      window.removeEventListener('pagehide', remember)
    }
  }, [phase])
  if (!hasRows) return null
  return (
    <section
      className="ribbon"
      aria-label="时光相册选片"
      data-phase={phase}
      data-playing={playing || undefined}
    >
      {near && <Sunlight />}
      <div className="ribbon-head">
        <a href="#/dates">
          <span>时光相册</span> <em>Photographic diary</em>
          <ArrowUpRight />
        </a>
        <button
          aria-label={playing ? '暂停长卷' : '播放长卷'}
          onClick={() => {
            history.replaceState(
              { ...history.state, ribbonRows: positions.current, ribbonPaused: playing },
              '',
            )
            setPlaying(!playing)
          }}
        >
          {playing ? <Pause /> : <Play />}
        </button>
      </div>
      <div
        className="ribbon-window"
        ref={windowRef}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setPhase('ready')
        }}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) setPhase('ready')
        }}
      >
        {[0, 1].map((row) => (
          <RibbonRow
            key={row}
            photos={photos}
            open={open}
            row={row}
            start={Math.ceil(photos.length / 2)}
            near={near}
            playing={ready && uncovered}
            positions={positions.current}
          />
        ))}
      </div>
    </section>
  )
}
