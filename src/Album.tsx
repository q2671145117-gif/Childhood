import { Proof, hasMeteredProof } from './Proof'
import { cue } from './cue'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronDown, RotateCcw, Scan } from 'lucide-react'
import { GalleryPrint } from './GalleryPrint'
import { canPrefetch } from './network'
import { FrameSteps, ordinal } from './ExhibitTools'
import { BranchShade } from './BranchShade'
import { Herbarium } from './Herbarium'
import { ReadingButterfly } from './ReadingButterfly'
import { Sprout, type Page } from './GrowthReel'
import { Signature } from './Signature'
import { Postmark } from './Postmark'
import { pageAt, paperBend, spreadAt } from './binding'
import { formatted } from './days'
import { sceneStyle } from './scene'
import { useTrack, clamp } from './useTrack'
import type { GalleryProps } from './types'
import './album.css'

export type AlbumProps = GalleryProps & {
  name: string
  cloth?: string
  pages: Page[]
  shared: boolean
  back: ReactNode
  years: string[]
  year: string
  select: (year: string) => void
  read: (n: number) => void
  modes: ReactNode
  projector: ReactNode
}

// Keep the window shadow independent of the curling paper. A single cached
// drawing crosses the cloth and the page, never the many folded copies.
export const BookLight = memo(function BookLight() {
  const light = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = light.current!
    let visible = true
    const update = () => el.toggleAttribute('data-resting', !visible || document.hidden)
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    viewport.observe(el)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      viewport.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return (
    <div className="book-light" ref={light} aria-hidden>
      <BranchShade />
      <BranchShade />
    </div>
  )
})

type Leaves = {
  pages: Page[]
  name: string
  summary: string
  read: AlbumProps['read']
  inspect: (index: number) => void
  restart: () => void
}
// A brief entry stays on the leaf. If it runs past the lower margin, give
// it a quiet link into the full journal at precisely this entry. Folded
// duplicates are texture only and should never measure or own a link.
function WrittenPage({
  entry,
  n,
  read,
  copy,
}: {
  entry: Extract<Page, { text: string }>
  n: number
  read: Leaves['read']
  copy: boolean
}) {
  const note = useRef<HTMLDivElement>(null)
  const [long, expand] = useState(false)
  useLayoutEffect(() => {
    const el = note.current
    if (copy || !el) return
    const observe = () => {
      expand(el.scrollHeight > el.clientHeight + 1)
      el.toggleAttribute('data-end', el.scrollTop + el.clientHeight >= el.scrollHeight - 2)
    }
    const size = new ResizeObserver(observe)
    size.observe(el)
    for (const child of el.children) size.observe(child)
    el.addEventListener('scroll', observe, { passive: true })
    observe()
    return () => {
      size.disconnect()
      el.removeEventListener('scroll', observe)
    }
  }, [copy])
  return (
    <>
      <div ref={note} className="hand-note" tabIndex={long ? 0 : -1} data-long={long || undefined}>
        {entry.date && <time dateTime={entry.date}>{formatted(entry.date)}</time>}
        {entry.heading && <h2>{entry.heading}</h2>}
        <p>{entry.text}</p>
      </div>
      {long && (
        <button
          className="unfold-note"
          onClick={() => read(n)}
          aria-label={'展开全文，在长卷中阅读' + (entry.date ? formatted(entry.date) + '的手记' : '寄语')}
        >
          展开全文 <ArrowUpRight size={14} strokeWidth={1.4} aria-hidden />
        </button>
      )}
    </>
  )
}

