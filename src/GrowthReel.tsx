import { Proof } from './Proof'
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, LayoutGrid, Maximize, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { GalleryProps, Person, Photo } from './types'
import { canPrefetch } from './network'
import { Signature } from './Signature'
import type { Attribution } from './leafCredit'
import './growth.css'

export type Page = { date: string } & (
  { photo: Photo; index: number; by?: Attribution } | { text: string; heading?: string }
)
type Props = GalleryProps & Pick<Person, 'name' | 'wish' | 'letter'> & { pages: Page[] }

export function Sprout() {
  return (
    <svg
      className="ar-sprout"
      aria-hidden="true"
      viewBox="0 0 46 43"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 38 Q21 35 33 37 M22 36 Q22 21 18 14 M21 26 Q8 28 4 16 Q17 14 21 26 M21 21 Q22 7 37 6 Q35 19 21 21" />
      <path stroke="var(--sun)" d="M36 26 l3 4 M39 22 l5 1 M40 18 l3 -2" />
    </svg>
  )
}

function Exposure({ photo, loaded }: { photo: Photo; loaded: (ratio?: number) => void }) {
  const [fallback, setFallback] = useState(false)
  const [error, setError] = useState(false)
  const srcSet = photo.metadata?.srcSet
  if (error) return <span role="status">暂时无法加载照片，点按查看原幅</span>
  return (
    <img
      key={fallback ? 'thumb' : 'full'}
      src={fallback || photo.src.startsWith('blob:') ? photo.thumb : photo.src}
      srcSet={!fallback && typeof srcSet === 'string' ? srcSet : undefined}
      sizes="(max-width:740px) 94vw, 63vw"
      alt={photo.title}
      draggable={false}
      onLoad={({ currentTarget: img }) => loaded(img.naturalWidth / img.naturalHeight)}
      onError={() => {
        if (!fallback) return setFallback(true)
        setError(true)
        loaded()
      }}
    />
  )
}

function Frame({
  page,
  visible,
  active,
  pending,
  show,
  inspect,
}: {
  page: Page
  visible: boolean
  active: boolean
  pending: boolean
  show: () => void
  inspect: (index: number) => void
}) {
  const [ratio, setRatio] = useState('photo' in page ? 0 : 1)
  // Only start the dissolve after the incoming photograph has loaded.
  useLayoutEffect(() => {
    if (pending && ratio) show()
  }, [pending, ratio, show])
  const photo = 'photo' in page && page.photo
  const title = 'photo' in page ? page.photo.title : page.heading
  const text = 'photo' in page ? page.photo.caption : page.text
  return (
    <div
      className={'reel-frame' + (visible ? ' is-current' : '') + (!photo ? ' reel-note' : '')}
      inert={!active}
    >
      {photo && (
        <Proof photo={photo} className="reel-light" aria-hidden alt="" src={photo.thumb} draggable={false} />
      )}
      {'photo' in page && (
        <button
          style={{ '--ratio': ratio || 1 } as CSSProperties}
          className={active ? 'reel-photo' : undefined}
          aria-label={'查看原幅，' + page.photo.title}
          onClick={() => inspect(page.index)}
        >
          <Exposure photo={page.photo} loaded={(value) => setRatio(value || 1)} />
          <Maximize size={19} aria-hidden />
        </button>
      )}
      <div className="reel-copy" key={visible ? 'active' : 'idle'}>
        {page.date ? (
          <div className="leaf-record">
            <time dateTime={page.date}>{page.date.replaceAll('-', ' . ')}</time>
            {'photo' in page && <Signature by={page.by} />}
          </div>
        ) : (
          <span>成长寄语</span>
        )}
        {title && !/^\d{4}-\d{2}-\d{2}(?:\s*[·•]\s*\d+)?$/.test(title) && <h2>{title}</h2>}
        {text && <p>{text}</p>}
      </div>
    </div>
  )
}

