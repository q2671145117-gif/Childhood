import { cue } from './cue'
import { memo, useCallback, useRef, useState, useLayoutEffect, useEffect, useMemo } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Images,
  Moon,
  Pause,
  Play,
  Scan,
  Sun,
  Waves,
} from 'lucide-react'
import { TimeHead } from './TimeHead'
import { dateCover, dayLabel, formatted, type ArchiveSet } from './days'
import { preview } from './archiveTools'
import { sceneStyle } from './scene'
import { TileProof } from './ProofLoss'
import { Breath } from './railway/Breath'
import { Coast } from './railway/Coast'
import type { GalleryProps, Photo } from './types'
import './railway/train.css'

const number = (n: number) => String(n).padStart(2, '0')
const stop = (n: number, count: number) => ((n % count) + count) % count

function Engine() {
  return (
    <svg width="73" height="28" viewBox="0 0 73 28" fill="none" aria-hidden>
      <g fill="#0f2425" stroke="#ecc88a" strokeWidth=".95">
        {[8, 24, 45, 62].map((x) => (
          <circle key={x} cx={x} cy="24" r="2.9" />
        ))}
      </g>
      <path d="M1 24V10Q1 7 5 7H30Q33 7 33 10V24ZM36 24V10Q36 6 40 6H61Q69 6 72 16V24Z" fill="#fcdf9f" />
      <path d="M2 8V5H32V8M37 7V4H63L67 7Z" fill="#779b95" />
      <path d="M1 18H33V23H1ZM36 18H72V23H36Z" fill="#da6642" />
      <path d="M41 4V2H52V4M61 9V16H70Q68 10 64 9Z" fill="#233f47" />
      {[4, 11, 18, 25, 39, 46, 53].map((x) => (
        <rect key={x} fill="#344f56" x={x} y="10" width="5" height="6" rx=".7" />
      ))}
      <circle cx="70" cy="20" r="1.6" fill="#fff9da" />
    </svg>
  )
}

function TravelTicket({ day, count }: { day: string; count: number }) {
  return (
    <a className="train-ticket" href={'#/dates/' + day} aria-description="走进这一天的相册">
      <div>
        <span>
          童年号 <i /> {dayLabel(day)}
        </span>
        <time dateTime={day} key={day}>
          {day.replaceAll('-', '.')}
        </time>
        <small>{count} 张照片</small>
      </div>
      <span>
        这一站 <ArrowUpRight aria-hidden size={18} strokeWidth={1.45} />
      </span>
    </a>
  )
}

function Print({
  photo,
  flight,
  develop,
  show,
}: {
  photo: Photo
  flight: 'shown' | 'loading' | 'leaving'
  develop: () => void
  show: () => void
}) {
  const [failed, fail] = useState(false)
  const [ready, mark] = useState('')
  // A quick reversal reuses the outgoing sheet, whose load event has
  // already fired. A resident print can arrive without a second request.
  useLayoutEffect(() => {
    if (flight !== 'leaving' && (ready === photo.src || failed)) develop()
  }, [flight, ready, failed, photo.src])
  const [attempt, retry] = useState(0)
  const { title, width, height } = photo
  return (
    <button
      className="train-print"
      style={sceneStyle({ '--ratio': width / height || 1 })}
      data-flight={flight}
      inert={flight !== 'shown'}
      onClick={() => {
        if (failed) {
          fail(false)
          retry(attempt + 1)
        } else show()
      }}
      aria-label={failed ? '重新加载照片' : '查看原幅 ' + title}
    >
      <span className="train-paper">
        <span className="train-emulsion" data-latent={(flight === 'shown' && !failed) || undefined}>
          <TileProof
            key={attempt}
            photo={photo}
            data-print-source={photo.id}
            {...preview(photo, '(max-width: 700px) 80vw, 45vw')}
            decoding="async"
            fetchPriority="high"
            draggable={false}
            data-ready={ready === photo.src || undefined}
            onLoad={() => {
              mark(photo.src)
              fail(false)
            }}
            onError={() => {
              mark('')
              fail(true)
            }}
            alt=""
          />
        </span>
        <span className="train-name">
          <span>{failed ? '轻点重试' : title || photo.date}</span>
          <Scan size={17} strokeWidth={1.45} aria-hidden />
        </span>
      </span>
    </button>
  )
}

