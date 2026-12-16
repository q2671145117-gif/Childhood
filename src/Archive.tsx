import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ScrollText,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react'
import type { GalleryProps, Person, Photo } from './types'
import { growthBooks, type BookGroup } from './cloud/catalog'
import './archive.css'
import Orbit from './Orbit'
import Annual from './Annual'
import { sceneStyle, Presentation, Scenes } from './scene'
import Album from './Album'
import { TimeHead } from './TimeHead'
import { weekdays, dayLabel, dateCover, formatted, monthText } from './days'
import { GrowthReel, Sprout } from './GrowthReel'

type Props = GalleryProps & { selection: string }
type View = { filter: string; limit: number; start?: number; expanded?: boolean }
const childRoute = (id: string) => '#/growth/' + encodeURIComponent(id)
// Bundled images are already web-sized. Uploaded originals may be several megabytes.
function preview(photo: Photo, sizes: string) {
  const srcSet = photo.metadata?.srcSet
  return {
    src: photo.src.startsWith('blob:') ? photo.thumb : photo.src,
    ...(typeof srcSet === 'string' && { srcSet, sizes }),
  }
}

function groupByDay(photos: Photo[]) {
  const groups = new Map<string, Photo[]>()
  for (const photo of photos) {
    const name = photo.date
    if (!name) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(photo)
  }
  return groups
}

// Keep the rendered length as well as the filter so the previous scroll position exists on Back.
function useView(size: number) {
  const hash = location.hash
  const initial = history.state?.archiveView
  const [view, setView] = useState<View>(() =>
    initial?.hash === hash ? initial : { filter: '', limit: size },
  )
  function update(next: View) {
    setView(next)
    if (hash === location.hash) history.replaceState({ ...history.state, archiveView: { ...next, hash } }, '')
  }
  return {
    ...view,
    select: (filter: string) => update({ ...view, filter, start: 0, limit: size }),
    earlier: () => update({ ...view, start: Math.max(0, (view.start || 0) - size) }),
    toggle: () => update({ ...view, expanded: !view.expanded }),
    more: () => update({ ...view, limit: view.limit + size }),
  }
}

function More({ load }: { load: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) load()
      },
      { rootMargin: '480px 0px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [load])
  return (
    <button ref={ref} className="ar-more" onClick={load}>
      继续浏览 <ChevronDown size={15} />
    </button>
  )
}