// The scale stays fixed while scrubbing through thousands of entries.
const TimelineMarks = memo(function TimelineMarks({ pages }: Pick<Props, 'pages'>) {
  const last = pages.length - 1
  return pages.map((p, i) => {
    if (!i || i === last || p.date.slice(0, 7) === pages[i - 1].date.slice(0, 7)) return null
    const year = p.date.slice(0, 4) !== pages[i - 1].date.slice(0, 4)
    if (!year && last > 60) return null
    return <i key={i} className={year ? 'reel-year' : ''} style={{ left: (i / last) * 100 + '%' }} />
  })
})

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// A fixed number of proofs keeps the same spread when the device rotates.
// Browsing the catalogue never seeks the player or requests full-size images.
const proofs = 12

// Keep the stage and its image requests still while the reader moves the scale.
function Timeline({
  pages,
  grouped,
  position,
  end,
  playing,
  pause,
  advance,
}: Pick<Props, 'pages'> & {
  grouped: boolean
  position: number
  end: number
  playing: boolean
  pause: () => void
  advance: (position: number) => void
}) {
  const pointer = useRef<number | null>(null)
  const [held, hold] = useState<number | null>(null)
  const step = Math.min(held ?? position, end)
  const label = pages[grouped ? step * proofs : step].date || '成长寄语'
  const total = String(end + 1).padStart(2, '0')
  const progress = (step / end) * 100 + '%'
  function finish() {
    pointer.current = null
    hold(null)
  }
  // The native range can still send input after Escape or a focus change.
  // Discard the preview but remember the pointer until it actually lifts.
  function discard() {
    hold(null)
  }
  useEffect(() => {
    window.addEventListener('blur', discard)
    return () => window.removeEventListener('blur', discard)
  }, [])
  return (
    <>
      <div className="reel-timeline" data-held={held !== null || undefined}>
        <div style={{ width: progress }} />
        {!grouped && <TimelineMarks pages={pages} />}
        <input
          type="range"
          min={0}
          max={end}
          value={step}
          aria-label={grouped ? '选择目录分组' : '放映进度'}
          aria-valuetext={grouped ? '第' + (step + 1) + '组' : label + '，第' + (step + 1) + '页'}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            pointer.current = e.pointerId
            e.currentTarget.focus({ preventScroll: true })
            pause()
            hold(position)
          }}
          onChange={(e) => {
            const value = e.currentTarget.valueAsNumber
            if (pointer.current === null) advance(value)
            else if (held !== null) hold(value)
          }}
          onPointerUp={(e) => {
            if (pointer.current !== e.pointerId) return
            if (held !== null) advance(e.currentTarget.valueAsNumber)
            finish()
          }}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
          onBlur={discard}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || held === null) return
            e.preventDefault()
            e.stopPropagation()
            discard()
          }}
        />
        {held !== null && (
          <output aria-hidden style={{ left: 'clamp(52px, ' + progress + ', 100% - 52px)' }}>
            {label.replaceAll('-', ' . ')}
          </output>
        )}
      </div>
      <span aria-live={playing || held !== null ? 'off' : 'polite'}>
        {String(step + 1).padStart(total.length, '0')} <b>/</b> {total}
      </span>
    </>
  )
}