// A route map has the same cost for 10 days as for 10,000. While dragging
// only the engine and date move. Release to request a single new print.
function RouteMap({
  dates,
  index,
  choose,
}: {
  dates: string[]
  index: number
  choose: (at: number) => void
}) {
  const [sample, select] = useState<number>()
  const drag = useRef(false)
  const last = dates.length - 1
  const at = Math.min(sample ?? index, last)
  const day = dates[last - at]
  return (
    <div className="train-route" style={sceneStyle({ '--position': last ? at / last : 0.5 })}>
      <div className="train-way" aria-hidden>
        <div className="train-rail" />
        <div className="train-engine">
          <Engine />
          {sample !== undefined && <output>{formatted(day)}</output>}
        </div>
      </div>
      {last > 0 && (
        <input
          type="range"
          min={0}
          max={last}
          step="1"
          value={at}
          aria-label="选择停靠的拍摄日"
          aria-valuetext={day}
          onPointerDown={() => {
            drag.current = true
          }}
          onBlur={() => {
            drag.current = false
            select(undefined)
          }}
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber
            if (drag.current) select(n)
            else choose(n)
          }}
          onPointerUp={(e) => {
            const n = e.currentTarget.valueAsNumber
            drag.current = false
            select(undefined)
            choose(n)
          }}
          onLostPointerCapture={() => {
            drag.current = false
            select(undefined)
          }}
          onPointerCancel={() => {
            drag.current = false
            select(undefined)
          }}
        />
      )}
    </div>
  )
}

function station(date: string) {
  return (
    <option key={date} value={date}>
      {formatted(date)} ・ {dayLabel(date)}
    </option>
  )
}

const StationList = memo(function StationList({
  dates,
  at,
  choose,
}: {
  dates: string[]
  at: number
  choose: (n: number) => void
}) {
  // Populate native options only when the reader approaches the timetable.
  // A passing landscape or a change of light shouldn't reformat years of dates.
  const [active, show] = useState(false)
  const list = useMemo(() => (active ? dates.slice().reverse().map(station) : null), [dates, active])
  const current = dates[dates.length - 1 - at]
  return (
    <label
      className="train-jump"
      onPointerEnter={() => show(true)}
      onFocus={() => show(true)}
      onPointerDown={() => show(true)}
    >
      <span>
        <span aria-hidden>
          {number(dates.length)} / {number(dates.length)}
        </span>
        <span>
          {number(at + 1)} / {number(dates.length)}
        </span>
      </span>
      <ChevronDown size={16} strokeWidth={1.4} aria-hidden />
      <select
        aria-label="车站时刻表"
        value={current}
        onChange={(e) => choose(dates.length - 1 - dates.indexOf(e.currentTarget.value))}
      >
        {list ?? station(current)}
      </select>
    </label>
  )
})

