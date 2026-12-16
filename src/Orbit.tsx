import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react'
import { GalleryPrint } from './GalleryPrint'
import { canPrefetch } from './network'
import { Night, Moon } from './Night'
import { TimeHead } from './TimeHead'
import { dateCover, dayLabel, formatted, monthText, type ArchiveSet } from './days'
import { useTrack, mod, clamp } from './useTrack'
import { sceneStyle } from './scene'
import type { Photo } from './types'

const counter = (n: number) => String(n).padStart(2, '0')
const radToDeg = 180 / Math.PI

const Scale = memo(function Scale({ w, r, span }: { w: number; r: number; span: number }) {
  const marks = []
  const interval = span / 10
  const limit = Math.ceil(Math.asin(Math.min(1, w / 2 / r)) / interval) + 12
  for (let i = -limit; i <= limit; i++) {
    const length = i % 10 === 0 ? 19 : i % 5 === 0 ? 11 : 6
    marks.push(
      <path
        key={i}
        transform={'rotate(' + i * interval * radToDeg + ' 0 ' + r + ')'}
        d={'M0 0v' + length}
        stroke="currentColor"
        strokeOpacity={i % 5 === 0 ? 0.94 : 0.53}
        strokeWidth={i % 10 === 0 ? 1.38 : 1}
      />,
    )
  }
  return <>{marks}</>
})