function ContactSheet({
  pages,
  sheet,
  index,
  choose,
}: Pick<Props, 'pages'> & { sheet: number; index: number; choose: (i: number) => void }) {
  const start = sheet * proofs
  return (
    <div className="reel-sheet" role="group" aria-label="放映目录">
      {pages.slice(start, start + proofs).map((page, offset) => {
        const number = start + offset
        const date = page.date ? page.date.replaceAll('-', ' . ') : '成长寄语'
        const title = 'photo' in page ? page.photo.title : page.heading || page.text
        return (
          <button
            key={number}
            aria-label={'第' + (number + 1) + '页，' + date + '，' + title.slice(0, 40)}
            aria-current={number === index ? 'page' : undefined}
            style={{ '--order': offset } as CSSProperties}
            onClick={() => choose(number)}
          >
            {'photo' in page ? (
              <Proof photo={page.photo} src={page.photo.thumb} alt="" draggable={false} />
            ) : (
              <span className="reel-hand">{title.slice(0, 240)}</span>
            )}
            <span className="reel-caption">
              <b>{String(number + 1).padStart(2, '0')}</b>
              {date}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Player({ pages, photos, open, name }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const directory = useRef<HTMLButtonElement>(null)
  const [browsing, setBrowsing] = useState<number | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [target, setTarget] = useState<number>(() => history.state?.growthReel?.index ?? 0)
  const [{ current, outgoing }, setFrame] = useState({ current: -1, outgoing: -1 })
  const last = pages.length - 1
  const lastSheet = Math.floor(last / proofs)
  const sheet = browsing === null ? null : Math.min(lastSheet, browsing)
  const [playing, setPlaying] = useState(
    () => history.state?.growthReel === true && last > 0 && !reduced() && !document.hidden,
  )
  const index = Math.min(target, last)
  const page = pages[index]
  const finished = index === last
  const text = 'photo' in page ? page.photo.caption : page.text
  const duration = Math.max(6200, 2200 + text.length * 270)

  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    modal.focus({ preventScroll: true })
    const pause = () => setPlaying(false)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    document.addEventListener('visibilitychange', pause)
    motion.addEventListener('change', pause)
    return () => {
      document.removeEventListener('visibilitychange', pause)
      motion.removeEventListener('change', pause)
      modal.close()
    }
  }, [])

  // Back/Forward restores the last settled page, paused, without storing any personal data.
  useEffect(() => {
    if (current < 0) return
    const timer = window.setTimeout(() => {
      if (history.state?.growthReel && !history.state?.light)
        history.replaceState({ ...history.state, growthReel: { index: current } }, '')
    }, 250)
    return () => clearTimeout(timer)
  }, [current])

  useEffect(() => {
    if (!playing || current !== index || finished) return
    const timer = window.setTimeout(() => setTarget(index + 1), duration)
    return () => clearTimeout(timer)
  }, [current, duration, finished, index, playing])

  function seek(i: number) {
    setPlaying(false)
    setTarget(Math.max(0, Math.min(i, last)))
  }
  function browse(next: number | null) {
    setPlaying(false)
    setBrowsing(next === null ? null : Math.max(0, Math.min(next, lastSheet)))
    if (next === null) directory.current?.focus({ preventScroll: true })
  }
  function toggle() {
    if (finished) setTarget(0)
    setPlaying(!playing || finished)
  }
  function close() {
    if (history.state?.growthReel && !history.state?.light) history.back()
  }
  function inspect(i: number) {
    setPlaying(false)
    open(photos, i)
  }
  const playingNow = playing && !finished
  const advance = sheet === null ? seek : browse
  const position = sheet ?? index
  const end = sheet === null ? last : lastSheet
  return createPortal(
    <dialog
      ref={dialog}
      className="growth-reel"
      aria-label={name + '的成长放映'}
      onCancel={(e) => {
        e.preventDefault()
        if (sheet !== null) browse(null)
        else close()
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || !last) return
        if (sheet === null && e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle()
        else if (e.key === 'Home') advance(0)
        else if (e.key === 'End') advance(end)
        else if (e.key === 'ArrowLeft') advance(position - 1)
        else if (e.key === 'ArrowRight') advance(position + 1)
        else return
        if (sheet !== null && (e.target as HTMLElement).closest('.reel-sheet')) directory.current?.focus()
        e.preventDefault()
      }}
    >
      <div className="reel-top">
        <Sprout />
        <strong>{name}</strong>
        <span>成长放映</span>
        {last > 0 && (
          <button
            className="reel-directory"
            ref={directory}
            aria-expanded={sheet !== null}
            onClick={() => browse(sheet === null ? Math.floor(index / proofs) : null)}
          >
            <LayoutGrid size={17} aria-hidden />
            {sheet === null ? '目录' : '返回'}
          </button>
        )}
        <button className="reel-close" aria-label="退出放映" onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="reel-stage"
        aria-busy={sheet === null && current !== index}
        data-running={playingNow}
        style={
          {
            '--reel-entry': current < outgoing ? '-2.5%' : '2.5%',
            '--reel-drift': Math.min(18000, duration + 1000) + 'ms',
          } as CSSProperties
        }
        onScrollCapture={() => setPlaying(false)}
        onTouchStart={(e) => {
          const first = e.touches[0]
          touch.current = e.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null
        }}
        onTouchEnd={(e) => {
          const start = touch.current
          touch.current = null
          if (!start) return
          const dx = e.changedTouches[0].clientX - start.x
          const dy = e.changedTouches[0].clientY - start.y
          if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.5)) advance(position - Math.sign(dx))
        }}
      >
        {sheet !== null && (
          <ContactSheet
            pages={pages}
            sheet={sheet}
            index={index}
            choose={(i) => {
              browse(null)
              seek(i)
            }}
          />
        )}
        <div hidden={sheet !== null}>
          {/* Keep the outgoing frame and a small read-ahead window even for a very large journal. */}
          {current !== index && (
            <span className={current < 0 ? 'reel-wait' : 'reel-changing'} role="status">
              正在加载照片…
            </span>
          )}
          {Array.from(new Set([outgoing, current, index, playingNow && canPrefetch() ? index + 1 : -1]))
            .sort((a, b) => a - b)
            .map((i) => {
              const item = pages[i]
              if (!item) return null
              return (
                <Frame
                  key={'photo' in item ? 'photo-' + item.photo.id : 'entry-' + i}
                  page={item}
                  visible={i === current}
                  // The previous print stays visible during a slow load, but
                  // must not open after the timeline has moved to another page.
                  active={i === current && current === index && sheet === null}
                  pending={i === index && current !== index}
                  show={() => {
                    if (sheet === null && document.activeElement?.closest('.reel-stage'))
                      dialog.current?.focus({ preventScroll: true })
                    setFrame({ current: i, outgoing: current })
                  }}
                  inspect={inspect}
                />
              )
            })}
        </div>
      </div>
      {end > 0 && (
        <div className="reel-controls">
          <div className="reel-playback">
            <button
              aria-label={sheet === null ? '上一页' : '上一组'}
              onClick={() => advance(position - 1)}
              disabled={!position}
            >
              <ArrowLeft />
            </button>
            {sheet === null && (
              <button
                className="reel-toggle"
                aria-label={finished ? '重新放映' : playing ? '暂停放映' : '继续放映'}
                onClick={toggle}
              >
                {playingNow && index === current && (
                  <svg key={index} className="reel-clock" aria-hidden="true" viewBox="0 0 48 48">
                    <circle
                      cx="24"
                      cy="24"
                      r="23"
                      pathLength="1"
                      style={{ animationDuration: duration + 'ms' }}
                    />
                  </svg>
                )}
                {finished ? (
                  <RotateCcw size={19} />
                ) : playing ? (
                  <Pause size={16} fill="currentColor" />
                ) : (
                  <Play size={16} fill="currentColor" />
                )}
              </button>
            )}
            <button
              aria-label={sheet === null ? '下一页' : '下一组'}
              onClick={() => advance(position + 1)}
              disabled={position === end}
            >
              <ArrowRight />
            </button>
          </div>
          <Timeline
            pages={pages}
            grouped={sheet !== null}
            position={position}
            end={end}
            playing={playingNow}
            pause={() => setPlaying(false)}
            advance={advance}
          />
        </div>
      )}
    </dialog>,
    document.body,
  )
}

export function GrowthReel({ pages, wish, letter, ...props }: Props) {
  const [showing, setShowing] = useState(() => !!history.state?.growthReel)
  useEffect(() => {
    const update = () => setShowing(!!history.state?.growthReel)
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  const sequence = wish || letter ? [...pages, { date: '', heading: wish, text: letter || '' }] : pages
  if (!sequence.length) return null
  return (
    <>
      <button
        className="reel-launch"
        aria-haspopup="dialog"
        onClick={() => {
          history.pushState({ ...history.state, growthReel: true }, '')
          setShowing(true)
        }}
      >
        <span>
          <Play size={14} fill="currentColor" />
        </span>
        成长放映
      </button>
      {showing && <Player pages={sequence} {...props} />}
    </>
  )
}
