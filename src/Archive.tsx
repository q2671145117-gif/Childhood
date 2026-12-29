import { carrySample } from './carryPrint'
import { TileProof } from './ProofLoss'
import { useApproach } from './useApproach'
import { canPrefetch } from './network'
import { useContext, useMemo, useState, useRef } from 'react'
import { ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { Presentation } from './scene'
import { Day, Orbit, Annual, Train, LightTable } from './rooms'
import { Empty, More, groupByDay, preview, useView, isDateIndex } from './archiveTools'
import { TimeHead, rememberPeriod } from './TimeHead'
import { CalendarSheet } from './CalendarSheet'
import { dayLabel, dateCover, formatted, monthText, markedDates } from './days'
type Props = GalleryProps & { selection: string; reading?: string }
function DatePreview({
  date,
  photos,
  wide,
  marked,
}: {
  marked: boolean
  date: string
  photos: Photo[]
  wide: boolean
}) {
  const sheet = useRef<HTMLSpanElement>(null)
  const near = useApproach(sheet, true, canPrefetch() ? 0.66 : 0.1)
  const touch = useRef<{ x: number; y: number; id: number; since: number } | null>(null)
  const swipe = useRef({ at: -Infinity, pending: 0 })
  const dragged = useRef(false)
  const frames = useMemo(() => {
    const cover = dateCover(photos)
    return [cover, ...photos.slice(0, 8).filter((p) => p !== cover)].slice(0, 8)
  }, [photos])
  // The first preview is a curated cover. Its place in the day's grid
  // is not necessarily 0, so save and resolve the real day offset.
  const [frame, setFrame] = useState(() => {
    const back = history.state?.diarySample
    if (back?.day !== date || !Number.isInteger(back.at)) return 0
    return Math.max(0, frames.indexOf(photos[back.at]))
  })
  const [print, setPrint] = useState({ previous: frame, current: frame })
  const count = frames.length
  const sizes =
    '(max-width: 740px) 88vw, (max-width: 920px) 58vw, (max-height: 500px) 58vw, ' + (wide ? '58vw' : '27vw')
  const current = print.current < count ? print.current : 0
  const requested = frame < count ? frame : 0
  const at = photos.indexOf(frames[current])
  // Keep the previous print underneath the wipe. Only fetch an extra photo
  // on demand, and never clear the displayed one while it loads.
  const layers = [...new Set([print.previous, current, requested])].filter((i) => i < count)
  function request(i: number) {
    setFrame(i)
    // Returning to the mounted image won't fire another load event.
    if (i === print.previous && i !== current) setPrint({ previous: current, current: i })
  }
  return (
    <a
      href={'#/dates/' + date}
      className="ar-preview"
      aria-current={marked || undefined}
      data-sample={current > 0 || at > 0 ? at : undefined}
      aria-keyshortcuts={count > 1 ? 'ArrowLeft ArrowRight' : undefined}
      aria-description={
        count > 1 ? '左右方向键预览，第 ' + (current + 1) + ' 张，共 ' + count + ' 张预览' : undefined
      }
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          count < 2 ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          e.nativeEvent.isComposing
        )
          return
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        request((requested + count + (e.key === 'ArrowRight' ? 1 : -1)) % count)
      }}
      onPointerDown={(e) => {
        clearTimeout(swipe.current.pending)
        dragged.current = false
        touch.current = null
        if (e.pointerType !== 'touch' || !e.isPrimary || count === 1) return
        touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId, since: e.timeStamp }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerCancel={() => (touch.current = null)}
      onPointerUp={(e) => {
        const start = touch.current
        if (!start || start.id !== e.pointerId) return
        touch.current = null
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        dragged.current = Math.hypot(dx, dy) > 10
        if (Math.abs(dx) > Math.max(22, Math.abs(dy) * 1.4)) {
          swipe.current.at = e.timeStamp
          request((requested + count + (dx < 0 ? 1 : -1)) % count)
          return
        }
        // Some touch browsers consume the first tap following a horizontal
        // fling. Give the native click priority, then recover only an unmoved,
        // brief tap on this same preview. A scroll, long press or pinch cancels.
        if (
          dragged.current ||
          e.timeStamp - swipe.current.at > 1200 ||
          e.timeStamp - start.since > 440 ||
          e.defaultPrevented ||
          e.altKey ||
          e.metaKey ||
          e.shiftKey ||
          e.ctrlKey
        )
          return
        const el = sheet.current,
          x = e.clientX,
          y = e.clientY
        if (!el?.contains(document.elementFromPoint(x, y))) return
        swipe.current.at = -Infinity
        const top = scrollY
        swipe.current.pending = window.setTimeout(() => {
          if (
            el.isConnected &&
            !document.hidden &&
            Math.abs(top - scrollY) < 2 &&
            el.contains(document.elementFromPoint(x, y))
          ) {
            el.click()
            dragged.current = true
          }
        }, 94)
      }}
      onClick={(e) => {
        clearTimeout(swipe.current.pending)
        if (dragged.current && e.detail) e.preventDefault()
      }}
      onPointerMove={(e) => {
        if (count === 1 || e.pointerType === 'touch') return
        const bounds = sheet.current?.getBoundingClientRect()
        if (!bounds || e.clientY < bounds.top || e.clientY > bounds.bottom) return
        const x = (e.clientX - bounds.left) / bounds.width
        request(Math.max(0, Math.min(count - 1, Math.floor(x * count))))
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') request(0)
      }}
    >
      <span className="ar-frame" ref={sheet}>
        {near &&
          layers.map((i) => (
            <TileProof
              photo={frames[i]}
              key={frames[i].id}
              data-photo={frames[i].id}
              data-print-source={i === current ? frames[i].id : undefined}
              className={i === current && i !== print.previous ? 'ar-skim' : undefined}
              hidden={i !== current && i !== print.previous}
              {...preview(frames[i], sizes)}
              onLoad={(e) => {
                if (i === 0 && i === current && i === print.previous && !history.state?.y)
                  e.currentTarget.setAttribute('data-negative', '')
                if (i === requested && i !== current) setPrint({ previous: current, current: i })
              }}
              onAnimationEnd={(e) => {
                if (e.animationName === 'ar-reveal') e.currentTarget.removeAttribute('data-negative')
              }}
              onError={() => {
                if (i === requested) setFrame(current)
              }}
              loading={i === current ? 'lazy' : 'eager'}
              decoding="async"
              alt=""
            />
          ))}
        {count > 1 && (
          <span className="ar-meter" aria-hidden>
            {frames.map((p, i) => (
              <i key={p.id} className={requested === i ? 'active' : ''} />
            ))}
          </span>
        )}
      </span>
      <span className="ar-date-info">
        <time dateTime={date}>{formatted(date)}</time>
        <span>{dayLabel(date)}</span>
        <small>{photos.length} 张</small>
        <ArrowRight size={17} />
      </span>
    </a>
  )
}

