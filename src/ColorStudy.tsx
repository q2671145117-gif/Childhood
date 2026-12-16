import { cue } from './cue'
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, Pipette, Scan } from 'lucide-react'
import { colorName, nearest, sample, sheet, similarity, type Drop, type Pigments } from './pigment'
import { usePigments } from './usePigments'
import { Watercolor } from './Watercolor'
import { GalleryPrint } from './GalleryPrint'
import { sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import { clamp, mod, quiet } from './useTrack'
import { canPrefetch } from './network'
import type { GalleryProps, Photo } from './types'
import './colorStudy.css'

function Picker({
  photo,
  study,
  tone,
  select,
  show,
}: {
  photo: Photo
  study: Pigments | null | undefined
  tone?: Drop
  select: (tone: Drop) => void
  show: () => void
}) {
  const [over, preview] = useState<Drop>()
  function read(e: PointerEvent<HTMLButtonElement>) {
    if (!study || !e.isPrimary) return
    const rect = e.currentTarget.getBoundingClientRect()
    return sample(study.pixels, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
  }
  function keyboard(e: KeyboardEvent) {
    if (!study || !tone || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const x = +(e.key === 'ArrowRight') - +(e.key === 'ArrowLeft')
    const y = +(e.key === 'ArrowDown') - +(e.key === 'ArrowUp')
    const { pixels } = study
    select(sample(pixels, tone.x + x / pixels.width, tone.y + y / pixels.height))
  }
  return (
    <div className="pigment-print" style={sceneStyle({ '--ratio': photo.width / photo.height })}>
      <button
        className="picker"
        aria-label={'在「' + photo.title + '」上拾色，可用方向键移动'}
        disabled={!study}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId)
            preview(read(e))
          }
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) preview(read(e))
        }}
        onPointerUp={(e) => {
          if (e.button === 0) {
            const next = read(e)
            if (next) select(next)
            preview(undefined)
          }
        }}
        onPointerLeave={() => preview(undefined)}
        onPointerCancel={() => preview(undefined)}
        onKeyDown={keyboard}
        onClick={(e) => {
          if (e.detail === 0 && study) {
            const i = study.palette.findIndex((c) => c.hex === tone?.hex)
            select(study.palette[(i + 1) % study.palette.length])
          }
        }}
      >
        <GalleryPrint photo={photo} sharp sizes="(max-width: 700px) 90vw, 50vw" />
        {tone && (
          <i
            className="pipette-dot"
            style={{
              top: tone.y * 100 + '%',
              left: tone.x * 100 + '%',
              background: tone.hex,
            }}
          />
        )}
        {over && (
          <span
            aria-hidden
            className="color-lens"
            style={{
              top: over.y * 100 + '%',
              left: clamp(over.x, 0.12, 0.88) * 100 + '%',
              background: over.hex,
              color: over.L > 0.56 ? '#161814' : 'white',
            }}
          >
            <span>{colorName(over)}</span>
          </span>
        )}
      </button>
      <button
        className="pigment-label"
        onClick={show}
        aria-label={'查看原幅 ' + photo.title + ' ' + photo.child}
      >
        <span>{photo.title}</span>
        {photo.child && <small>{photo.child}</small>}
        <Scan size={19} strokeWidth={1.3} />
      </button>
    </div>
  )
}