function Back({ isDate = false, compact = false }: { isDate?: boolean; compact?: boolean }) {
  const origin = isDate && history.state?.dateParent
  const back = ['#/dates', '#/dates/calendar', '#/dates/year'].includes(origin)
  return (
    <a
      className="ar-back"
      aria-label={isDate ? '回到时光相册' : '回到成长小册'}
      href={back ? origin : isDate ? '#/dates' : '#/growth'}
      onClick={(e) => {
        if (e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
        if (!isDate && history.state?.bookShelf) {
          e.preventDefault()
          history.back()
        } else if (back) {
          e.preventDefault()
          history.go(-history.state.dateDepth)
        }
      }}
    >
      <ArrowLeft size={compact ? 23 : 17} /> {!compact && (isDate ? '时光相册' : '成长小册')}
    </a>
  )
}

function Empty({ isDate, detail }: { isDate?: boolean; detail?: boolean }) {
  return (
    <section className="ar ar-empty">
      <h1>{isDate ? '暂无这一天的照片' : '还没有成长记录'}</h1>
      {detail ? (
        <Back isDate={isDate} />
      ) : (
        <a href="#/" className="ar-back">
          <ArrowLeft size={17} /> 回到首页
        </a>
      )}
    </section>
  )
}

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

type JournalInfo = Pick<Person, 'name' | 'wish' | 'letter' | 'entries'>
function summary(person: JournalInfo, photos: Photo[]) {
  if (photos.length) return photos.length + ' 张照片'
  return person.entries?.length ? person.entries.length + ' 则手记' : '成长寄语'
}

function bookYears(person: JournalInfo, photos: Photo[]) {
  return [...new Set([...photos, ...(person.entries ?? [])].map((p) => p.date.slice(0, 4)))].sort()
}

function Book({ person, photos }: BookGroup) {
  const years = bookYears(person, photos)
  const first = years[0]
  const last = years.at(-1)
  const portraits = [...photos].reverse().filter((p) => p.category === 'teacher')
  const cover =
    photos.find((p) => p.id === person.coverId) ??
    portraits.find((p) => p.height > p.width) ??
    portraits[0] ??
    photos.at(-1)
  const inside = photos.find((p) => p !== cover)
  return (
    <a className="ar-book" href={childRoute(person.id)}>
      <span className="ar-binding" aria-hidden>
        <span className="ar-paper">{inside && <img loading="lazy" src={inside.thumb} alt="" />}</span>
        <span className="ar-cover">
          {cover ? (
            <img loading="lazy" {...preview(cover, '(max-width: 740px) 42vw, 24vw')} alt="" />
          ) : (
            <span className="ar-book-title">{person.entries?.length ? '手记' : '寄语'}</span>
          )}
        </span>
      </span>
      <span className="ar-book-title">{person.name}</span>
      <span className="ar-years">
        {first && (first === last ? first : first + ' — ' + last) + '　/　'}
        {photos.length ? photos.length + ' 张' : summary(person, photos)}
      </span>
    </a>
  )
}

function Shelf({ groups }: { groups: Map<string, BookGroup> }) {
  const present = useContext(Presentation)
  const { limit, more, filter, select } = useView(24)
  const books = [...groups.values()].filter(({ person }) =>
    person.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <section
      className="ar ar-shelf"
      onClick={(e) => {
        const link = (e.target as HTMLElement).closest('a[href^="#/growth/"]') as HTMLAnchorElement | null
        if (!link || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        present(link.hash, { bookShelf: true }, true)
      }}
    >
      <div className="ar-bar">
        <div>
          <p className="ar-kicker">Growing up</p>
          <h1>
            成长小册
            <Sprout />
          </h1>
        </div>
        <div className="shelf-index">
          <a href="#/growth/all/album">
            <BookOpen size={18} strokeWidth={1.36} />
            时光合辑
          </a>
          <label className="ar-search">
            <Search size={18} />
            <input
              aria-label="查找小朋友"
              placeholder="查找小朋友"
              type="search"
              value={filter}
              onChange={(e) => select(e.target.value)}
            />
          </label>
        </div>
      </div>
      <div className="ar-books">
        {books.slice(0, limit).map((book) => (
          <Book key={book.person.id} {...book} />
        ))}
      </div>
      {!books.length && <p className="ar-missing">没有找到这本小册。</p>}
      {books.length > limit && <More load={more} />}
    </section>
  )
}

function Journal({
  photos,
  open,
  person,
  base,
  shared = false,
  shelf = true,
  roll,
}: GalleryProps & {
  person: JournalInfo
  base: string
  shared?: boolean
  shelf?: boolean
  roll: boolean
}) {
  const { filter, select, limit, more, start = 0, earlier } = useView(16)
  const pagesRef = useRef<HTMLDivElement>(null)
  // Enter a long roll at the same leaf without mounting every preceding photo.
  // Normal history restoration owns Back, reloading and closing the viewer.
  useLayoutEffect(() => {
    const anchor = history.state?.rollAnchor
    if (!roll || !anchor) return
    const id = requestAnimationFrame(() => {
      const el = pagesRef.current?.querySelector<HTMLElement>('[data-leaf="' + anchor + '"]')
      if (!el) return
      el.scrollIntoView({ block: 'start', behavior: 'instant' })
      history.replaceState({ ...history.state, rollAnchor: undefined }, '')
    })
    return () => cancelAnimationFrame(id)
  }, [roll])
  const notes = person.entries ?? []
  const years = bookYears(person, photos)
  const active = years.includes(filter) ? filter : ''
  const moments = active ? photos.filter((p) => p.date.startsWith(active)) : photos
  // Written entries have their own dates; only photo indices belong in the viewer.
  const pages = [
    ...moments.map((photo, index) => ({ date: photo.date, photo, index })),
    ...notes.filter((n) => n.date.startsWith(active)).map((note, index) => ({ ...note, index })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const photoRoll = shared ? '#/growth/all/diary' : base + '/journal'
  const finalPage = !active && (person.letter || person.wish)
  const all = finalPage ? [...pages, { date: '', heading: person.wish, text: person.letter || '' }] : pages
  function setYear(value: string) {
    history.replaceState({ ...history.state, bookPosition: 0 }, '')
    select(value)
    window.scrollTo(0, 0)
  }
  const modes = (
    <Scenes
      choices={[
        { path: base, icon: BookOpen, label: '翻阅' },
        { path: photoRoll, icon: ScrollText, label: '长卷' },
      ]}
      active={roll ? photoRoll : base}
      label="小册浏览方式"
      state={(hash) => {
        let page = history.state?.bookPosition ?? 0
        if (roll && pagesRef.current) {
          const middle = innerHeight * 0.5
          let near = Infinity
          for (const leaf of pagesRef.current.querySelectorAll<HTMLElement>('[data-leaf]')) {
            const { top, bottom } = leaf.getBoundingClientRect()
            // Retain the current leaf at the very end of a short roll,
            // where the last print cannot scroll as high as the centre.
            if (
              Number(leaf.dataset.leaf) === history.state?.bookPosition &&
              top <= innerHeight * 0.63 &&
              bottom >= innerHeight * 0.37
            ) {
              page = Number(leaf.dataset.leaf)
              break
            }
            const gap = Math.max(0, top - middle, middle - bottom)
            if (gap < near) {
              near = gap
              page = Number(leaf.dataset.leaf)
            }
          }
        }
        const first = page > 24 ? page - 6 : 0
        return {
          bookPosition: page,
          rollAnchor: roll ? 0 : page,
          archiveView: { hash, filter: active, start: first, limit: Math.max(16, page + 12) },
        }
      }}
    />
  )
  const projector = (
    <GrowthReel
      key={active}
      name={person.name}
      pages={pages}
      photos={moments}
      open={open}
      wish={!active ? person.wish : undefined}
      letter={!active ? person.letter : undefined}
    />
  )
  if (!roll && all.length)
    return (
      <Album
        name={person.name}
        pages={all}
        shared={shared}
        back={shelf && <Back compact />}
        years={years}
        year={active}
        select={setYear}
        modes={modes}
        projector={projector}
        photos={moments}
        open={open}
      />
    )
  return (
    <section className="ar ar-journal">
      <div className="ar-split">
        <aside className="ar-side">
          {shelf && <Back />}
          <div className="ar-journal-heading">
            <div>
              <h1>{person.name}</h1>
              <p className="ar-total">{shared ? photos.length + ' 个拍摄日' : summary(person, photos)}</p>
            </div>
            {projector}
          </div>
          {modes}
          {years.length > 1 && (
            <div className="ar-chapters" aria-label="成长年份">
              {['', ...years].map((year) => (
                <button key={year} aria-pressed={active === year} onClick={() => setYear(year)}>
                  {year || '全部'}
                </button>
              ))}
            </div>
          )}
        </aside>
        <div className="ar-pages" ref={pagesRef} key={active}>
          {start > 0 && (
            <button className="ar-more" onClick={earlier}>
              更早的记录
            </button>
          )}
          {pages.slice(start, limit).map((page, i) => {
            if ('text' in page)
              return (
                <article data-leaf={i + start} key={'note-' + page.index}>
                  <time dateTime={page.date}>{formatted(page.date)}</time>
                  <p>{page.text}</p>
                </article>
              )
            const p = page.photo
            return (
              <article data-leaf={i + start} key={'photo-' + p.id}>
                <button
                  style={sceneStyle({ '--page-aspect': p.width / p.height })}
                  onClick={() => open(moments, page.index)}
                  aria-label={'查看原幅，' + p.title}
                >
                  <img
                    loading="lazy"
                    {...preview(p, '(max-width: 740px) 88vw, 56vw')}
                    alt={p.title}
                    width={p.width}
                    height={p.height}
                  />
                </button>
                <time dateTime={p.date}>{formatted(p.date)}</time>
                <h2>{p.title}</h2>
                {p.caption && <p>{p.caption}</p>}
              </article>
            )
          })}
          {pages.length > limit ? (
            <More load={more} />
          ) : (
            !active &&
            (person.wish || person.letter) && (
              <article data-leaf={pages.length}>
                {person.wish && <h2>{person.wish}</h2>}
                {person.letter && <p>{person.letter}</p>}
              </article>
            )
          )}
        </div>
      </div>
    </section>
  )
}

// The shared book has only one published cover per day. It does not create
// an identity or imply that different photographs show the same subject.
function SharedJournal({ photos, open, roll, shelf }: GalleryProps & { roll: boolean; shelf: boolean }) {
  const days = groupByDay(photos.filter((p) => (!p.cloud || p.published) && !p.deleted && !p.homeOnly))
  const prints = Array.from(days.values(), dateCover).sort((a, b) => a.date.localeCompare(b.date))
  if (!prints.length) return <Empty />
  return (
    <Journal
      person={{ name: '时光合辑' }}
      base={shelf ? '#/growth/all/album' : '#/growth'}
      shared
      photos={prints}
      open={open}
      roll={roll}
      shelf={shelf}
    />
  )
}

export function Growth({
  photos,
  open,
  selection,
  people,
  reading,
}: Props & { people?: Person[]; reading?: string }) {
  const groups = useMemo(() => growthBooks(photos, people), [photos, people])
  if (!selection && groups.size) return <Shelf groups={groups} />
  if (!selection || (selection === 'all' && ['album', 'diary'].includes(reading || '')))
    return <SharedJournal photos={photos} open={open} shelf={!!groups.size} roll={reading === 'diary'} />
  const group = groups.get(selection)
  return group ? (
    <Journal
      key={selection}
      {...group}
      base={childRoute(selection)}
      open={open}
      roll={reading === 'journal'}
    />
  ) : (
    <Empty detail />
  )
}
