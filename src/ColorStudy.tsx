import { Invite } from './prism/Invite'
import { cue } from './cue'
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, Pipette, Scan } from 'lucide-react'
import {
  colorName,
  nearest,
  sample,
  sheet,
  sheetNumber,
  similarity,
  type Drop,
  type Pigments,
} from './pigment'
import { usePigments } from './usePigments'
import { useWatercolorMask, Watercolor } from './Watercolor'
import { GalleryPrint, MountedPrint } from './GalleryPrint'
import { sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import { mod, quiet } from './useTrack'
import { canPrefetch } from './network'
import type { GalleryProps, Photo } from './types'
import './colorStudy.css'

type ColorChoice = { source: string; drop: Drop; previous?: string }

// A single bead follows a short arc from the point on the real print (or
// the paint box) to the watercolour. All coordinates stay local to the desk.
function carryPigment(desk: HTMLElement, tone: Drop, sample?: HTMLElement) {
  const bead = desk.querySelector<HTMLElement>('.pigment-bead')!
  bead.getAnimations().forEach((a) => a.cancel())
  const paper = desk.querySelector('.drop > canvas')
  if (quiet() || !paper || document.hidden) return
  const origin = (sample ?? desk.querySelector('.picker')!).getBoundingClientRect()
  const to = paper.getBoundingClientRect()
  const bounds = desk.getBoundingClientRect()
  const x = origin.left + origin.width * (sample ? 0.5 : tone.x)
  const y = origin.top + origin.height * (sample ? 0.5 : tone.y)
  const dx = to.left + to.width / 2 - x
  const dy = to.top + to.height / 2 - y
  const rise = Math.min(68, Math.hypot(dx, dy) * 0.21)
  const arc = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    const px = x - bounds.left + t * dx
    const py = y - bounds.top + t * dy - 4 * t * (1 - t) * rise
    return {
      transform: `translate(${px}px, ${py}px) scale(${0.65 + t * t})`,
      opacity: Math.min(1, t * 8, (1 - t) * 5),
    }
  })
  bead.animate(arc, { duration: 440, easing: 'cubic-bezier(.31,.05,.46,1)' })
}