const Leaf = memo(function Leaf({
  entry,
  n,
  album,
  left,
  copy = false,
}: {
  entry?: Page
  n: number
  album: Leaves
  left: boolean
  copy?: boolean
}) {
  const photo = entry && 'photo' in entry ? entry.photo : undefined
  const named = photo?.title && !/^\d{4}-\d{2}-\d{2}(?:\s*[·•]\s*\d+)?$/.test(photo.title)
  return (
    <div className={'leaf ' + (left ? 'verso' : 'recto')}>
      {n < 0 ? (
        <div className="bookplate">
          <div className="pressed">
            <Herbarium />
            <i />
            <ReadingButterfly />
          </div>
          <h2>{album.name}</h2>
          <p>{album.summary}</p>
        </div>
      ) : !entry ? (
        <div className="book-end">
          <Postmark />
          <a href="#/future">
            写给未来 <ArrowUpRight strokeWidth={1.2} />
          </a>
          <button onClick={album.restart}>
            <RotateCcw size={15} strokeWidth={1.35} />
            从头翻阅
          </button>
        </div>
      ) : 'photo' in entry ? (
        <div className="scrap">
          <div className="mounted" style={sceneStyle({ '--ratio': entry.photo.width / entry.photo.height })}>
            <button
              className="keepsake"
              aria-label={'查看原幅 ' + entry.photo.title}
              onClick={() => album.inspect(entry.index)}
            >
              {copy ? (
                <Proof photo={entry.photo} src={entry.photo.thumb} alt="" draggable={false} />
              ) : (
                <GalleryPrint photo={entry.photo} sharp sizes="(orientation:portrait) 82vw, 41vw" />
              )}
              <i />
              <i />
              <i />
              <i />
              <Scan size={21} strokeWidth={1.2} />
            </button>
          </div>
          <div className="keepsake-caption">
            <div className="leaf-record">
              <a href={'#/dates/' + entry.date} aria-label={formatted(entry.date)}>
                <time dateTime={entry.date}>
                  <span>{entry.date.slice(0, 4)} . </span>
                  {formatted(entry.date.slice(5))}
                </time>
                <ArrowUpRight size={14} strokeWidth={1.35} />
              </a>
              <Signature by={entry.by} />
            </div>
            {named && <h2>{entry.photo.title}</h2>}
            {entry.photo.caption && <p>{entry.photo.caption}</p>}
          </div>
        </div>
      ) : (
        <WrittenPage entry={entry} read={album.read} n={n} copy={copy} />
      )}
      {entry && <small className="folio-number">{ordinal(n + 1)}</small>}
    </div>
  )
})

function TurningLeaf({
  progress,
  front,
  back,
  width,
  album,
  double,
}: {
  progress: number
  front: number
  back: number
  width: number
  album: Leaves
  double: boolean
}) {
  const strips = paperBend(width, double ? progress : 0.65 * progress)
  // Project the shadow from the free edge, including the partial turn on a phone.
  const tip = strips.at(-1)!
  const shadow = Math.max(0, (double ? width : 0) + tip.x + tip.width * Math.cos(tip.angle))
  const lift = Math.sin(progress * Math.PI)
  return (
    <>
      <i
        className="fold-shadow"
        aria-hidden
        style={{
          opacity: lift * 0.62,
          transform: 'translateX(' + (shadow - width / 2) + 'px) scaleX(' + (0.19 + lift * 0.49) + ')',
        }}
      />
      <div className="page-turn" aria-hidden inert>
        {strips.map(({ x, z, angle, offset, width: segment, shade, reverse }, i) => {
          if (reverse && !double) return null
          const n = reverse ? back : front
          // Share the light at every hinge so the curved leaf doesn't look pleated.
          const edge = (j: number) => (shade + (strips[j]?.shade ?? shade)) / 2
          return (
            <div
              className="bend"
              key={i}
              style={{
                width: segment + 0.9,
                transform: 'translate3d(' + x + 'px,0,' + z + 'px) rotateY(' + -angle + 'rad)',
              }}
            >
              <div
                className="bend-texture"
                style={{ width, left: -offset, transform: reverse ? 'scaleX(-1)' : '' }}
              >
                <Leaf album={album} n={n} entry={album.pages[n]} left={reverse} copy />
              </div>
              <i style={sceneStyle({ '--fold-start': edge(i - 1), '--fold-end': edge(i + 1) })} />
            </div>
          )
        })}
      </div>
    </>
  )
}

