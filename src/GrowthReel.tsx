import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Maximize, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { GalleryProps, Person, Photo } from './types'
import './growth.css'

export type Page = { date: string } & ({ photo: Photo; index: number } | { text: string; heading?: string })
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
  pending,
  show,
  inspect,
}: {
  page: Page
  visible: boolean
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
      inert={!visible}
    >
      {photo && <img className="reel-light" aria-hidden alt="" src={photo.thumb} draggable={false} />}
      {'photo' in page && (
        <button
          style={{ '--ratio': ratio || 1 } as CSSProperties}
          className={visible ? 'reel-photo' : undefined}
          aria-label={'查看原幅，' + page.photo.title}
          onClick={() => inspect(page.index)}
        >
          <Exposure photo={page.photo} loaded={(value) => setRatio(value || 1)} />
          <Maximize size={19} aria-hidden />
        </button>
      )}
      <div className="reel-copy" key={visible ? 'active' : 'idle'}>
        {page.date ? (
          <time dateTime={page.date}>{page.date.replaceAll('-', ' . ')}</time>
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

function Player({ pages, photos, open, name }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [target, setTarget] = useState<number>(() => history.state?.growthReel?.index ?? 0)
  const [{ current, outgoing }, setFrame] = useState({ current: -1, outgoing: -1 })
  const last = pages.length - 1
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
  const label = page.date || '成长寄语'
  return createPortal(
    <dialog
      ref={dialog}
      className="growth-reel"
      aria-label={name + '的成长放映'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || !last) return
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle()
        else if (e.key === 'Home') seek(0)
        else if (e.key === 'End') seek(last)
        else if (e.key === 'ArrowLeft') seek(index - 1)
        else if (e.key === 'ArrowRight') seek(index + 1)
        else return
        e.preventDefault()
      }}
    >
      <div className="reel-top">
        <Sprout />
        <strong>{name}</strong>
        <span>成长放映</span>
        <button className="reel-close" aria-label="退出放映" onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="reel-stage"
        aria-busy={current !== index}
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
          if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.5)) seek(index - Math.sign(dx))
        }}
      >
        {/* Keep the outgoing frame and a small read-ahead window even for a very large journal. */}
        {current < 0 && (
          <span className="reel-wait" role="status">
            正在加载照片…
          </span>
        )}
        {Array.from(new Set([outgoing, current, index, index + 1]))
          .sort((a, b) => a - b)
          .map((i) => {
            const item = pages[i]
            if (!item) return null
            return (
              <Frame
                key={'photo' in item ? 'photo-' + item.photo.id : 'entry-' + i}
                page={item}
                visible={i === current}
                pending={i === index && current !== index}
                show={() => {
                  if (document.activeElement?.closest('.reel-stage'))
                    dialog.current?.focus({ preventScroll: true })
                  setFrame({ current: i, outgoing: current })
                }}
                inspect={inspect}
              />
            )
          })}
      </div>
      {last > 0 && (
        <div className="reel-controls">
          <div className="reel-playback">
            <button aria-label="上一页" onClick={() => seek(index - 1)} disabled={!index}>
              <ArrowLeft />
            </button>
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
            <button aria-label="下一页" onClick={() => seek(index + 1)} disabled={finished}>
              <ArrowRight />
            </button>
          </div>
          <div className="reel-timeline">
            <div style={{ width: (index / last) * 100 + '%' }} />
            <TimelineMarks pages={pages} />
            <input
              type="range"
              min={0}
              max={last}
              value={index}
              aria-label="放映进度"
              aria-valuetext={label + '，第' + (index + 1) + '页'}
              onChange={(e) => seek(e.currentTarget.valueAsNumber)}
            />
          </div>
          <span aria-live={playingNow ? 'off' : 'polite'}>
            {String(index + 1).padStart(2, '0')} <b>/</b> {String(last + 1).padStart(2, '0')}
          </span>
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
