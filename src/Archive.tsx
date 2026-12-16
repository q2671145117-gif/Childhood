import { useContext, useMemo, useState, useRef } from 'react'
import { ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { Presentation } from './scene'
import { Orbit, Annual } from './rooms'
import { Back, Empty, More, groupByDay, preview, useView } from './archiveTools'
import { TimeHead } from './TimeHead'
import { weekdays, dayLabel, dateCover, formatted, monthText } from './days'
type Props = GalleryProps & { selection: string }
function DatePreview({ date, photos, wide }: { date: string; photos: Photo[]; wide: boolean }) {
  const [frame, setFrame] = useState(0)
  const [print, setPrint] = useState({ previous: 0, current: 0 })
  const touch = useRef<{ x: number; y: number; id: number } | null>(null)
  const dragged = useRef(false)
  const frames = useMemo(() => {
    const cover = dateCover(photos)
    return [cover, ...photos.slice(0, 8).filter((p) => p !== cover)].slice(0, 8)
  }, [photos])
  const count = frames.length
  const sizes =
    '(max-width: 740px) 88vw, (max-width: 920px) 58vw, (max-height: 500px) 58vw, ' + (wide ? '58vw' : '27vw')
  const current = print.current < count ? print.current : 0
  const requested = frame < count ? frame : 0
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
      onPointerDown={(e) => {
        dragged.current = false
        touch.current = null
        if (e.pointerType !== 'touch' || !e.isPrimary || count === 1) return
        touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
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
        if (Math.abs(dx) > Math.max(22, Math.abs(dy) * 1.4))
          request((requested + count + (dx < 0 ? 1 : -1)) % count)
      }}
      onClick={(e) => {
        if (dragged.current && e.detail) e.preventDefault()
      }}
      onPointerMove={(e) => {
        if (count === 1 || e.pointerType === 'touch') return
        const bounds = e.currentTarget.getBoundingClientRect()
        const x = (e.clientX - bounds.left) / bounds.width
        request(Math.max(0, Math.min(count - 1, Math.floor(x * count))))
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') request(0)
      }}
    >
      <span className="ar-frame">
        {layers.map((i) => (
          <img
            key={frames[i].id}
            data-photo={frames[i].id}
            className={i === current && i !== print.previous ? 'ar-skim' : undefined}
            hidden={i !== current && i !== print.previous}
            {...preview(frames[i], sizes)}
            onLoad={() => {
              if (i === requested && i !== current) setPrint({ previous: current, current: i })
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
            aria-label={monthText(month)}
            aria-pressed={filter === month}
            onClick={() => select(month)}
          >
            <img src={entries.get(month)!.thumb} data-photo={entries.get(month)!.id} alt="" loading="lazy" />
            <span>{year ? Number(month.slice(5)) + '月' : month.replace('-', '.')}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Calendar({
  months,
  filter,
  month,
  groups,
  select,
  expanded,
  toggle,
}: {
  months: string[]
  filter: string
  month: string
  groups: Map<string, Photo[]>
  select: (month: string) => void
  expanded?: boolean
  toggle: () => void
}) {
  const index = months.indexOf(month)
  const [year, number] = month.split('-').map(Number)
  const start = new Date(year, number - 1, 1).getDay()
  const length = new Date(year, number, 0).getDate()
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
      <div className={'ar-days' + (expanded ? ' ar-expanded' : '')}>
        {weekdays.map((day) => (
          <small key={day}>{day}</small>
        ))}
        {Array.from({ length: start }, (_, i) => (
          <span key={'blank' + i} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = month + '-' + String(i + 1).padStart(2, '0')
          const count = groups.get(date)?.length
          return count ? (
            <a key={date} href={'#/dates/' + date} aria-label={date + '，' + count + ' 张照片'}>
              {i + 1}
            </a>
          ) : (
            <span key={date}>{i + 1}</span>
          )
        })}
      </div>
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
  const visible = active ? dates.filter((d) => d.startsWith(active)) : dates
  function choose(period: string) {
    select(period)
    window.scrollTo(0, 0)
  }
  if (!dates.length) return <Empty isDate />
  return (
    <section className="ar ar-dates">
      <TimeHead view="calendar">
        <Clock key={active} />
      </TimeHead>
      <div className="ar-split">
        <aside className="ar-side">
          <MonthStrip entries={entries} filter={active} select={choose} />
          <Calendar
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
              <DatePreview key={day} date={day} photos={groups.get(day)!} wide={i % 3 === 0} />
            ))}
          </div>
          {visible.length > limit && <More load={more} />}
        </div>
      </div>
    </section>
  )
}

function Day({ photos, open, selection, dates }: Props & { dates: string[] }) {
  const { limit, more } = useView(36)
  if (!photos.length) return <Empty detail isDate />
  const album = photos[0]?.album
  const index = dates.indexOf(selection)
  const previous = dates[index + 1],
    next = dates[index - 1]
  return (
    <section className="ar ar-detail">
      <div className="ar-bar">
        <Back isDate />
        <nav className="ar-jump" aria-label="相邻拍摄日">
          {previous && (
            <a href={'#/dates/' + previous}>
              <ChevronLeft size={16} /> 上一辑
            </a>
          )}
          {next && (
            <a href={'#/dates/' + next}>
              下一辑 <ChevronRight size={16} />
            </a>
          )}
        </nav>
      </div>
      <header className="ar-day-head">
        <h1>{formatted(selection)}</h1>
        {typeof album?.title === 'string' && album.title && album.title !== selection && <p>{album.title}</p>}
        {typeof album?.story === 'string' && album.story && <p>{album.story}</p>}
        <p>
          {dayLabel(selection)}　·　{photos.length} 张照片
        </p>
      </header>
      <div className="ar-contact">
        {photos.slice(0, limit).map((p, i) => {
          const ratio = p.width / p.height || 1
          return (
            <button
              key={p.id}
              style={{ flexGrow: ratio, flexBasis: ratio * 290 }}
              onClick={() => open(photos, i)}
              aria-label={'查看原幅，' + p.title}
            >
              <img
                style={{ aspectRatio: ratio }}
                {...preview(p, '(max-width: 740px) 88vw, 42vw')}
                alt={p.title}
                loading="lazy"
              />
            </button>
          )
        })}
      </div>
      {photos.length > limit && <More load={more} />}
    </section>
  )
}

export function Archive({ photos, open, selection }: Props) {
  const groups = useMemo(() => groupByDay(photos), [photos])
  const dates = useMemo(() => [...groups.keys()].sort().reverse(), [groups])
  const present = useContext(Presentation)
  if (!dates.length) return <Empty isDate />
  const content = !selection ? (
    <Orbit groups={groups} dates={dates} />
  ) : selection === 'calendar' ? (
    <DateIndex groups={groups} dates={dates} />
  ) : selection === 'year' ? (
    <Annual groups={groups} dates={dates} />
  ) : (
    <Day
      key={selection}
      photos={groups.get(selection) ?? []}
      open={open}
      selection={selection}
      dates={dates}
    />
  )
  // Remember which index the actual visit started in. A pasted URL still
  // has a plain, safe link back to the default album. Modified clicks open
  // standard links without changing this tab's selection or history.
  return (
    <div
      className="archive-visit"
      onClick={(e) => {
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        const destination = (e.target as Element).closest('a')?.hash
        if (!destination || !/^#\/dates\/\d{4}-\d\d-\d\d$/.test(destination)) return
        const origin = history.state?.dateParent || location.hash
        if (!['#/dates', '#/dates/calendar', '#/dates/year'].includes(origin)) return
        e.preventDefault()
        present(destination, { dateParent: origin, dateDepth: (history.state?.dateDepth || 0) + 1 }, true)
      }}
    >
      {content}
    </div>
  )
}