// The printed slip follows the reader's finger, without turning or
// requesting any intervening photographs until the slider is released.
const BookScale = memo(function BookScale({
  pages,
  step,
  jump,
  count,
  index,
  double,
}: {
  pages: Page[]
  step: (by: number) => void
  jump: (page: number) => void
  count: number
  index: number
  double: boolean
}) {
  const [seek, preview] = useState<number | null>(null)
  const entry = seek === null ? null : pages[pageAt(seek, double)]
  return (
    <div
      className="book-scale"
      style={double ? sceneStyle({ '--folios': String(ordinal(pages.length)).length }) : undefined}
      data-pairs={double || undefined}
      onPointerDownCapture={(e) => {
        if (e.target instanceof HTMLInputElement) preview(index)
      }}
      onChange={(e) => {
        if (seek !== null && e.target instanceof HTMLInputElement) preview(+e.target.value - 1)
      }}
      onPointerUpCapture={() => preview(null)}
      onPointerCancelCapture={() => preview(null)}
      onLostPointerCapture={() => preview(null)}
      onBlurCapture={() => preview(null)}
    >
      <FrameSteps
        step={step}
        jump={jump}
        count={count}
        index={index}
        loop={false}
        unit=""
        noun="页"
        readout={(i) => {
          const first = pageAt(i, double) + 1
          const last = double && i > 0 ? Math.min(first + 1, pages.length) : first
          return {
            display: first === last ? ordinal(first) : ordinal(first) + '–' + ordinal(last),
            total: ordinal(pages.length),
            description:
              '第' + (first === last ? String(first) : first + '至' + last) + '页，共' + pages.length + '页',
          }
        }}
      />
      {entry && (
        <span className="date-slip" aria-hidden>
          {entry.date ? formatted(entry.date) : '寄语'}
        </span>
      )}
    </div>
  )
})