function Clock() {
  return (
    <svg
      className="ar-clock"
      viewBox="0 0 52 52"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      aria-hidden
    >
      <path pathLength="1" d="M36 9C23 1 7 11 6 26S21 50 34 44C54 34 45 5 26 7" />
      <path d="M25 11l.3 3M40 25l-3 .3M27 40l-.2-2.5M11 27l2.5-.2" />
      <path className="ar-hand" d="M26 26l7-12" />
      <path d="M26 26l-8-4" />
      <path className="ar-bell" d="M6 15Q0 7 12 3M40 5Q49 4 49 15M14 44l-3 5M38 43l5 5" />
    </svg>
  )
}

function MonthStrip({
  entries,
  filter,
  select,
}: {
  entries: Map<string, Photo>
  filter: string
  select: (period: string) => void
}) {
  const months = [...entries.keys()]
  const years = [...new Set(months.map((month) => month.slice(0, 4)))]
  const year = filter.slice(0, 4)
  const first = Math.max(0, Math.min(years.length - 3, years.indexOf(year) - 1))
  const strip = year ? months.filter((m) => m.startsWith(year)) : months.slice(0, 4)
  return (
    <div className="ar-period">
      <div className="ar-year-list" role="group" aria-label="按年份查看">
        {['', ...years.slice(first, first + 3)].map((y) => (
          <button key={y} aria-pressed={year === y} onClick={() => select(y)}>
            {y || '全部'}
            {year === y && (
              <svg viewBox="0 0 52 7" aria-hidden>
                <path
                  pathLength="1"
                  d="M2 5Q23 1 50 3L17 5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        ))}
        {years.length > 3 && (
          <label className="ar-year-select">
            <ChevronDown size={17} />
            <select aria-label="跳至年份" value={year} onChange={(e) => select(e.target.value)}>
              <option value="">全部年份</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y} 年
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div
        className="ar-month-strip"
        role="group"
        aria-label={year ? year + ' 年的拍摄月份' : '最近的拍摄月份'}
        style={{ gridTemplateColumns: 'repeat(' + Math.min(6, Math.max(4, strip.length)) + ', 1fr)' }}
      >
        {strip.map((month) => (
          <button
            key={month}
            aria-label={year ? monthText(month) : month.replace('-', '.')}
            aria-pressed={filter === month}
            onClick={() => select(month)}
          >
            <TileProof
              photo={entries.get(month)!}
              src={entries.get(month)!.thumb}
              data-photo={entries.get(month)!.id}
              alt=""
              loading="lazy"
            />
            <span>{year ? month.slice(5) + ' 月' : month.replace('-', '.')}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Calendar({
  marker,
  months,
  filter,
  month,
  groups,
  select,
  expanded,
  toggle,
}: {
  marker?: string
  months: string[]
  filter: string
  month: string
  groups: Map<string, Photo[]>
  select: (month: string) => void
  expanded?: boolean
  toggle: () => void
}) {
  const index = months.indexOf(month)
  return (
    <div className="ar-calendar">
      <div className="ar-switch">
        <button className="ar-expand" aria-label="展开或收起日历" aria-expanded={!!expanded} onClick={toggle}>
          <CalendarDays size={20} />
        </button>
        <label className="ar-month">
          {!expanded && filter.length !== 7 ? (
            <>
              <span className="ar-current">{monthText(month)}</span>
              <span className="ar-all">{filter ? filter + ' 年 · 全年' : '按月查找'}</span>
            </>
          ) : (
            monthText(month)
          )}{' '}
          <ChevronDown size={16} />
          <select value={filter} aria-label="按月份查找" onChange={(e) => select(e.target.value)}>
            <option value="">全部日期</option>
            {filter.length === 4 && <option value={filter}>{filter} 年 · 全年</option>}
            {months.map((key) => (
              <option value={key} key={key}>
                {monthText(key)}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={index + 1 >= months.length}
          aria-label="上一个有照片的月份"
          onClick={() => select(months[index + 1])}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          disabled={index < 1}
          aria-label="下一个有照片的月份"
          onClick={() => select(months[index - 1])}
        >
          <ChevronRight size={19} />
        </button>
      </div>
      <CalendarSheet {...{ month, months, groups, marker, expanded, select }} />
    </div>
  )
}

function DateIndex({ groups, dates }: { groups: Map<string, Photo[]>; dates: string[] }) {
  const { filter, limit, select, more, expanded, toggle } = useView(12)
  const entries = useMemo(() => {
    const byMonth = new Map<string, Photo>()
    for (const day of dates) {
      const key = day.slice(0, 7)
      if (!byMonth.has(key)) byMonth.set(key, dateCover(groups.get(day)!))
    }
    return byMonth
  }, [dates, groups])
  const months = [...entries.keys()]
  const active = months.some((m) => m.startsWith(filter)) ? filter : ''
  const { visible, marker } = markedDates(dates, active, history.state?.dateMarker)
  function choose(period: string) {
    rememberPeriod(period)
    select(period)
    window.scrollTo(0, 0)
  }
  if (!dates.length) return <Empty isDate />
  return (
    <section className="ar ar-dates">
      <TimeHead view="calendar" dates={dates}>
        <Clock key={active} />
      </TimeHead>
      <div className="ar-split">
        <aside className="ar-side">
          <MonthStrip entries={entries} filter={active} select={choose} />
          <Calendar
            marker={marker}
            months={months}
            filter={active}
            month={visible[0].slice(0, 7)}
            groups={groups}
            expanded={expanded}
            toggle={toggle}
            select={choose}
          />
          <div className="ar-filter">
            <span aria-live="polite">
              {active.length === 4 ? active + ' 年' : active ? monthText(active) : '全部日期'}　·　
              {visible.length} 个拍摄日
            </span>
            {active && (
              <button aria-label="查看全部日期" onClick={() => choose('')}>
                <X size={15} />
              </button>
            )}
          </div>
        </aside>
        <div>
          <div className="ar-stream" key={active}>
            {visible.slice(0, limit).map((day, i) => (
              <DatePreview
                marked={day === marker}
                key={day}
                date={day}
                photos={groups.get(day)!}
                wide={i % 3 === 0}
              />
            ))}
          </div>
          {visible.length > limit && <More load={more} />}
        </div>
      </div>
    </section>
  )
}

export function Archive({ photos, open, selection, reading }: Props) {
  const groups = useMemo(() => groupByDay(photos), [photos])
  const dates = useMemo(() => [...groups.keys()].sort().reverse(), [groups])
  const present = useContext(Presentation)
  if (!dates.length) return <Empty isDate />
  const day = groups.get(selection) ?? []
  const paired = reading === 'duet' && day.some((p) => p.category !== day[0].category)
  const content = !selection ? (
    <Orbit groups={groups} dates={dates} />
  ) : selection === 'calendar' ? (
    <DateIndex groups={groups} dates={dates} />
  ) : selection === 'year' ? (
    <Annual groups={groups} dates={dates} />
  ) : selection === 'train' ? (
    <Train groups={groups} dates={dates} open={open} />
  ) : paired ? (
    <LightTable key={selection} day={selection} groups={groups} dates={dates} open={open} />
  ) : (
    <Day key={selection} groups={groups} photos={day} open={open} selection={selection} dates={dates} />
  )
  // Remember which index the actual visit started in. A pasted URL still
  // has a plain, safe link back to the default album. Modified clicks open
  // standard links without changing this tab's selection or history.
  return (
    <div
      className="archive-visit"
      onClick={(e) => {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        const link = (e.target as Element).closest('a')
        const destination = link?.hash
        if (!link || !destination || !/^#\/dates\/\d{4}-\d\d-\d\d$/.test(destination)) return
        const origin = history.state?.dateParent || location.hash
        if (!isDateIndex(origin)) return
        e.preventDefault()
        const day = destination.slice(-10)
        const at = Number(link.dataset.sample)
        const calendar = link.classList.contains('ar-preview')
        const sample =
          (calendar || origin === '#/dates') &&
          origin === location.hash &&
          Number.isInteger(at) &&
          groups.get(day)?.[at]
            ? { day, at }
            : undefined
        if (origin === location.hash)
          history.replaceState({ ...history.state, diaryDay: day, diarySample: sample }, '')
        // A click on the preview follows the selected print. The separate date
        // link keeps its ordinary meaning and opens the entire day from the top.
        // Touch capture retargets the click to the whole link. Resolve
        // its actual hit on the picture separately from the date below.
        const frame = calendar && link.querySelector('.ar-frame')?.getBoundingClientRect()
        const fromPhoto = frame && (!e.detail || (e.clientY >= frame.top && e.clientY <= frame.bottom))
        const dayPick = link.classList.contains('dial-print') || fromPhoto ? sample?.at : undefined
        present(
          destination,
          { dateParent: origin, dateDepth: (history.state?.dateDepth || 0) + 1, dayPick },
          true,
          dayPick === undefined ? undefined : carrySample(link),
        )
      }}
    >
      {content}
    </div>
  )
}
