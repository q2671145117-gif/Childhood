import { Proof } from './Proof'
import { cue } from './cue'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Moon,
  Sun,
  Play,
  Pause,
  Scan,
  Trash2,
  GalleryHorizontalEnd,
  GripVertical,
  Check,
  MinusCircle,
} from 'lucide-react'
import type { GalleryProps } from './types'
import { Exposure, Beam } from './Exposure'
import { tray, useSelection, useCurrentSlide } from './selection'
import { Star } from './Star'
import { Lantern } from './Lantern'
import { Mounts } from './Mounts'
import { clamp, mod, interrupted } from './useTrack'
import { ordinal } from './ExhibitTools'
import { sceneStyle } from './scene'
import './screening.css'

const intervals = [3, 6.5, 10, 15]

type StageProps = GalleryProps & {
  index: number
  choose: (n: number) => void
  playing: boolean
  play: (on: boolean) => void
  advance: () => void
  seconds: number
  setSeconds: (seconds: number) => void
  dark: boolean
  setDark: (dark: boolean) => void
}
function Projection({
  photos,
  index,
  open,
  choose,
  playing,
  play,
  advance,
  seconds,
  setSeconds,
  dark,
  setDark,
}: StageProps) {
  const wanted = photos[index]
  const many = photos.length > 1
  const lampLabel = many ? (playing ? '暂停放映' : '开始放映') : '查看原幅'
  const [{ exposed, before }, show] = useState({ exposed: '', before: '' })
  const target = useRef(wanted.id)
  const [issue, fail] = useState('')
  const [attempts, retry] = useState(new Map<string, number>())
  const hand = useRef<{ x: number; y: number; id: number } | null>(null)
  const moved = useRef(false)
  const displayed = photos.findIndex((p) => p.id === exposed)
  const current = photos[displayed] ?? wanted
  const waiting = wanted !== current || displayed < 0
  const leaving = !waiting && before ? photos.find((p) => p.id === before) : undefined
  const shots = wanted !== current ? [current, wanted] : leaving ? [leaving, current] : [wanted]
  useLayoutEffect(() => {
    // Reversing a dissolve reuses the still-mounted, decoded print. Its
    // load event already fired, so there's no second event to wait for.
    const reversing = target.current === exposed && wanted.id === before
    target.current = wanted.id
    if (reversing) onReady(wanted.id)
    else fail('')
  }, [wanted.id])
  function onReady(id: string) {
    if (target.current !== id) return
    show((old) => (old.exposed === id ? old : { exposed: id, before: old.exposed }))
    fail('')
  }
  function onError(id: string) {
    if (target.current !== id) return
    play(false)
    fail(id)
  }
  useEffect(() => {
    if (before) cue('slide')
  }, [exposed])
  useEffect(() => {
    if (!before) return
    const timer = window.setTimeout(() => show((shot) => ({ ...shot, before: '' })), 680)
    return () => clearTimeout(timer)
  }, [before])
  useEffect(() => {
    if (!waiting || issue) return
    const timer = window.setTimeout(() => onError(wanted.id), 15000)
    return () => clearTimeout(timer)
  }, [waiting, wanted.id, issue])
  useEffect(() => {
    if (!playing) return
    const stop = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', stop)
    const timer = waiting
      ? 0
      : window.setTimeout(() => {
          if (interrupted()) play(false)
          else advance()
        }, seconds * 1000)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [waiting, wanted.id, playing, photos.length, seconds])
  const begin = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button || !e.isPrimary) return
    moved.current = false
    hand.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    const start = hand.current
    if (!start || start.id !== e.pointerId) return
    hand.current = null
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    moved.current = Math.hypot(dx, dy) > 8
    if (many && Math.abs(dx) > Math.max(24, Math.abs(dy) * 1.5))
      choose(mod(index - Math.sign(dx), photos.length))
  }
  return (
    <div className="screen-stage">
      <div className="screen-colour" aria-hidden>
        <Proof photo={current} src={current.thumb} alt="" key={current.id} />
      </div>
      {displayed >= 0 && !dark && <Beam id={current.id} />}
      <div className="screen-window" style={sceneStyle({ '--slide-format': current.width / current.height })}>
        <button
          className="screen-print"
          aria-label={'查看原幅，' + current.title}
          aria-busy={waiting}
          onPointerDown={begin}
          onPointerUp={end}
          onPointerCancel={() => (hand.current = null)}
          onClick={(e) => {
            if ((moved.current && e.detail) || displayed < 0) return
            play(false)
            open(photos, displayed)
          }}
        >
          {shots.map((p) => (
            <Exposure
              key={p.id + '/' + (attempts.get(p.id) ?? 0)}
              photo={p}
              lit={p.id === exposed}
              leaving={p === leaving}
              expose={onReady}
              fail={onError}
            />
          ))}
        </button>
        {waiting &&
          (issue === wanted.id ? (
            <button
              className="lamp-fault"
              onClick={() => {
                fail('')
                retry((v) => new Map(v).set(wanted.id, (v.get(wanted.id) ?? 0) + 1))
              }}
            >
              这一张暂未载入，重试
            </button>
          ) : (
            <span role="status" className="screen-preparing">
              正在换片
            </span>
          ))}
        <div className="slide-note" key={current.id} aria-live={playing ? 'off' : 'polite'}>
          <span>
            {ordinal((displayed < 0 ? index : displayed) + 1)}
            <i>/</i>
            {ordinal(photos.length)}
          </span>
          <strong>{current.title}</strong>
          {!current.title.includes(current.date) && (
            <time dateTime={current.date}>{current.date.replaceAll('-', ' . ')}</time>
          )}
        </div>
      </div>
      <div className="lamp-controls">
        {dark && many && (
          <button aria-label="上一张选片" onClick={() => choose(mod(index - 1, photos.length))}>
            <ChevronLeft />
          </button>
        )}
        <button
          className="lamp-switch"
          aria-label={lampLabel}
          aria-pressed={many ? playing : undefined}
          disabled={many && issue === wanted.id}
          onClick={() => (many ? play(!playing) : open(photos, index))}
        >
          <span className="lamp-caption">
            <span>
              {many ? playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" /> : <Scan />}
              {playing && !waiting && (
                <svg
                  viewBox="0 0 48 48"
                  key={exposed + ':' + seconds}
                  className="lamp-time"
                  style={{ animationDuration: seconds + 's' }}
                  aria-hidden
                >
                  <circle cx="24" cy="24" r="22.5" pathLength="1" />
                </svg>
              )}
            </span>
            {!dark && lampLabel}
          </span>
          {!dark && <Lantern turn={displayed < 0 ? index : displayed} />}
        </button>
        {dark && many && (
          <button aria-label="下一张选片" onClick={() => choose(mod(index + 1, photos.length))}>
            <ChevronRight />
          </button>
        )}
        <div className="lamp-options">
          {many && (
            <label title="每张放映时间">
              <Clock3 />
              {seconds} 秒
              <ChevronDown />
              <select
                aria-label="每张放映时间"
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
              >
                {intervals.map((n) => (
                  <option key={n} value={n}>
                    {n} 秒 / 张
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            aria-keyshortcuts="L"
            title={dark ? '开灯，回到片盘（L / Esc）' : '熄灯，收起片盘（L）'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
            {dark ? '开灯' : '熄灯'}
          </button>
        </div>
      </div>
    </div>
  )
}

function EmptyScreen() {
  return (
    <div className="screen-empty">
      <Beam />
      <div className="screen-leader">
        <span className="leader-star" aria-hidden>
          <svg viewBox="0 0 104 104" fill="none" stroke="currentColor">
            <circle cx="52" cy="52" r="40" strokeWidth="1.1" strokeDasharray="1 4" />
            <path d="M52 1v17m0 68v17M1 52h17m68 0h17" />
            <path d="M20 31A38 38 0 0 1 76 23M87 66A38 38 0 0 1 30 83" strokeWidth="1.5" />
          </svg>
          <Star lit />
        </span>
        <p>看原幅时，点亮星星</p>
        <p>把喜欢的照片，放在一起看。</p>
        <a href="#/find">
          去选照片 <ArrowUpRight />
        </a>
      </div>
      <Lantern turn={0} />
    </div>
  )
}

export default function Screening({ photos: catalog, open }: GalleryProps) {
  const room = useRef<HTMLElement>(null)
  const ids = useSelection()
  const photos = useMemo(() => {
    const visible = new Map(catalog.map((p) => [p.id, p]))
    return ids.flatMap((id) => visible.get(id) ?? [])
  }, [catalog, ids])
  const id = useCurrentSlide()
  const [sorting, sort] = useState(false)
  const [playing, play] = useState(false)
  const [seconds, setSeconds] = useState(6.5)
  const [dark, setDark] = useState(false)
  const [confirm, ask] = useState(false)
  const count = photos.length,
    many = count > 1
  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === id),
  )
  const active = photos[index]
  const editing = sorting && !!count
  function choose(value: number) {
    play(false)
    ask(false)
    tray.select(value)
  }
  function move(delta: number) {
    const next = clamp(index + delta, 0, count - 1)
    tray.move(active.id, next)
    choose(next)
  }
  useLayoutEffect(() => {
    const el = room.current!
    let inView = true
    const rest = () => el.toggleAttribute('data-still', document.hidden || !inView)
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      rest()
    })
    observer.observe(el)
    rest()
    document.addEventListener('visibilitychange', rest)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', rest)
    }
  }, [])
  useEffect(() => {
    if (!count) {
      sort(false)
      ask(false)
      setDark(false)
    }
    if (!many) play(false)
  }, [count])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        !count ||
        interrupted() ||
        (e.target as Element)?.closest?.('.top, input, select, textarea, [contenteditable]')
      )
        return
      if (e.key.toLowerCase() === 'l' && !editing) {
        if (!e.repeat) setDark(!dark)
      } else if (e.key === 'Escape') {
        if (dark) setDark(false)
        else if (confirm) ask(false)
        else {
          sort(false)
          play(false)
        }
      } else if (e.key === ' ' && many && !editing && !(e.target as Element).closest?.('button,a')) {
        if (!e.repeat) play(!playing)
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const d = e.key === 'ArrowRight' ? 1 : -1
        if (editing && e.shiftKey) move(d)
        else choose(mod(index + d, count))
      } else if (e.key === 'Home' || e.key === 'End') choose(e.key === 'Home' ? 0 : count - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section ref={room} className="screening" data-sorting={editing} data-playing={playing} data-dark={dark}>
      <header className="screen-head" inert={dark} aria-hidden={dark}>
        <h1>
          我的放映室<em>Little cinema</em>
        </h1>
        {!!count && (
          <>
            <span aria-live="polite">已选 {count} 张　·　刷新后清空</span>
            <button
              aria-pressed={editing}
              onClick={() => {
                ask(false)
                play(false)
                sort(!editing)
              }}
            >
              {editing ? <Check /> : <GalleryHorizontalEnd />}
              {editing ? '完成' : '整理'}
            </button>
            <a href="#/find">
              继续选片
              <ArrowUpRight />
            </a>
          </>
        )}
      </header>
      {!active ? (
        <EmptyScreen />
      ) : (
        <>
          {!editing && (
            <Projection
              {...{ photos, index, open, choose, playing, play, seconds, setSeconds, dark, setDark }}
              advance={() => tray.select((index + 1) % count)}
            />
          )}
          <div className="lamp-table" inert={dark} aria-hidden={dark}>
            {!editing && many && (
              <button aria-label="上一张选片" onClick={() => choose(mod(index - 1, count))}>
                <ChevronLeft />
              </button>
            )}
            <Mounts {...{ photos, choose, index, sorting: editing }} />
            {!editing && many && (
              <button aria-label="下一张选片" onClick={() => choose(mod(index + 1, count))}>
                <ChevronRight />
              </button>
            )}
          </div>
          {editing && (
            <div className="order-tools">
              {confirm ? (
                <>
                  <span>清空本次选片？</span>
                  <button onClick={() => ask(false)}>取消</button>
                  <button
                    onClick={() => {
                      ask(false)
                      tray.clear()
                    }}
                  >
                    确认清空
                  </button>
                </>
              ) : (
                <>
                  <span aria-live="polite">
                    第 {index + 1} 张
                    {many && (
                      <small>
                        按住 <GripVertical aria-hidden /> 拖动调序
                      </small>
                    )}
                  </span>
                  <button aria-keyshortcuts="Shift+ArrowLeft" disabled={index === 0} onClick={() => move(-1)}>
                    <ArrowLeft />
                    前移
                  </button>
                  <button
                    aria-keyshortcuts="Shift+ArrowRight"
                    disabled={index === count - 1}
                    onClick={() => move(1)}
                  >
                    后移
                    <ArrowRight />
                  </button>
                  <button onClick={() => tray.toggle(active.id)}>
                    <MinusCircle />
                    移出
                  </button>
                  <button onClick={() => ask(true)}>
                    <Trash2 />
                    清空
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