function Wash({ tone, study, pick }: { tone?: Drop; study?: Pigments | null; pick: (p: Drop) => void }) {
  const name = tone ? colorName(tone) : ''
  return (
    <div className="wash">
      <div className="pigment-pool" role="status" aria-live="polite" aria-atomic>
        {tone && (
          <div key={tone.hex} className="drop">
            <Watercolor color={tone.hex} />
            <div className={tone.L < 0.56 ? 'white-label' : ''}>
              <strong>{name}</strong>
              <small>{tone.hex}</small>
            </div>
          </div>
        )}
      </div>
      <div className="wash-samples">
        <div className="paintbox">
          {study?.palette.map((p) => (
            <button
              key={p.hex}
              aria-label={'拾取' + colorName(p) + ' ' + p.hex}
              onClick={() => pick(p)}
              title={colorName(p)}
              aria-pressed={p.hex === tone?.hex}
            >
              <Watercolor small color={p.hex} />
            </button>
          ))}
        </div>
        <p>
          <Pipette size={17} strokeWidth={1.45} />
          {study === null ? '此图暂时无法取色，可换一张' : study ? '轻点照片，拾取颜色' : '正在调色…'}
        </p>
      </div>
    </div>
  )
}
function Matches({
  photos,
  items,
  pick,
  active,
  first,
  count,
  change,
}: {
  photos: Photo[]
  items: { i: number; drop?: Drop }[]
  pick: (i: number, c?: Drop) => void
  active: number
  first: number
  count: number
  change: (i: number) => void
}) {
  const line = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ prev: false, next: false })
  useLayoutEffect(() => {
    const el = line.current!
    const measure = () => {
      const prev = el.scrollLeft > 1
      const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setEdges((before) => (before.prev === prev && before.next === next ? before : { prev, next }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [items])
  const positions = useRef(new Map<string, number>())
  // FLIP brings existing prints to their new ranks. Avoid retriggering every
  // time one more thumbnail decodes or when a finger is panning the strip.
  useLayoutEffect(() => {
    const rail = line.current!
    const before = positions.current
    const next = new Map<string, number>()
    const move = !quiet() && before.size === items.length && !rail.scrollLeft
    for (const el of rail.querySelectorAll('button')) {
      const key = el.dataset.id!
      const x = el.offsetLeft
      const from = before.get(key)
      next.set(key, x)
      if (move && from !== undefined && from !== x && Math.min(from, x) < rail.clientWidth) {
        el.getAnimations().forEach((a) => a.cancel())
        el.animate([{ transform: 'translateX(' + (from - x) + 'px)' }, { transform: 'translateX(0)' }], {
          duration: 650,
          easing: 'cubic-bezier(.2,.68,.28,1)',
        })
      }
    }
    positions.current = next
  }, [items])
  const nudge = (by: number) =>
    line.current?.scrollBy({
      left: by * line.current.clientWidth * 0.83,
      behavior: quiet() ? 'instant' : 'smooth',
    })
  return (
    <div className="pigment-shelf">
      <div className="pigment-actions">
        <h2>相近的颜色</h2>
        <i />
        {count > 1 && (
          <div>
            <button aria-label="上一组颜色" onClick={() => change(mod(active - 1, count))}>
              <ArrowLeft size={16} />
            </button>
            <span>
              {ordinal(active + 1)} / {ordinal(count)}
            </span>
            <button onClick={() => change(mod(active + 1, count))}>
              换一组
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </div>
      <div className="pigment-roll" ref={line}>
        {items.map(({ i, drop }) => {
          const photo = photos[i]
          return (
            <button
              key={photo.id}
              data-id={photo.id}
              aria-label={'从这张拾色 ' + photo.title}
              onClick={() => {
                pick(i, drop)
                if (line.current) line.current.scrollLeft = 0
              }}
              style={sceneStyle({
                '--paint': drop?.hex ?? 'transparent',
                '--ratio': photo.width / photo.height,
              })}
            >
              <img
                draggable={false}
                key={photo.thumb}
                loading="lazy"
                crossOrigin="anonymous"
                src={photo.thumb}
                alt=""
                onError={(e) => {
                  const img = e.currentTarget
                  if (img.hasAttribute('crossorigin')) {
                    img.removeAttribute('crossorigin')
                    img.src = photo.thumb
                  }
                }}
              />
            </button>
          )
        })}
      </div>
      <div className="move-colors" key={first}>
        <button disabled={!edges.prev} aria-label="往左看相近的颜色" onClick={() => nudge(-1)}>
          <ArrowLeft />
        </button>
        <button disabled={!edges.next} aria-label="往右看相近的颜色" onClick={() => nudge(1)}>
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}

export default function ColorStudy({ photos, open }: GalleryProps) {
  const count = photos.length
  const [origin, start] = useState(() => mod(history.state?.position || 0, count))
  const first = mod(origin, count)
  const [currentIndex, setIndex] = useState(first)
  const index = mod(currentIndex, count)
  const [picked, setPicked] = useState<Drop>()
  const limit = canPrefetch() ? 24 : 10
  const group = useMemo(() => sheet(count, first, limit), [count, first, limit])
  const library = usePigments(photos, group.items, first)
  const current = photos[index]
  const study = library.get(current.thumb)
  const tone = picked ?? study?.palette[0]
  const matches = useMemo(() => {
    const ranked = group.items
      .filter((i) => i !== index)
      .map((i) => {
        const colors = library.get(photos[i].thumb)?.palette
        const drop = tone && colors ? nearest(tone, colors) : undefined
        return { i, drop, score: tone && drop ? similarity(tone, drop) : Infinity }
      })
    // Wait for the whole small group before rearranging under the pointer.
    return group.items.every((i) => library.has(photos[i].thumb))
      ? ranked.sort((a, b) => a.score - b.score)
      : ranked
  }, [library, index, photos, tone, group])
  function chooseTone(drop: Drop) {
    setPicked(drop)
    cue('pigment', drop.L)
  }
  function pick(i: number, c?: Drop) {
    setIndex(i)
    setPicked(c)
    history.replaceState({ ...history.state, position: i }, '')
  }
  return (
    <div className="color-study" style={sceneStyle({ '--pigment': tone?.hex ?? '#ece9dd' })}>
      <div className="pigment-desk">
        <Picker
          key={current.id}
          photo={current}
          tone={tone}
          study={study}
          select={chooseTone}
          show={() => open(photos, index)}
        />
        <Wash tone={tone} study={study} pick={chooseTone} />
      </div>
      {matches.length > 0 && (
        <Matches
          photos={photos}
          items={matches}
          pick={pick}
          first={first}
          active={group.active}
          count={group.count}
          change={(i) => {
            start(i)
            pick(i)
          }}
        />
      )}
    </div>
  )
}