const Jump = memo(function Jump({
  dates,
  now,
  choose,
}: {
  dates: string[]
  now: string
  choose: (n: number) => void
}) {
  const months = useMemo(() => {
    const byMonth = new Map<string, string[]>()
    for (const d of dates) {
      const month = d.slice(0, 7)
      if (!byMonth.has(month)) byMonth.set(month, [])
      byMonth.get(month)!.push(d)
    }
    return [...byMonth]
  }, [dates])
  return (
    <label className="dial-jump">
      <span>{monthText(now)}</span>
      <ChevronDown size={16} strokeWidth={1.25} />
      <select
        aria-label="直接选择拍摄日"
        value={now}
        onChange={(e) => choose(dates.length - 1 - dates.indexOf(e.target.value))}
      >
        {months.map(([period, list]) => (
          <optgroup key={period} label={monthText(period)}>
            {list.map((d) => (
              <option key={d} value={d}>
                {formatted(d)}　{dayLabel(d)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
})

type DatePrint = {
  photo: Photo
  date: string
  slot: number
  width: number
  height: number
  half: number
  angle: number
  distance: number
  lift: number
}
function datedPrints(
  prints: Photo[],
  position: number,
  w: number,
  h: number,
  radius: number,
  gap: number,
  offset: number,
) {
  const result: DatePrint[] = []
  const count = prints.length
  const mid = Math.floor(position)
  if (!w || !h) return result
  const space = Math.max(36, h - gap - offset)
  const small = w < 680
  const maxWidth = w * (small ? 0.795 : h > w * 0.66 ? 0.61 : 0.454)
  const inset = small ? -w * 0.016 : clamp(w * 0.022, 14, 54)
  for (let i = mid - 5; i <= mid + 6; i++) {
    const d = i - position
    const photo = prints[mod(i, count)]
    const ratio = photo.width / photo.height
    const peak = Math.min(space, maxWidth / ratio)
    const height = peak * (0.705 + 0.295 * Math.exp(-1.56 * d * d))
    const width = height * ratio
    const lift = Math.max(0, space - height) * (small ? 0.51 : 0.34)
    const half = Math.atan2(width / 2 + inset * 0.5, radius + gap + lift)
    const previous = result[result.length - 1]
    const angle = previous ? previous.angle + previous.half + half : 0
    result.push({ slot: i, photo, date: photo.date, width, height, half, angle, lift, distance: Math.abs(d) })
  }
  const zero = result[5].angle + (position - mid) * (result[6].angle - result[5].angle)
  return result.filter((e) => {
    e.angle -= zero
    const dif = e.slot - position
    if (dif <= -count / 2 || dif > count / 2) return false
    return Math.abs(e.angle) - e.half < Math.asin(Math.min(1, w / 2 / radius)) + 0.05
  })
}

export default function Orbit({ groups, dates }: ArchiveSet) {
  const count = dates.length
  const arc = useRef<HTMLDivElement>(null)
  const [{ w, h }, measure] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = arc.current!
    const resize = () => measure({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  const covers = useMemo(() => dates.map((date) => dateCover(groups.get(date)!)).reverse(), [dates, groups])
  const [initial] = useState(() => {
    const i = dates.indexOf(history.state?.diaryDay)
    return count - 1 - Math.max(0, i)
  })
  const track = useTrack({
    count,
    initial,
    duration: 940,
    distance: () => Math.min(w * 0.52, Math.max(180, h * 0.95)),
    remember: (i) => history.replaceState({ ...history.state, diaryDay: dates[count - 1 - i] }, ''),
  })
  const { position, index, target, dragging, step, jump, gestures } = track
  const day = dates[count - 1 - index]
  const entries = groups.get(day)!
  const small = w < 680
  // ResizeObserver registers after the first render. Avoid emitting an
  // invalid circle or NaN transform before the drawing surface exists.
  const base = Math.max(28, w * (small ? 2.05 : 1.18))
  const gap = clamp(h * 0.149, 35, 114)
  const crown = h > Math.min(w * 0.976, 587)
  const aside = entries.length > 1 && h > 380 && w < h * 1.52
  const tray = aside ? Math.min(83, h * 0.16) : 0
  const [peek, inspect] = useState<{ day: string; id: string }>()
  const sample = useMemo(() => {
    const first = covers[index]
    const others = entries.filter((p) => p !== first)
    const span = Math.min(4, others.length)
    return [first, ...Array.from({ length: span }, (_, i) => others[Math.floor((i * others.length) / span)])]
  }, [covers, entries, index])
  const preview = peek?.day === day && aside ? sample.find((p) => p.id === peek.id) : undefined
  const span = clamp((w / base) * 0.102, 0.096, 0.15)
  const negatives = useMemo(() => {
    if (!preview || preview === covers[index]) return covers
    const list = covers.slice()
    list[index] = preview
    return list
  }, [covers, index, preview])
  const sampling = !!preview && !dragging && position === target
  const prints = datedPrints(negatives, position, w, h, base, gap + tray, crown ? 86 : 13)
  const here = '#/dates/' + day
  return (
    <section className="time-room">
      <Night />
      <TimeHead view="dial" />
      <div
        className={'orbit' + (dragging ? ' turning' : sampling ? ' sampling' : '')}
        ref={arc}
        role="region"
        aria-label="年轮，横向拖动或用方向键切换拍摄日"
        {...gestures}
      >
        {crown && (
          <div className="lunar-crown">
            <svg viewBox="0 0 250 56" fill="none" aria-hidden>
              <path
                d="M8 12Q125 42 242 12M8 44Q125 14 242 44"
                opacity=".57"
                stroke="currentColor"
                strokeWidth=".6"
              />
              <path
                d="M44 28l5 -2 2 -5 2 5 5 2-5 2-2 5-2-5ZM192 28l5 -2 2 -5 2 5 5 2-5 2-2 5-2-5Z"
                fill="currentColor"
              />
            </svg>
            <Moon day={day} />
          </div>
        )}
        {w > 0 && h > 0 && (
          <svg className="dial-ruler" width={w} height={h} aria-hidden>
            <g transform={'translate(' + w / 2 + ' ' + h + ')'}>
              <circle cy={base} r={base + 5} fill="none" stroke="currentColor" opacity=".51" />
              <circle
                cy={base}
                r={base - 27}
                fill="none"
                stroke="currentColor"
                opacity=".26"
                strokeDasharray="1 5"
              />
              <g transform={'rotate(' + (-position % 1) * span * radToDeg + ' 0 ' + base + ')'}>
                <Scale w={w} r={base} span={span} />
              </g>
              <path d="M0 -17L4 -11 0 -6 -4 -11ZM0 -10V27" fill="currentColor" stroke="currentColor" />
            </g>
          </svg>
        )}
        {prints.map(({ photo, slot, date, width, height, angle, distance, lift }) => {
          const active = slot === target
          const radial = base + height / 2 + gap + lift + tray
          const x = w / 2 + Math.sin(angle) * radial
          const y = h + base - Math.cos(angle) * radial
          const clarity = Math.exp(-1.35 * distance * distance)
          return (
            <a
              className="dial-print"
              key={slot}
              href={'#/dates/' + date}
              aria-label={active ? '打开 ' + date + ' 的相册' : '转到 ' + date}
              tabIndex={active ? 0 : -1}
              aria-current={active ? 'date' : undefined}
              style={{
                width,
                height,
                zIndex: 10 - Math.round(distance * 2),
                transform:
                  'translate3d(' +
                  (x - width / 2) +
                  'px,' +
                  (y - height / 2) +
                  'px,0) rotate(' +
                  angle * radToDeg +
                  'deg)',
                ...sceneStyle({
                  '--shade': 0.38 + 0.62 * clarity,
                  '--label': 1 - clarity,
                  '--gap': gap + 'px',
                }),
              }}
              onClick={(e) => {
                if (!active && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault()
                  jump(slot)
                }
              }}
            >
              <span className="dial-paper">
                <GalleryPrint
                  key={photo.id}
                  photo={photo}
                  sharp={active || (canPrefetch() && distance < 1.1)}
                  sizes="(max-width:680px) 76vw, 40vw"
                />
              </span>
              <time dateTime={date}>{formatted(date.slice(small ? 5 : 0))}</time>
            </a>
          )
        })}
        {aside && (
          <div
            className="orbit-samples"
            role="group"
            aria-label="预览当天照片"
            key={day}
            style={{ bottom: gap * 0.79, height: Math.min(tray * 0.8, w * 0.117) }}
          >
            {sample.map((p, n) => (
              <button
                type="button"
                key={p.id}
                aria-label={'预览当天照片 ' + (n + 1)}
                aria-pressed={(preview || covers[index]).id === p.id}
                onClick={() => inspect({ day, id: p.id })}
              >
                <img src={p.thumb} alt="" draggable={false} />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="dial-details">
        <Jump dates={dates} now={day} choose={jump} />
        <div className="date-lock">
          {count > 1 && (
            <button aria-label="上一个拍摄日" onClick={() => step(-1)}>
              <ArrowLeft />
            </button>
          )}
          <a href={here} className="dial-day" aria-live="polite">
            <time dateTime={day} key={day}>
              {formatted(day)}
            </time>
            <span>
              {dayLabel(day)}
              <i />
              {entries.length} 张照片 <ArrowUpRight />
            </span>
          </a>
          {count > 1 && (
            <button aria-label="下一个拍摄日" onClick={() => step(1)}>
              <ArrowRight />
            </button>
          )}
        </div>
        <div className="dial-counter">
          {!crown && <Moon day={day} />}
          <span>
            {counter(index + 1)} / {counter(count)}
          </span>
        </div>
      </div>
    </section>
  )
}
