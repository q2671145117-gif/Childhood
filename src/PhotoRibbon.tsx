import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, Pause, Play } from 'lucide-react'
import { Sunlight } from './Sunlight'
import type { GalleryProps } from './types'
import './ribbon.css'

const wrap = (x: number, span: number) => ((x % span) + span) % span
type RowProps = GalleryProps & {
  start: number
  row: number
  playing: boolean
  positions: number[]
}

function RibbonRow({ photos, open, start, row, playing, positions }: RowProps) {
  const items = row === 0 ? photos.slice(0, start) : photos.slice(start)
  const selection = items.map((p) => p.id).join(',')
  const track = useRef<HTMLDivElement>(null)
  const [copies, setCopies] = useState(1)
  const dragging = useRef<{ id: number; x: number; initial: number } | null>(null)
  const moved = useRef(false)
  const advance = useRef<(delta: number) => void>(() => {})
  const reading = useRef(false)

  useLayoutEffect(() => {
    const el = track.current!
    const prints = Array.from(el.querySelectorAll('button'))
    let centers: number[] = []
    let span = 0
    let width = 0
    let margin = 0
    let handle = 0
    let last = 0
    // Work in fractions of one set of photos so a resize doesn't lose our place.
    function render(delta: number) {
      if (!span) return
      const phase = wrap(positions[row] + delta / span, copies)
      positions[row] = phase
      const distance = phase * span
      const radius = Math.max(width / 2, 360)
      for (const [i, button] of prints.entries()) {
        const x = wrap(centers[i] - distance + margin, copies * span) - margin
        // Recycle each photograph only when fully past the edge. The shallow
        // curve stays fixed in the viewport while the prints travel along it.
        const d = Math.max(-1.35, Math.min(1.35, (x - width / 2) / radius))
        const y = -d * d * Math.min(30, radius * 0.036)
        button.style.transform =
          'translate3d(' + (x - centers[i]) + 'px,' + y + 'px,0) rotate(' + -d * 4.0 + 'deg)'
      }
    }
    advance.current = render
    function measure() {
      width = el.clientWidth
      centers = prints.map((p) => p.offsetLeft + p.offsetWidth / 2)
      const gap = parseFloat(getComputedStyle(el).columnGap)
      const end = prints[items.length - 1]
      span = end.offsetLeft + end.offsetWidth + gap
      margin = Math.max(...prints.map((p) => p.offsetWidth)) / 2 + 24
      // Only very short rows need extra copies to cover the viewport.
      if (span) setCopies(Math.ceil((width + margin * 2) / span))
      render(0)
    }
    function tick(now: number) {
      const seconds = last ? Math.min(0.064, (now - last) / 1000) : 0
      last = now
      if (!reading.current && !dragging.current && !document.querySelector('dialog[open],.top.expanded')) {
        const speed = Math.min(47, Math.max(24, width * 0.025))
        render(seconds * speed * (row ? -0.88 : 1))
      }
      handle = requestAnimationFrame(tick)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    resize.observe(prints[0])
    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(handle)
      last = 0
      if (entry.isIntersecting) handle = requestAnimationFrame(tick)
    })
    if (playing) visibility.observe(el)
    measure()
    return () => {
      resize.disconnect()
      visibility.disconnect()
      cancelAnimationFrame(handle)
    }
  }, [copies, items.length, selection, row, positions, playing])

  return (
    <div
      className="ribbon-strip"
      ref={track}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        moved.current = false
        reading.current = false
        dragging.current = { id: e.pointerId, x: e.clientX, initial: e.clientX }
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const gesture = dragging.current
        if (!gesture || gesture.id !== e.pointerId) return
        if (Math.abs(e.clientX - gesture.initial) > 5) moved.current = true
        if (moved.current) {
          advance.current(gesture.x - e.clientX)
          gesture.x = e.clientX
        }
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === dragging.current?.id) dragging.current = null
      }}
      onBlur={() => {
        reading.current = false
      }}
      onFocus={(e) => {
        if (!e.target.matches(':focus-visible') || dragging.current) return
        reading.current = true
        const bounds = e.target.getBoundingClientRect()
        advance.current(bounds.left + bounds.width / 2 - e.currentTarget.clientWidth / 2)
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
      {Array.from({ length: copies }, (_, n) =>
        items.map((p, i) => (
          <button
            key={p.id + '-' + n}
            className="ribbon-shot"
            style={{ '--aspect': Math.min(1.66, Math.max(0.79, p.width / p.height)) } as CSSProperties}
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
              src={p.thumb}
              srcSet={p.src.startsWith('blob:') ? undefined : p.src + ' 2x'}
              alt={p.title}
              draggable={false}
            />
            <time dateTime={p.date}>{p.date.replaceAll('-', ' . ')}</time>
          </button>
        )),
      )}
    </div>
  )
}

export function PhotoRibbon({ photos, open }: GalleryProps) {
  const [playing, setPlaying] = useState(
    () => !matchMedia('(prefers-reduced-motion: reduce)').matches && history.state?.ribbonPaused !== true,
  )
  const positions = useRef<number[]>(history.state?.ribbonRows ?? [0.054, 0.31])
  useLayoutEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setPlaying(!preference.matches && !history.state?.ribbonPaused)
    const remember = (event: Event) => {
      if (event.type === 'click' && !(event.target as Element).closest('a, .ribbon-shot')) return
      if ((!location.hash || location.hash === '#/') && !history.state?.light)
        history.replaceState({ ...history.state, ribbonRows: positions.current }, '')
    }
    preference.addEventListener('change', onChange)
    document.addEventListener('click', remember, true)
    window.addEventListener('pagehide', remember)
    return () => {
      preference.removeEventListener('change', onChange)
      document.removeEventListener('click', remember, true)
      window.removeEventListener('pagehide', remember)
    }
  }, [])
  if (photos.length < 4) return null
  return (
    <section className="ribbon" aria-label="时光相册选片">
      <Sunlight />
      <div className="ribbon-head">
        <a href="#/dates">
          时光相册 <em>Photographic diary</em>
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
      {[0, 1].map((row) => (
        <RibbonRow
          key={row}
          photos={photos}
          open={open}
          row={row}
          start={Math.ceil(photos.length / 2)}
          playing={playing}
          positions={positions.current}
        />
      ))}
    </section>
  )
}
