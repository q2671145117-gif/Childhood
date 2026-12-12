import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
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

type Props = GalleryProps & { selection: string }
type View = { filter: string; limit: number; expanded?: boolean }
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const dayLabel = (date: string) => '星期' + weekdays[new Date(date + 'T12:00:00').getDay()]
const formatted = (date: string) => date.replaceAll('-', ' . ')
const monthText = (date: string) => date.slice(0, 4) + ' 年 ' + date.slice(5, 7) + ' 月'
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
    select: (filter: string) => update({ ...view, filter, limit: size }),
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

function Back({ isDate = false }: { isDate?: boolean }) {
  return (
    <a className="ar-back" href={isDate ? '#/dates' : '#/growth'}>
      <ArrowLeft size={17} /> {isDate ? '时光相册' : '成长小册'}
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

function dateCover(photos: Photo[]) {
  const coverId = photos[0]?.album?.coverId
  return (
    photos.find((p) => p.id === coverId) ??
    photos.find((p) => p.width > p.height && p.category === 'teacher') ??
    photos.find((p) => p.width > p.height) ??
    photos[0]
  )
}

function DatePreview({ date, photos }: { date: string; photos: Photo[] }) {
  const [frame, setFrame] = useState(0)
  const frames = useMemo(() => {
    const cover = dateCover(photos)
    return [cover, ...photos.slice(0, 8).filter((p) => p !== cover)].slice(0, 8)
  }, [photos])
  const count = frames.length
  return (
    <a
      href={'#/dates/' + date}
      className="ar-preview"
      onPointerMove={(e) => {
        if (count === 1 || e.pointerType === 'touch') return
        const bounds = e.currentTarget.getBoundingClientRect()
        const x = (e.clientX - bounds.left) / bounds.width
        setFrame(Math.max(0, Math.min(count - 1, Math.floor(x * count))))
      }}
      onPointerLeave={() => setFrame(0)}
    >
      <span className="ar-frame">
        <img
          {...preview(frames[0], '(max-width: 740px) 88vw, 58vw')}
          data-photo={frames[0].id}
          alt=""
          loading="lazy"
        />
        {frame > 0 && frames[frame] && (
          <img
            key={frames[frame].id}
            data-photo={frames[frame].id}
            className="ar-skim"
            {...preview(frames[frame], '(max-width: 740px) 88vw, 58vw')}
            alt=""
          />
        )}
        {count > 1 && (
          <span className="ar-meter" aria-hidden>
            {frames.map((p, i) => (
              <i key={p.id} className={frame === i ? 'active' : ''} />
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
      <div className="ar-split">
        <aside className="ar-side">
          <p className="ar-kicker">Time archive</p>
          <h1>
            时光相册
            <Clock key={active} />
          </h1>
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
            {visible.slice(0, limit).map((day) => (
              <DatePreview key={day} date={day} photos={groups.get(day)!} />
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
  return selection ? (
    <Day
      key={selection}
      photos={groups.get(selection) ?? []}
      open={open}
      selection={selection}
      dates={dates}
    />
  ) : (
    <DateIndex groups={groups} dates={dates} />
  )
}

function summary(person: Person, photos: Photo[]) {
  if (photos.length) return photos.length + ' 张照片'
  return person.entries?.length ? person.entries.length + ' 则手记' : '成长寄语'
}

function bookYears(person: Person, photos: Photo[]) {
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
  const { limit, more, filter, select } = useView(24)
  const books = [...groups.values()].filter(({ person }) =>
    person.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  if (!groups.size) return <Empty />
  return (
    <section className="ar ar-shelf">
      <div className="ar-bar">
        <div>
          <p className="ar-kicker">Growing up</p>
          <h1>成长小册</h1>
        </div>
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

function Journal({ photos, open, person }: GalleryProps & { person: Person }) {
  const { filter, select, limit, more } = useView(16)
  const notes = person.entries ?? []
  const years = bookYears(person, photos)
  const active = years.includes(filter) ? filter : ''
  const moments = active ? photos.filter((p) => p.date.startsWith(active)) : photos
  // Written entries have their own dates; only photo indices belong in the viewer.
  const pages = [
    ...moments.map((photo, index) => ({ date: photo.date, photo, index })),
    ...notes.filter((n) => n.date.startsWith(active)).map((note, index) => ({ ...note, index })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  return (
    <section className="ar ar-journal">
      <div className="ar-split">
        <aside className="ar-side">
          <Back />
          <h1>{person.name}</h1>
          <p className="ar-total">{summary(person, photos)}</p>
          {years.length > 1 && (
            <div className="ar-chapters" aria-label="成长年份">
              {['', ...years].map((year) => (
                <button
                  key={year}
                  aria-pressed={active === year}
                  onClick={() => {
                    select(year)
                    window.scrollTo(0, 0)
                  }}
                >
                  {year || '全部'}
                </button>
              ))}
            </div>
          )}
        </aside>
        <div className="ar-pages" key={active}>
          {pages.slice(0, limit).map((page) => {
            if ('text' in page)
              return (
                <article key={'note-' + page.index}>
                  <time dateTime={page.date}>{formatted(page.date)}</time>
                  <p>{page.text}</p>
                </article>
              )
            const p = page.photo
            return (
              <article key={'photo-' + p.id}>
                <button onClick={() => open(moments, page.index)} aria-label={'查看原幅，' + p.title}>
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
              <article>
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

export function Growth({ photos, open, selection, people }: Props & { people?: Person[] }) {
  const groups = useMemo(() => growthBooks(photos, people), [photos, people])
  if (!selection) return <Shelf groups={groups} />
  const group = groups.get(selection)
  return group ? <Journal key={selection} {...group} open={open} /> : <Empty detail />
}