function Picker({
  photo,
  print,
  study,
  tone,
  select,
  show,
}: {
  photo: Photo
  print: HTMLImageElement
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
    preview(undefined)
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
        <GalleryPrint photo={photo} print={print} sharp sizes="(max-width: 700px) 90vw, 50vw" />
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
            data-below={over.y < 0.27 || undefined}
            style={{
              top: over.y * 100 + '%',
              left: `clamp(min(45px, 50%), ${over.x * 100}%, max(50%, 100% - 45px))`,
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

function Wash({
  tone,
  previous,
  study,
  pick,
}: {
  tone?: Drop
  previous?: string
  study?: Pigments | null
  pick: (p: Drop, sample?: HTMLElement) => void
}) {
  const mask = useWatercolorMask()
  const name = tone ? colorName(tone) : ''
  return (
    <div className="wash">
      <div className="pigment-pool" role="status" aria-live="polite" aria-atomic>
        {mask !== undefined && tone && (
          <div key={tone.hex} className="drop" data-wet={!!previous || undefined}>
            {previous && (
              <span className="last-wash" aria-hidden>
                <Watercolor mask={mask} color={previous} />
              </span>
            )}
            <Watercolor mask={mask} color={tone.hex} />
            <div className={tone.L < 0.56 ? 'white-label' : ''}>
              <strong>{name}</strong>
              <small>{tone.hex}</small>
            </div>
          </div>
        )}
      </div>
      <div className="wash-samples">
        <div className="paintbox">
          {mask !== undefined &&
            study?.palette.map((p) => (
              <button
                key={p.hex}
                aria-label={'拾取' + colorName(p) + ' ' + p.hex}
                onClick={(event) => pick(p, event.currentTarget)}
                title={colorName(p)}
                aria-pressed={p.hex === tone?.hex}
              >
                <Watercolor mask={mask} small color={p.hex} />
              </button>
            ))}
        </div>
        <div className="wash-note">
          <p>
            <Pipette size={17} strokeWidth={1.45} />
            {study === null ? (
              '此图暂时无法取色，可换一张'
            ) : study && mask !== undefined ? (
              <>
                <span>点按或拖动</span>
                <small>轻点拾色</small>
              </>
            ) : (
              '正在调色…'
            )}
          </p>
          {tone && study && <Invite palette={study.palette} tone={tone} />}
        </div>
      </div>
    </div>
  )
}
function Matches({
  photos,
  prints,
  items,
  pick,
  active,
  first,
  count,
  change,
  picked,
}: {
  photos: Photo[]
  prints: Map<Photo, HTMLImageElement>
  items: { i: number; drop?: Drop }[]
  pick: (i: number, c?: Drop) => void
  active: number
  first: number
  count: number
  change: (i: number) => void
  picked?: ColorChoice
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
  // A new choice starts at the closest match. Thumbnail decoding and
  // previews under a moving finger should leave the reader's place alone.
  useLayoutEffect(() => {
    line.current!.scrollLeft = 0
  }, [first, picked])
  const nudge = (by: number) =>
    line.current?.scrollBy({
      left: by * line.current.clientWidth * 0.83,
      behavior: quiet() ? 'instant' : 'smooth',
    })
  return (
    <div className="pigment-shelf">
      <div className="pigment-actions">
        <h2>相近的颜色</h2>
        <i aria-hidden>
          <svg key={picked?.drop.hex} viewBox="0 0 156 10" preserveAspectRatio="none">
            <path d="M1 7Q36 1 140 3L126 4 155 5Q111 5 34 9L48 7 10 9Z" />
          </svg>
        </i>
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
        {items.map(({ i, drop }, rank) => {
          const photo = photos[i]
          return (
            <button
              key={photo.id}
              data-id={photo.id}
              aria-label={'从这张拾色 ' + photo.title + (drop ? '，' + colorName(drop) : '')}
              onClick={() => {
                pick(i, drop)
                if (line.current) line.current.scrollLeft = 0
              }}
              style={sceneStyle({
                '--paint': drop?.hex ?? 'transparent',
                '--ratio': photo.width / photo.height,
                '--spot-x': (drop?.x ?? 0.5) * 100 + '%',
                '--spot-y': drop?.y ?? 0.5,
              })}
            >
              <MountedPrint image={prints.get(photo)!} />
              {drop && (
                <i
                  aria-hidden
                  key={picked?.drop.hex}
                  className="match-point"
                  data-echo={picked ? '' : undefined}
                  style={{ animationDelay: 0.38 + Math.min(rank, 6) * 0.06 + 's' }}
                />
              )}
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
  const [currentIndex, setIndex] = useState(() => history.state?.position || 0)
  const index = mod(currentIndex, count)
  const desk = useRef<HTMLDivElement>(null)
  const [selection, setPicked] = useState<ColorChoice>()
  const [limit] = useState(() => (canPrefetch() ? 24 : 10))
  // Recompute the interleaving if a refresh removes public photographs.
  // Changing the eyedropper within one sheet keeps its mounted prints.
  const first = sheetNumber(count, index, limit)
  const group = useMemo(() => sheet(count, first, limit), [count, first, limit])
  const { index: library, prints } = usePigments(photos, group.items)
  const current = photos[index]
  const study = library.get(current.thumb)
  // A publication change can replace an image without changing its index.
  const picked = selection?.source === current.thumb ? selection : undefined
  const tone = picked?.drop ?? study?.palette[0]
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
  function chooseTone(drop: Drop, sample?: HTMLElement) {
    carryPigment(desk.current!, drop, sample)
    setPicked({
      source: current.thumb,
      drop,
      previous: quiet() || drop.hex === tone?.hex ? undefined : tone?.hex,
    })
    cue('pigment', drop.L)
  }
  function pick(i: number, c?: Drop) {
    desk.current
      ?.querySelector('.pigment-bead')
      ?.getAnimations()
      .forEach((a) => a.cancel())
    setIndex(i)
    setPicked(c ? { source: photos[i].thumb, drop: c } : undefined)
    history.replaceState({ ...history.state, position: i }, '')
  }
  return (
    <div className="color-study" style={sceneStyle({ '--pigment': tone?.hex ?? '#ece9dd' })}>
      <div className="pigment-desk" ref={desk}>
        <Picker
          key={current.id}
          photo={current}
          print={prints.get(current)!}
          tone={tone}
          study={study}
          select={chooseTone}
          show={() => open(photos, index)}
        />
        <Wash tone={tone} previous={picked?.previous} study={study} pick={chooseTone} />
        <i className="pigment-bead" aria-hidden />
      </div>
      {matches.length > 0 && (
        <Matches
          prints={prints}
          photos={photos}
          items={matches}
          pick={pick}
          first={first}
          active={group.active}
          count={group.count}
          change={(i) => pick(i)}
          picked={picked}
        />
      )}
    </div>
  )
}
