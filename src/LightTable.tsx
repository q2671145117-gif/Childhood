import { CompareButton } from './compare/CompareButton'
import { memo, useContext, useLayoutEffect, useMemo, useState, useRef } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ArrowUpRight, ChevronDown, Film, GalleryHorizontal, Shuffle } from 'lucide-react'
import { GalleryPrint } from './GalleryPrint'
import { FrameSteps, ordinal } from './ExhibitTools'
import { formatted, type ArchiveSet } from './days'
import { Presentation, sceneStyle } from './scene'
import { clamp, mod, quiet, useTrack } from './useTrack'
import { cue } from './cue'
import type { GalleryProps, Photo } from './types'
import './lightTable.css'

type Props = ArchiveSet & Pick<GalleryProps, 'open'> & { day: string }
type Side = 'leftPrint' | 'rightPrint'
const edge = Array.from({ length: 8 }, (_, i) => <i key={i} />)
const FilmEdges = memo(function FilmEdges({ number, side }: { number?: number; side: Side }) {
  return (
    <>
      <span aria-hidden className="film-edge">
        {edge}
      </span>
      <span aria-hidden className="film-edge bottom">
        {edge}
      </span>
      {number !== undefined && (
        <span aria-hidden className="frame-mark">
          {side === 'leftPrint' ? 'A' : 'B'}　{ordinal(number)}
          <b />
        </span>
      )}
    </>
  )
})

function useReel(photos: Photo[], side: Side, vertical: boolean, active: boolean, proof: boolean) {
  const reel = useRef<HTMLDivElement>(null)
  const count = photos.length
  const track = useTrack({
    count,
    initial: clamp(history.state?.[side] || 0, 0, count - 1),
    distance: () => {
      const field = reel.current?.querySelector<HTMLElement>('.negative')
      return (vertical ? field?.offsetHeight : field?.offsetWidth) || 320
    },
    vertical,
    duration: proof ? 0 : 680,
    keyboard: active,
    remember: (n) => {
      cue('slide', side === 'leftPrint' ? -0.65 : 0.65)
      history.replaceState({ ...history.state, [side]: n }, '')
    },
  })
  return { track, reel, side, photos }
}

type Reel = ReturnType<typeof useReel>
function ReelWindow({ reel, track, photos, side, open }: Reel & Pick<Props, 'open'>) {
  const count = photos.length
  const { index, position, target, jump, gestures, dragging } = track
  const center = Math.round(position)
  const frames = []
  for (let n = center - 2; n <= center + 2; n++) {
    const i = mod(n, count)
    const current = n === target
    const photo = photos[i]
    // A single exposure sits between empty leaders, never beside copies of itself.
    const distance = n - position
    const blank = count < 3 && (distance <= -count / 2 || distance > count / 2)
    frames.push(
      <div
        className="negative"
        data-selected={current || undefined}
        key={n}
        style={sceneStyle({ '--advance': distance })}
      >
        <FilmEdges side={side} number={blank ? undefined : i + 1} />
        {!blank && (
          <button
            className="negative-shot"
            tabIndex={current ? 0 : -1}
            aria-current={current || undefined}
            aria-hidden={!current}
            aria-label={'查看原幅 ' + photo.title}
            onClick={() => (current ? open(photos, index) : jump(n))}
          >
            <span
              className="positive"
              data-roll={current ? side : undefined}
              style={sceneStyle({ '--format': photo.width / photo.height })}
            >
              <GalleryPrint
                photo={photo}
                sharp={current}
                anticipate={Math.abs(distance) < 1.05}
                sizes="(orientation:portrait) 91vw, 45vw"
              />
            </span>
          </button>
        )}
      </div>,
    )
  }
  return (
    <div
      className="table-glass"
      ref={reel}
      role="region"
      aria-label={side === 'leftPrint' ? '老师的胶片' : '孩子的胶片'}
      data-drag={dragging}
      {...gestures}
    >
      <div className="film-path">{frames}</div>
      <i className="guide-top" aria-hidden />
      <i className="guide-bottom" aria-hidden />
    </div>
  )
}

function Caption({ photos, side, track: { index, step, jump } }: Reel) {
  const p = photos[index]
  const author = p.cloud ? p.photographerLabel : p.category === 'kids' ? p.child : ''
  const name = side === 'leftPrint' ? '我的镜头' : '小小摄影师'
  const title = /^\d{4}-\d\d-\d\d(?:\s*[·•]\s*\d+)?$/.test(p.title) ? '' : p.title
  return (
    <div className="film-credit">
      <div aria-live="polite">
        <h2>{name}</h2>
        {(title || author) && <span>{[title, author].filter(Boolean).join('　·　')}</span>}
      </div>
      {photos.length > 1 ? (
        <FrameSteps count={photos.length} index={index} step={step} jump={jump} noun={name + '作品'} />
      ) : (
        <span className="one-exposure">01 / 01</span>
      )}
    </div>
  )
}

