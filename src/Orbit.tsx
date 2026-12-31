import { Proof } from './Proof'
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown } from 'lucide-react'
import { GalleryPrint } from './GalleryPrint'
import { Night, Moon, Starfall } from './Night'
import { DateMoon, DialHorizon } from './DialHorizon'
import { TimeHead } from './TimeHead'
import { dateCover, dayLabel, formatted, monthText, type ArchiveSet } from './days'
import { useTrack, mod, clamp } from './useTrack'
import { sceneStyle } from './scene'
import { savesData } from './network'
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

// Reveal the nearby dates on the moving brass edge as the reader reaches for it.
// These are the actual dates in the archive, not consecutive calendar days.
const Engraving = memo(function Engraving({
  dates,
  origin,
  span,
  r,
}: {
  dates: string[]
  origin: number
  span: number
  r: number
}) {
  const labels = []
  for (let i = -1; i <= 1; i++) {
    const date = dates[dates.length - 1 - mod(origin + i, dates.length)]
    labels.push(
      <text
        key={date}
        textAnchor="middle"
        y="40"
        transform={'rotate(' + i * span * radToDeg + ' 0 ' + r + ')'}
      >
        {formatted(date.slice(5))}
      </text>,
    )
  }
  return (
    <g className="dial-etch" fill="currentColor">
      {labels}
    </g>
  )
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
      <CalendarDays size={18} strokeWidth={1.3} aria-hidden />
      <span>{monthText(now)}</span>
      {dates.length > 1 && <ChevronDown size={16} strokeWidth={1.25} aria-hidden />}
      <select
        aria-label="直接选择拍摄日"
        disabled={dates.length === 1}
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
  tray: number,
  groups: ArchiveSet['groups'],
) {
  const result: DatePrint[] = []
  const count = prints.length
  const mid = Math.floor(position)
  if (!w || !h) return result
  const small = w < 680
  const maxWidth = w * (small ? 0.795 : clamp(0.454 + (h / w - 0.5) * 0.68, 0.454, 0.73))
  const inset = small ? -w * 0.016 : clamp(w * 0.022, 14, 54)
  for (let i = mid - 5; i <= mid + 6; i++) {
    const d = i - position
    const photo = prints[mod(i, count)]
    // Each date travels with its own margin. A day with just one photo
    // must not change its neighbours' sizes halfway through a drag.
    const margin = groups.get(photo.date)!.length > 1 ? tray : 0
    const space = Math.max(36, h - gap - offset - margin)
    const ratio = photo.width / photo.height
    const peak = Math.min(space, maxWidth / ratio)
    const height = peak * (0.705 + 0.295 * Math.exp(-1.56 * d * d))
    const width = height * ratio
    const lift = margin + Math.max(0, space - height) * (small ? 0.51 : 0.4)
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
  const dial = useRef(false)
  const [{ w, h }, measure] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = arc.current!
    const resize = () => measure({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    const room = el.parentElement!
    let onScreen = true
    const update = () => room.toggleAttribute('data-rest', !onScreen || document.hidden)
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      update()
    })
    visibility.observe(room)
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      visibility.disconnect()
      observer.disconnect()
    }
  }, [])
  const covers = useMemo(() => dates.map((date) => dateCover(groups.get(date)!)).reverse(), [dates, groups])
  const [initial] = useState(() => {
    const i = dates.indexOf(history.state?.diaryDay)
    return count - 1 - Math.max(0, i)
  })
  const small = w < 680
  // The lower edge belongs to the same gesture surface as the prints, but
  // one date here travels only the distance between two engraved tall ticks.
  const base = Math.max(28, w * (small ? 2.05 : 1.18))
  const span = clamp((w / base) * 0.102, 0.096, 0.15)
  const track = useTrack({
    count,
    keyboard: count > 1,
    initial,
    duration: 940,
    distance: () => (dial.current ? base * span : Math.min(w * 0.52, Math.max(180, h * 0.95))),
    remember: (i) => history.replaceState({ ...history.state, diaryDay: dates[count - 1 - i] }, ''),
  })
  const { position, index, target, dragging, step, jump, gestures } = track
  const day = dates[count - 1 - index]
  const entries = groups.get(day)!
  const season = Math.floor((Number(day.slice(5, 7)) % 12) / 3)
  const gap = clamp(h * 0.149, 35, 114)
  const high = w >= 820 && h > 280 && w > h * 1.32
  const crown = high || h > 380
  const proofs = (small ? h > 260 : h > 360) && !savesData()
  const aside = entries.length > 1 && proofs
  const proofH = clamp(w * 0.06, 44, 50)
  const bottom = Math.max(32, gap * (w < h * 1.52 ? 0.8 : 0.44))
  const tray = proofs ? Math.max(0, bottom + proofH + 18 - gap) : 0
  // Only the position of a public print is kept across a round trip.
  // Re-resolve it against the current day's available photos.
  const [peek, inspect] = useState<{ day: string; id: string } | undefined>(() => {
    const sample = history.state?.diarySample
    const photo = sample?.day === day && Number.isInteger(sample?.at) ? entries[sample.at] : undefined
    return photo ? { day, id: photo.id } : undefined
  })
  const sample = useMemo(() => {
    const first = covers[index]
    const others = entries.filter((p) => p !== first)
    if (others.length <= 4) return [first, ...others]
    // Include the day's last photograph as well as its first, even on long days.
    return [first, ...Array.from({ length: 4 }, (_, i) => others[Math.round((i * (others.length - 1)) / 3)])]
  }, [covers, entries, index])
  const preview = peek?.day === day && aside ? sample.find((p) => p.id === peek.id) : undefined
  const negatives = useMemo(() => {
    if (!preview || preview === covers[index]) return covers
    const list = covers.slice()
    list[index] = preview
    return list
  }, [covers, index, preview])
  const sampling = !!preview && !dragging && position === target
  const chosen = sampling ? entries.indexOf(preview) : undefined
  const prints = datedPrints(negatives, position, w, h, base, gap, crown && !high ? 86 : 13, tray, groups)
  const here = '#/dates/' + day
  return (
    <section className="time-room" data-season={['winter', 'spring', 'summer', 'autumn'][season]}>
      <Night />
      <TimeHead view="dial" dates={dates} />
      <div
        className={'orbit' + (dragging ? ' turning' : sampling ? ' sampling' : '')}
        ref={arc}
        role="region"
        aria-label={count > 1 ? '年轮，拖动照片或刻度，或用方向键切换拍摄日' : '年轮'}
        data-single={count === 1 || undefined}
        {...(count > 1 ? gestures : {})}
        onPointerDownCapture={(e) => {
          if (e.isPrimary) dial.current = (e.target as Element).matches('.dial-touch')
        }}
        onClick={(e) => {
          if (!dial.current || !e.detail || count < 2 || (e.target as Element).closest('button, a')) return
          const bounds = e.currentTarget.getBoundingClientRect()
          const angle = Math.atan2(e.clientX - bounds.left - w / 2, base + bounds.bottom - e.clientY)
          const delta = Math.round(angle / span)
          if (delta) step(delta)
        }}
      >
        <div className="night-twilight" aria-hidden />
        <Starfall landing={!dragging && position === target ? target : undefined} />
        {crown && <DateMoon day={day} season={season} high={high} />}
        {w > 0 && h > 0 && (
          <svg
            className="dial-ruler"
            data-scrubbing={(dragging && dial.current) || undefined}
            width={w}
            height={h}
            aria-hidden
          >
            <g transform={'translate(' + w / 2 + ' ' + h + ')'}>
              {h > 262 && <DialHorizon width={w} radius={base} gap={gap} />}
              <circle cy={base} r={base + 5} fill="none" stroke="currentColor" opacity=".51" />
              <circle
                cy={base}
                r={base - 27}
                fill="none"
                stroke="currentColor"
                opacity=".26"
                strokeDasharray="1 5"
              />
              <g
                transform={
                  'rotate(' + (Math.round(position) - position) * span * radToDeg + ' 0 ' + base + ')'
                }
              >
                <Scale w={w} r={base} span={span} />
                {count > 2 && <Engraving dates={dates} origin={Math.round(position)} r={base} span={span} />}
              </g>
              <path
                d="M0 -18Q1-12 6-11Q1-10 0 -4Q-1-10-6-11Q-1-12 0-18ZM0-10V27"
                fill="currentColor"
                stroke="currentColor"
              />
              <circle key={day} className="dial-pulse" r="9" cy="-11" fill="none" stroke="currentColor" />
              {count > 1 && (
                <circle
                  className="dial-touch"
                  r={base - 8}
                  cy={base}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="48"
                />
              )}
            </g>
          </svg>
        )}
        {prints.map(({ photo, slot, date, width, height, angle, distance, lift }) => {
          const active = slot === target
          const radial = base + height / 2 + gap + lift
          const x = w / 2 + Math.sin(angle) * radial
          const y = h + base - Math.cos(angle) * radial
          const clarity = Math.exp(-1.35 * distance * distance)
          return (
            <a
              className="dial-print"
              key={slot}
              href={'#/dates/' + date}
              data-sample={active ? chosen : undefined}
              aria-label={
                active
                  ? sampling
                    ? '在 ' + date + ' 的相册中找到 ' + photo.title
                    : '打开 ' + date + ' 的相册'
                  : '转到 ' + date
              }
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
                  sharp={active}
                  anticipate={distance < 1.1}
                  sizes="(max-width:680px) 80vw, (orientation:portrait) 73vw, 46vw"
                />
              </span>
              <time dateTime={date}>{formatted(date.slice(w < 870 || width < 126 ? 5 : 0))}</time>
            </a>
          )
        })}
        {aside && (dragging || Math.abs(target - position) < 0.54) && (
          <div
            className="orbit-samples"
            role="group"
            aria-label="预览当天照片"
            key={day}
            style={{ bottom, height: proofH }}
          >
            {sample.map((p, n) => (
              <button
                type="button"
                key={p.id}
                style={sceneStyle({ '--proof-number': n + 1 })}
                aria-label={'预览当天照片 ' + (n + 1) + '，' + p.title}
                aria-pressed={(preview || covers[index]).id === p.id}
                onClick={() => inspect({ day, id: p.id })}
              >
                <Proof photo={p} src={p.thumb} alt="" draggable={false} fetchPriority="low" />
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
          <a href={here} className="dial-day" data-sample={chosen} aria-live="polite">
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