function Spread({
  album,
  width,
  height,
  double,
}: {
  album: Leaves
  width: number
  height: number
  double: boolean
}) {
  const size = album.pages.length
  const count = spreadAt(size - 1, double) + 1
  const paper = double ? width * 0.5 : width
  const start = clamp(history.state?.bookPosition || 0, 0, size - 1)
  const { position, step, jump, index, gestures, dragging } = useTrack({
    count,
    initial: spreadAt(start, double),
    duration: 950,
    distance: () => paper * 0.77,
    loop: false,
    wheel: false,
    remember: (i) => {
      const bookPosition = pageAt(i, double)
      cue('paper', Math.sign(bookPosition - start))
      history.replaceState({ ...history.state, bookPosition }, '')
    },
  })
  const lower = clamp(Math.floor(position), 0, count - 1)
  const upper = clamp(Math.ceil(position), 0, count - 1)
  const left = lower * 2 - 1
  const right = double ? upper * 2 : upper
  const from = double ? lower * 2 : lower
  const turned = upper !== lower
  const fraction = position - lower
  const lift = Math.sin(fraction * Math.PI)
  const folio = useMemo(() => ({ ...album, restart: () => jump(0) }), [album, jump])
  const first = pageAt(index, double)
  // A moving page uses only a contact print. Hold the neighbouring thumbs
  // in the cache so the backs of the leaves will not turn blank on a slow turn.
  useEffect(() => {
    if (!canPrefetch()) return
    const timer = window.setTimeout(() => {
      for (const i of [first - 1, double ? index * 2 + 1 : index + 1]) {
        const page = album.pages[i]
        if (page && 'photo' in page) {
          const thumb = new Image()
          thumb.fetchPriority = 'low'
          if (hasMeteredProof(page.photo)) thumb.crossOrigin = 'anonymous'
          thumb.src = page.photo.thumb
        }
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [index, first, double, album.pages])
  if (!size) return null
  return (
    <>
      <div className={'album-holder' + (double ? ' open-pair' : ' one-page')}>
        <div
          className={'binding' + (dragging ? ' leafing' : '')}
          role="region"
          aria-label="相册，可左右翻页"
          style={{
            width,
            height,
            ...sceneStyle({
              '--leaf-width': paper + 'px',
              '--cover-gap': Math.min(height * 0.02, 13) + 'px',
            }),
          }}
          {...gestures}
        >
          <div className="book-cloth" aria-hidden>
            <i style={{ transform: 'rotate(' + (3 - lift * 9) + 'deg) translateY(' + -lift * 6 + '%)' }} />
          </div>
          {!double && (
            <div className="book-sprig" aria-hidden style={{ rotate: 16 - lift * 8 + 'deg' }}>
              <Herbarium />
              <ReadingButterfly />
            </div>
          )}
          <div className="page-block" />
          <div className="sheets">
            {double && (
              <div className="flat-leaf odd" key={'left-' + left}>
                <Leaf entry={album.pages[left]} n={left} album={folio} left />
              </div>
            )}
            <div className="flat-leaf even" key={'right-' + right}>
              <Leaf entry={album.pages[right]} n={right} album={folio} left={false} />
            </div>
            {turned && (
              <TurningLeaf
                progress={fraction}
                front={from}
                back={right - 1}
                width={paper}
                album={folio}
                double={double}
              />
            )}
          </div>
          {count > 1 && (
            <div className="paper-tips" data-turning={turned || undefined}>
              <button disabled={!index} onClick={() => step(-1)} aria-label="翻至上一页">
                <i aria-hidden />
              </button>
              <button disabled={index === count - 1} onClick={() => step(1)} aria-label="翻至下一页">
                <i aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="book-controls">
        {double && <span className="book-colophon">Childhood in Light</span>}
        {count > 1 ? (
          <BookScale
            pages={album.pages}
            step={step}
            jump={jump}
            count={count}
            index={index}
            double={double}
          />
        ) : (
          <span className="last-page">{album.summary}</span>
        )}
        {double && (
          <span className="book-date" aria-live="polite">
            {album.pages[first]?.date ? formatted(album.pages[first].date) : '寄语'}
          </span>
        )}
      </div>
    </>
  )
}

export default function Album({
  name,
  cloth,
  pages,
  photos,
  open,
  shared,
  back,
  years,
  year,
  select,
  modes,
  read,
  projector,
}: AlbumProps) {
  const desk = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0, double: false })
  useLayoutEffect(() => {
    const el = desk.current!
    function measure() {
      const w = el.clientWidth
      const h = el.clientHeight
      const double = w / h > 1.14 && w >= 455
      const ratio = double ? 1.77 : 0.779
      const height = Math.min(w / ratio, h)
      setSize({ height, width: height * ratio, double })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  const summary = shared ? photos.length + ' 个拍摄日' : pages.length + ' 页'
  const album = {
    pages,
    name,
    summary: shared && size.double && size.width >= 680 ? '选自时光相册　·　' + summary : summary,
    read,
    inspect: (index: number) => open(photos, index),
    restart: () => {},
  }
  return (
    <section className="album-room" style={cloth ? sceneStyle({ '--linen': cloth }) : undefined}>
      <div className="album-table" aria-hidden>
        <div className="album-pencil" />
      </div>
      <BookLight />
      <div className="album-head">
        <div className="book-back">
          {back}
          <h1>{shared ? '成长小册' : name}</h1>
          {shared && <Sprout />}
        </div>
        {years.length > 1 && (
          <label className="book-year">
            {year ? year + ' 年' : '全部年份'} <ChevronDown size={16} strokeWidth={1.3} />
            <select aria-label="成长年份" value={year} onChange={(e) => select(e.target.value)}>
              <option value="">全部年份</option>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
        {modes}
        {projector}
      </div>
      {!size.double && shared && (
        <div className="mini-colophon">
          <span>{name}</span>
          选自时光相册　·　{summary}
        </div>
      )}
      <div className="book-workspace" ref={desk}>
        {size.width > 0 && <Spread key={name + year + size.double} album={album} {...size} />}
      </div>
    </section>
  )
}