function DoublePrint({
  current,
  open,
  page,
  engage,
}: {
  current: Reel[]
  open: Props['open']
  page: { width: number; height: number }
  engage: (side: Side) => void
}) {
  const paper = useRef<HTMLDivElement>(null)
  const previous = useRef<{ id: string; box: DOMRect }[]>([])
  const [first, second] = current.map((r) => r.photos[r.track.index])
  // In the joined print, only the new image develops. Let the untouched
  // photograph glide with the paper if the companion changes aspect ratio.
  useLayoutEffect(() => {
    const before = previous.current
    if (!paper.current) return
    previous.current = Array.from(paper.current.querySelectorAll('button')).map((el, i) => {
      const image = el.querySelector<HTMLImageElement>('img[data-print-source]')!
      const id = image.dataset.printSource!
      const old = before[i]
      el.getAnimations().forEach((a) => a.cancel())
      const box = el.getBoundingClientRect()
      if (old && !quiet()) {
        if (old.id !== id)
          el.animate(
            [
              { opacity: 0.12, filter: 'brightness(1.14) blur(6px)' },
              { opacity: 1, filter: 'none' },
            ],
            { duration: 570 },
          )
        else if (old.box.width !== box.width || old.box.left !== box.left || old.box.top !== box.top) {
          const a = old.box
          const move =
            'translate(' +
            (a.x - box.x + (a.width - box.width) / 2) +
            'px,' +
            (a.y - box.y + (a.height - box.height) / 2) +
            'px)'
          el.animate([{ transform: move + ' scale(' + a.width / box.width + ')' }, { transform: 'none' }], {
            duration: 470,
            easing: 'cubic-bezier(.22,.72,.14,1)',
          })
        }
      }
      return { id, box }
    })
  }, [first.id, second.id, page.width, page.height])
  const a = first.width / first.height,
    b = second.width / second.height
  const pad = clamp(Math.min(page.width, page.height) * 0.033, 7, 32),
    gap = pad * 0.44
  const w = page.width - pad * 2,
    h = page.height - pad * 2
  const height = Math.min((w - gap) / (a + b), h)
  const width = Math.min(w, (h - gap) / (1 / a + 1 / b))
  // Pick the arrangement offering most actual image area, even when both
  // pictures are upright and the reader turns the phone on its side.
  const stack = width * width * (1 / a + 1 / b) > height * height * (a + b)
  if (Math.min(width, height) <= 0) return null
  return (
    <div ref={paper} className="double-print" data-stacked={stack} style={{ padding: pad, gap }}>
      {current.map(({ photos, side, track }) => {
        const photo = photos[track.index]
        const aspect = photo.width / photo.height
        return (
          <button
            key={side}
            data-roll={side}
            onFocusCapture={() => engage(side)}
            onPointerDownCapture={() => engage(side)}
            onWheelCapture={() => engage(side)}
            {...track.gestures}
            style={{ width: stack ? width : height * aspect, height: stack ? width / aspect : height }}
            onClick={() => open(photos, track.index)}
            aria-label={'查看原幅 ' + photo.title}
          >
            <GalleryPrint key={photo.id} photo={photo} sharp sizes="(orientation:portrait) 92vw, 50vw" />
          </button>
        )
      })}
    </div>
  )
}

