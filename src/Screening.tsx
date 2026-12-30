import { useLazyDialog } from './useLazyDialog'
import { pickup } from './sheetVisits'
import { CompareButton } from './compare/CompareButton'
import { Proof } from './Proof'
import { canPrefetch } from './network'
import { soundOutlet } from './Sound'
import { useFullView } from './useFullView'
import { cue } from './cue'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Maximize,
  Minimize,
  Sparkles,
  Lamp,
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
import { tray, useSelectedPhotos, useCurrentSlide } from './selection'
import { Star } from './Star'
import { Lantern } from './Lantern'
import { Mounts } from './Mounts'
import { orderHistory } from './reel/order'
import { Ordering } from './reel/Ordering'
import { DialButton } from './reel/DialButton'
import { clamp, mod, interrupted } from './useTrack'
import { ordinal } from './ExhibitTools'
import { Presentation, sceneStyle } from './scene'
import './screening.css'
import { programmes, type Reel } from './bill/lineup'
import { Playbill } from './bill/Playbill'

const intervals = [3, 6.5, 10, 15]

function useMeadow(reset: () => void) {
  return useLazyDialog<object, { print: string; active: boolean }>(
    'meadow',
    () => import('./meadow/Meadow'),
    () => ({}),
    reset,
  )
}
type StageProps = GalleryProps & {
  meadow: ReturnType<typeof useMeadow>
  index: number
  choose: (n: number) => void
  playing: boolean
  play: (on: boolean) => void
  advance: () => void
  seconds: number
  setSeconds: (seconds: number) => void
  full: ReturnType<typeof useFullView>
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
  meadow,
  seconds,
  setSeconds,
  full,
  dark,
  setDark,
}: StageProps) {
  const outside = meadow.shown
  const [lastNight, remember] = useState(outside)
  const landscape = outside ?? lastNight
  useLayoutEffect(() => {
    if (outside) {
      remember(outside)
      return
    }
    if (!lastNight) return
    if (document.activeElement?.closest('.meadow-land') || document.activeElement === document.body)
      meadow.entry.current?.focus({ preventScroll: true })
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      remember(undefined)
      return
    }
    const timer = window.setTimeout(() => remember(undefined), 580)
    return () => clearTimeout(timer)
  }, [outside, lastNight, meadow.entry])
  const wanted = photos[index]
  const many = photos.length > 1
  const lampLabel = many ? (playing ? '暂停放映' : '开始放映') : '查看原幅'
  const [{ exposed, before }, show] = useState({ exposed: '', before: '' })
  const [first, developing] = useState(true)
  const [spool, thread] = useState<string>()
  const [issue, fail] = useState('')
  const [attempts, retry] = useState(new Map<string, number>())
  const hand = useRef<{ x: number; y: number; id: number } | null>(null)
  const moved = useRef(false)
  const displayed = photos.findIndex((p) => p.id === exposed)
  const current = photos[displayed] ?? wanted
  const waiting = wanted !== current || displayed < 0
  const leaving = !waiting && before ? photos.find((p) => p.id === before) : undefined
  const shots = wanted !== current ? [current, wanted] : leaving ? [leaving, current] : [wanted]
  const following = photos[(index + 1) % photos.length]
  if (!waiting && !leaving && many && spool === following.id) shots.push(following)
  useEffect(() => {
    if (!first || !exposed) return
    if (before) {
      developing(false)
      return
    }
    const timer = window.setTimeout(() => developing(false), 720)
    return () => clearTimeout(timer)
  }, [first, exposed, before])
  useEffect(() => {
    if (issue && issue !== wanted.id) fail('')
    if (spool && spool !== following.id) thread(undefined)
  }, [issue, wanted.id, spool, following.id])
  function onReady(id: string) {
    if (wanted.id !== id) return
    show((old) => (old.exposed === id ? old : { exposed: id, before: old.exposed }))
    fail('')
  }
  function onError(id: string) {
    if (wanted.id !== id) return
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
    // Only during explicit playback. Thread just the next print near
    // the end of the hold, never on a slow or metered connection.
    const ready = !waiting && many && canPrefetch() && !interrupted()
    const lead = Math.min(2600, seconds * 460)
    const load = ready
      ? window.setTimeout(
          () => {
            if (!interrupted() && canPrefetch()) thread(following.id)
          },
          seconds * 1000 - lead,
        )
      : 0
    const timer = waiting
      ? 0
      : window.setTimeout(() => {
          if (interrupted()) play(false)
          else advance()
        }, seconds * 1000)
    return () => {
      clearTimeout(load)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [waiting, wanted.id, following.id, playing, photos.length, seconds])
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
      {landscape && <landscape.Show active={!!outside} print={exposed} close={meadow.close} />}
      {!dark && (displayed >= 0 || first) && (
        <Beam id={displayed < 0 ? 'pending/' + current.id : current.id} />
      )}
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
            open(photos, displayed, 'tray')
          }}
        >
          {first && !before && current.thumb !== current.src && (
            <span
              className="screen-proof"
              key={current.id}
              aria-hidden
              style={sceneStyle({ '--format': current.width / current.height })}
            >
              <Proof
                photo={current}
                src={current.thumb}
                alt=""
                draggable={false}
                onLoad={(event) => (event.currentTarget.dataset.ready = '')}
              />
            </span>
          )}
          {shots.map((p) => (
            <Exposure
              key={p.id + '/' + (attempts.get(p.id) ?? 0)}
              photo={p}
              requested={p === wanted}
              lit={p.id === exposed}
              leaving={p === leaving}
              expose={onReady}
              fail={onError}
            />
          ))}
        </button>
        {waiting && issue === wanted.id && (
          <button
            className="lamp-fault"
            onClick={() => {
              fail('')
              retry((v) => new Map(v).set(wanted.id, (v.get(wanted.id) ?? 0) + 1))
            }}
          >
            第 {ordinal(index + 1)} 张未载入，重试
          </button>
        )}
        <div className="slide-note" key={current.id} aria-live={playing ? 'off' : 'polite'}>
          <span>
            {ordinal((displayed < 0 ? index : displayed) + 1)}
            <i>/</i>
            {ordinal(photos.length)}
          </span>
          <strong>{current.title}</strong>
          {waiting && issue !== wanted.id ? (
            <span role="status" className="screen-preparing">
              {displayed < 0 ? '正在显影' : '正在换片'}
            </span>
          ) : (
            !current.title.includes(current.date) && (
              <time dateTime={current.date}>{current.date.replaceAll('-', ' . ')}</time>
            )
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
          aria-label={dark ? lampLabel : undefined}
          aria-pressed={many ? playing : undefined}
          disabled={many && issue === wanted.id}
          onClick={() => (many ? play(!playing) : open(photos, index, 'tray'))}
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
          {dark && <span className="lamp-audio" ref={soundOutlet} />}
          {dark && document.fullscreenEnabled && (
            <button
              className="lamp-full"
              aria-keyshortcuts="F"
              aria-label={full.screen ? '退出全屏' : '全屏放映'}
              title={(full.screen ? '退出全屏' : '全屏放映') + '（F）'}
              onClick={full.toggleScreen}
            >
              {full.screen ? <Minimize /> : <Maximize />}
            </button>
          )}
          {!outside && (
            <button
              aria-keyshortcuts="L"
              title={dark ? '开灯，回到片盘（L / Esc）' : '熄灯，收起片盘（L）'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
              {dark ? '开灯' : '熄灯'}
            </button>
          )}
          {(!dark || outside) && (
            <button
              ref={meadow.entry}
              className="meadow-key"
              aria-keyshortcuts="O"
              aria-label={
                outside ? '回室内' : meadow.failed ? '夜景未载入，重试' : meadow.busy ? '布景中' : '露天电影'
              }
              aria-busy={meadow.busy || undefined}
              title={
                outside
                  ? '回放映室（O / Esc）'
                  : meadow.failed
                    ? '夜景未载入，点按重试'
                    : '在夏夜的草地上放映（O）'
              }
              onClick={outside ? meadow.close : meadow.open}
            >
              {outside ? <Lamp /> : <Sparkles />}
              {outside ? '回室内' : meadow.failed ? '重试' : meadow.busy ? '布景中' : '露天'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Continue({ empty = false }: { empty?: boolean }) {
  const present = useContext(Presentation)
  const [resume] = useState(pickup)
  return (
    <a
      href={resume?.path ?? '#/find/pick'}
      onClick={(e) => {
        if (!resume || e.button || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        present(resume.path, resume.fork(), true)
      }}
    >
      {empty ? '去选照片' : '继续选片'} <ArrowUpRight />
    </a>
  )
}

type Choices = {
  catalog: GalleryProps['photos']
  roll: number
  initial?: Reel['scene']
  run: (film: Reel) => void
}
function EmptyScreen({ catalog, roll, initial, run }: Choices) {
  const list = useMemo(() => programmes(catalog, roll), [catalog, roll])
  return (
    <div className="screen-empty">
      <Beam />
      {list.length ? (
        <Playbill list={list} initial={initial} run={run}>
          <Continue empty />
        </Playbill>
      ) : (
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
          <Continue empty />
        </div>
      )}
      <Lantern turn={0} />
    </div>
  )
}

export default function Screening({ photos: catalog, open }: GalleryProps) {
  const room = useRef<HTMLElement>(null)
  const photos = useSelectedPhotos(catalog)
  const id = useCurrentSlide()
  const [sorting, sort] = useState(false)
  const [edits] = useState(() => orderHistory(tray))
  const [playing, play] = useState(false)
  const [seconds, setSeconds] = useState(6.5)
  const [lightsOut, blackout] = useState(false)
  const meadow = useMeadow(() => {
    sort(false)
    blackout(false)
    ask(false)
  })
  const outdoors = !!meadow.shown && !!photos.length
  const dark = lightsOut || outdoors
  const full = useFullView(dark && !!photos.length)
  const setDark = (value: boolean) => {
    if (outdoors && !value) meadow.close()
    blackout(value)
  }
  const [confirm, ask] = useState(false)
  const returnToClear = useRef(false)
  function cancelClear() {
    returnToClear.current = true
    ask(false)
  }
  useLayoutEffect(() => {
    if (!confirm && returnToClear.current) {
      returnToClear.current = false
      room.current?.querySelector<HTMLButtonElement>('.order-clear')?.focus({ preventScroll: true })
    }
  }, [confirm])
  const count = photos.length,
    many = count > 1
  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === id),
  )
  const active = photos[index]
  const editing = sorting && !!count
  const [run, book] = useState<{
    batch: NonNullable<ReturnType<typeof tray.batch>>
    scene: Reel['scene']
    more: boolean
  }>()
  const [bill, nextShow] = useState<{ roll: number; initial?: Reel['scene'] }>({ roll: 0 })
  const focus = useRef('')
  const booked = run?.batch.valid()
  useLayoutEffect(() => {
    if (run && !booked) book(undefined)
    if (focus.current) {
      room.current?.querySelector<HTMLElement>(focus.current)?.focus({ preventScroll: true })
      focus.current = ''
    }
  }, [count, booked])
  function start(film: Reel) {
    if (tray.read().length || !film.ids.every(tray.available)) return
    const batch = tray.batch(film.ids, 'add')
    if (!batch) return
    book({ batch, scene: film.scene, more: film.more })
    focus.current = '.lamp-switch'
    play(true)
    cue('seal')
  }
  function changeShow() {
    // A visitor may have added, removed or sorted a photo. Undo only
    // the exact untouched programme, never clear a hand-picked tray.
    if (!run?.batch.valid()) return
    nextShow({ initial: run.scene, roll: bill.roll + (run.more ? 1 : 0) })
    focus.current = '.bill-project'
    play(false)
    run.batch.undo()
    book(undefined)
    cue('paper')
  }
  function choose(value: number) {
    play(false)
    ask(false)
    tray.select(value)
  }
  function move(delta: number) {
    const next = clamp(index + delta, 0, count - 1)
    edits.move(index, next)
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
  useLayoutEffect(() => {
    if (!count && meadow.shown) meadow.forget()
  }, [count, meadow.shown])
  useEffect(() => {
    ask(false)
    if (!count) {
      sort(false)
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
      if (e.key.toLowerCase() === 'o' && !editing && !lightsOut) {
        if (!e.repeat) {
          if (outdoors) meadow.close()
          else void meadow.open()
        }
      } else if (e.key.toLowerCase() === 'l' && !editing) {
        if (!e.repeat) setDark(!dark)
      } else if (e.key.toLowerCase() === 'f' && dark && document.fullscreenEnabled) {
        if (!e.repeat) void full.toggleScreen()
      } else if (e.key === 'Escape') {
        if (dark && full.screen) void full.toggleScreen()
        else if (dark) setDark(false)
        else if (confirm) cancelClear()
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
    <section
      ref={room}
      className="screening"
      data-sorting={editing}
      data-playing={playing}
      data-dark={dark}
      data-meadow={outdoors || undefined}
    >
      <header className="screen-head" inert={dark} aria-hidden={dark}>
        <h1>
          我的放映室<em>Little cinema</em>
        </h1>
        {!count && edits.undo === '移出' && (
          <button
            className="undo-last"
            onClick={() => {
              if (edits.step()) {
                focus.current = '.card-mount[aria-current]'
                sort(true)
                cue('paper')
              }
            }}
          >
            撤销移出
          </button>
        )}
        {!!count && (
          <>
            {editing ? (
              <Ordering table={room} {...{ photos, index, edits, confirm }} />
            ) : (
              <span aria-live="polite">
                {many ? (
                  <DialButton
                    photos={photos}
                    index={index}
                    table={room}
                    pause={() => play(false)}
                    select={(position, run) => {
                      choose(position)
                      if (run) play(true)
                    }}
                  />
                ) : (
                  <span>已选 {count} 张</span>
                )}
                <i aria-hidden>·</i>
                {booked ? (
                  <button className="bill-back" onClick={changeShow}>
                    <ArrowLeft />
                    换场
                  </button>
                ) : (
                  <span>刷新后清空</span>
                )}
              </span>
            )}
            {many && !editing && (
              <CompareButton
                left={photos}
                right={photos}
                a={index}
                b={(index + 1) % count}
                pause={() => play(false)}
              />
            )}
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
            <Continue />
          </>
        )}
      </header>
      {!active ? (
        <EmptyScreen catalog={catalog} {...bill} run={start} />
      ) : (
        <>
          {!editing && (
            <Projection
              {...{
                photos,
                index,
                open,
                choose,
                playing,
                play,
                seconds,
                setSeconds,
                dark,
                setDark,
                meadow,
                full,
              }}
              advance={() => tray.select((index + 1) % count)}
            />
          )}
          <div className="lamp-table" inert={dark} aria-hidden={dark}>
            {!editing && many && (
              <button aria-label="上一张选片" onClick={() => choose(mod(index - 1, count))}>
                <ChevronLeft />
              </button>
            )}
            <Mounts {...{ photos, choose, index, sorting: editing, reorder: edits.move }} />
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
                  <button
                    key="confirm-clear"
                    className="order-clear"
                    onClick={() => {
                      ask(false)
                      edits.clear()
                    }}
                  >
                    确认清空
                  </button>
                  <button key="cancel-clear" className="order-cancel" autoFocus onClick={cancelClear}>
                    取消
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
                  <button onClick={() => edits.remove(active.id)}>
                    <MinusCircle />
                    移出
                  </button>
                  <button className="order-clear" onClick={() => ask(true)}>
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