export default function Train({ dates, groups, open }: ArchiveSet & Pick<GalleryProps, 'open'>) {
  const count = dates.length
  const [requested, go] = useState<string>(() => history.state?.diaryDay || dates[count - 1])
  const [previous, arrive] = useState('')
  const [departing, leave] = useState('')
  const [night, dusk] = useState(() => !!history.state?.trainNight)
  const [bare, fold] = useState(false)
  const [running, play] = useState(false)
  const [away, rest] = useState(document.hidden)
  const [wave, cross] = useState(0)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const moved = useRef(false)
  const route = useRef<HTMLElement>(null)
  const wanted = groups.has(requested) ? requested : dates[count - 1]
  const current = groups.has(previous) ? previous : wanted
  const pending = wanted !== previous
  const at = count - 1 - dates.indexOf(wanted)
  const day = groups.get(current)!
  const covered = () => !!document.querySelector('dialog[open], .top.expanded, .viewer-wait')
  function setOut() {
    fold(false)
    if (!running) cue('departure')
    play(!running)
  }
  const change = useCallback(
    (next: number, manual = true) => {
      if (manual) play(false)
      fold(false)
      const destination = dates[count - 1 - stop(next, count)]
      if (destination === wanted) return
      if (manual) cue('paper', Math.sign(next - at))
      go(destination)
      cross((n) => n + 1)
    },
    [dates, count, wanted, at],
  )
  useEffect(() => {
    if (!departing) return
    const timer = setTimeout(() => leave(''), 840)
    return () => clearTimeout(timer)
  }, [departing, previous])
  useLayoutEffect(() => {
    if (location.hash === '#/dates/train' && !history.state?.light)
      history.replaceState({ ...history.state, diaryDay: current, trainNight: night }, '')
  }, [current, night])
  useLayoutEffect(() => {
    const root = document.getElementById('root')!
    const update = () => rest(document.hidden || covered())
    const observer = new MutationObserver(update)
    observer.observe(root, { childList: true })
    const header = document.querySelector('header.top')
    if (header) observer.observe(header, { attributes: true, attributeFilter: ['class'] })
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  useEffect(() => {
    if (!running || pending || away || count < 2) return
    const id = setTimeout(() => {
      if (!covered() && !document.hidden && location.hash === '#/dates/train') change(at + 1, false)
    }, 7000)
    return () => clearTimeout(id)
  }, [running, away, pending, at, count, change])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        away ||
        covered() ||
        route.current?.closest('[inert]')
      )
        return
      if ((e.target as HTMLElement)?.closest('input, select, header')) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') change(at + (e.key === 'ArrowRight' ? 1 : -1))
      else if (e.key === 'Home' || e.key === 'End') change(e.key === 'Home' ? 0 : count - 1)
      else if (e.key === 'Escape') {
        if (bare) fold(false)
        else play(false)
      } else if (e.key === ' ' && !(e.target as HTMLElement)?.closest('a,button') && count > 1) setOut()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section
      ref={route}
      className="train"
      data-running={running || undefined}
      data-bare={bare || undefined}
      data-rest={away || undefined}
      data-night={night || undefined}
      aria-label="时光列车"
    >
      <TimeHead view="train" dates={dates} />
      <div className="train-frame">
        <div
          className="train-window"
          onPointerDown={(e) => {
            moved.current = false
            if (!e.isPrimary || e.button !== 0) {
              drag.current = null
              return
            }
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
            ;(e.target as Element).setPointerCapture(e.pointerId)
          }}
          onPointerUp={(e) => {
            const from = drag.current
            if (!from || from.id !== e.pointerId) return
            drag.current = null
            const dx = e.clientX - from.x,
              dy = e.clientY - from.y
            moved.current = Math.hypot(dx, dy) > 10
            if (Math.abs(dx) > Math.max(40, 1.34 * Math.abs(dy))) change(at + (dx < 0 ? 1 : -1))
          }}
          onPointerCancel={() => {
            drag.current = null
            moved.current = true
          }}
          onClickCapture={(e) => {
            // The postcard is a portal. Its real controls are outside this
            // window, but React still delivers their clicks to this handler.
            if (!e.currentTarget.contains(e.target as Node)) return
            if (moved.current && e.detail && !(e.target as Element).closest('.train-mist')) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
        >
          <Coast month={Number(current.slice(5, 7))} moving={running || bare} passing={wave} />
          <div className="train-stack" inert={bare} aria-busy={pending}>
            {[...new Set([departing, current, wanted])]
              .filter((date) => groups.has(date))
              .map((date) => {
                const group = groups.get(date)!
                const photo = dateCover(group)
                return (
                  <Print
                    key={photo.id}
                    photo={photo}
                    flight={current === date ? 'shown' : wanted === date ? 'loading' : 'leaving'}
                    develop={() => {
                      if (date === wanted) {
                        if (current !== wanted && !matchMedia('(prefers-reduced-motion: reduce)').matches)
                          leave(current)
                        arrive(date)
                      }
                    }}
                    show={() => {
                      // A slow next stop must not arrive underneath the viewer.
                      // Stay with the print the reader actually touched.
                      play(false)
                      go(date)
                      open(group, group.indexOf(photo))
                    }}
                  />
                )
              })}
          </div>
          {bare && <Breath day={current} night={night} />}
        </div>
      </div>
      <div
        className="train-deck"
        data-single={count === 1 || undefined}
        onPointerDown={(e) => {
          if ((e.target as Element).closest('.train-route, .train-ticket, .train-jump')) play(false)
        }}
      >
        <span role="status" className="train-announcement">
          {current}，第 {count - dates.indexOf(current)} 站，{day.length} 张照片
        </span>
        <TravelTicket day={current} count={day.length} />
        {count > 1 && (
          <div className="train-stops">
            <div className="train-stations">
              <RouteMap dates={dates} index={at} choose={change} />
              <StationList dates={dates} at={at} choose={change} />
            </div>
            <div className="train-arrows">
              <button aria-label="上一站" title="上一站" onClick={() => change(at - 1)}>
                <ArrowLeft size={19} />
              </button>
              <button className="train-start" title={running ? '暂停行驶' : '自动行驶'} onClick={setOut}>
                {running ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                {running ? '停车' : '发车'}
              </button>
              <button aria-label="下一站" title="下一站" onClick={() => change(at + 1)}>
                <ArrowRight size={19} />
              </button>
            </div>
          </div>
        )}
        <div className="train-switches">
          <button onClick={() => dusk(!night)} title={night ? '切换到白天' : '切换到夜晚'}>
            {night ? <Sun /> : <Moon />}
            <span>{night ? '日光' : '夜色'}</span>
          </button>
          <button
            onClick={() => {
              play(false)
              fold(!bare)
            }}
            title={bare ? '展开照片' : '收起照片看窗外'}
          >
            {bare ? <Images /> : <Waves />}
            <span>{bare ? '看照片' : '看窗外'}</span>
          </button>
        </div>
      </div>
    </section>
  )
}