export default function LightTable({ groups, dates, open, day }: Props) {
  const present = useContext(Presentation)
  const { shared, teacher, kids } = useMemo(() => {
    const pool = groups.get(day)!
    return {
      shared: dates.filter((d) => {
        const items = groups.get(d)!
        return items.some((p) => p.category !== items[0].category)
      }),
      teacher: pool.filter((p) => p.category === 'teacher'),
      kids: pool.filter((p) => p.category === 'kids'),
    }
  }, [groups, dates, day])
  const [proof, print] = useState<boolean>(!!history.state?.pairProof)
  const [page, resize] = useState({ width: 0, height: 0 })
  const [threaded, settle] = useState(proof)
  const [active, engage] = useState<Side>(() => (teacher.length > 1 ? 'leftPrint' : 'rightPrint'))
  const [vertical, rotate] = useState(() => innerWidth > innerHeight)
  const bed = useRef<HTMLDivElement>(null)
  const turn = useRef<ViewTransition | undefined>(undefined)
  const left = useReel(teacher, 'leftPrint', vertical && !proof, active === 'leftPrint', proof)
  const right = useReel(kids, 'rightPrint', vertical && !proof, active === 'rightPrint', proof)
  const sides = [left, right]
  const movable = teacher.length > 1 || kids.length > 1
  useLayoutEffect(() => {
    const query = matchMedia('(orientation:landscape)')
    const update = () => rotate(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useLayoutEffect(() => {
    if (!proof || !bed.current) return
    const el = bed.current
    const measure = () => resize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(el)
    return () => observer.disconnect()
  }, [proof])
  function compare() {
    settle(true)
    const desk = bed.current!
    const root = document.documentElement
    const next = !proof
    history.replaceState({ ...history.state, pairProof: next }, '')
    cue('paper', next ? 0.43 : -0.43)
    if (quiet() || !document.startViewTransition || root.dataset.exposure) {
      print(next)
      return
    }
    // Only the two positive images travel. Their new positions are measured
    // by the browser, including a switch from side by side to stacked.
    turn.current?.skipTransition()
    root.dataset.proof = next ? 'join' : 'pick'
    const motion = document.startViewTransition(() => {
      if (desk.isConnected) flushSync(() => print(next))
    })
    turn.current = motion
    const finish = () => {
      if (turn.current !== motion) return
      delete root.dataset.proof
      turn.current = undefined
    }
    void motion.ready.catch(() => undefined)
    void motion.finished.then(finish, finish)
  }
  useLayoutEffect(
    () => () => {
      if (turn.current) {
        turn.current.skipTransition()
        turn.current = undefined
        delete document.documentElement.dataset.proof
      }
    },
    [],
  )
  const parent = history.state?.pairParent
  const dayPath = '#/dates/' + day
  const previousDay = typeof parent === 'string' && /^#\/dates\/\d{4}-\d\d-\d\d$/.test(parent)
  const exit = parent === '#/' || previousDay ? parent : dayPath
  function returnToParent(e: React.MouseEvent<HTMLAnchorElement>) {
    if (parent !== e.currentTarget.hash || e.button || e.metaKey || e.shiftKey || e.ctrlKey || e.altKey)
      return
    e.preventDefault()
    history.back()
  }
  return (
    <section
      className="pair-table"
      data-proof={proof}
      data-threaded={threaded}
      onAnimationEnd={(event) => {
        if (
          event.animationName.startsWith('thread-') &&
          (event.target as Element).closest('.table-channel:last-child')
        )
          settle(true)
      }}
    >
      <div className="pair-top">
        <a
          className="pair-return"
          href={exit}
          aria-label={parent === '#/' ? '回到首页' : exit === dayPath ? '返回当日相册' : '返回之前的相册'}
          onClick={returnToParent}
        >
          <ArrowLeft />
        </a>
        <h1>
          同一天，两种目光 <em lang="en">Side by side</em>
        </h1>
        <div className="pair-actions">
          {shared.length > 1 ? (
            <label>
              {formatted(day)} <ChevronDown />
              <select
                value={day}
                aria-label="选择两个镜头共同的拍摄日"
                onChange={(e) =>
                  present('#/dates/' + e.target.value + '/duet', { leftPrint: 0, rightPrint: 0 })
                }
              >
                {shared.map((d) => (
                  <option value={d} key={d}>
                    {formatted(d)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <a href={dayPath} onClick={returnToParent}>
              {formatted(day)} <ArrowUpRight />
            </a>
          )}
          {movable && (
            <button
              className="pair-shuffle"
              onClick={() => {
                left.track.step(1)
                right.track.step(-1)
              }}
            >
              <Shuffle />
              换一对
            </button>
          )}
          <CompareButton left={teacher} right={kids} a={left.track.index} b={right.track.index} />
          <button className="pair-mount" aria-pressed={proof} onClick={compare}>
            {proof ? (
              <>
                <Film />
                选片
              </>
            ) : (
              <>
                <GalleryHorizontal />
                合看
              </>
            )}
          </button>
        </div>
      </div>
      <div className="pair-bed" ref={bed}>
        {!proof &&
          sides.map((r) => (
            <div
              className="table-channel"
              key={r.side}
              onFocusCapture={() => engage(r.side)}
              onPointerDownCapture={() => engage(r.side)}
              onWheelCapture={() => engage(r.side)}
            >
              <ReelWindow {...r} open={open} />
              <Caption {...r} />
            </div>
          ))}
        {proof && <DoublePrint engage={engage} current={sides} open={open} page={page} />}
      </div>
      {proof && (
        <div className="proof-caption">
          {sides.map((r) => (
            <div
              key={r.side}
              onFocusCapture={() => engage(r.side)}
              onPointerDownCapture={() => engage(r.side)}
            >
              <Caption {...r} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
