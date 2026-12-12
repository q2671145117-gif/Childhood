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
import type { GalleryProps, Photo } from './types'
import './archive.css'

type Props = GalleryProps & { selection: string }
type View = { filter: string; limit: number; expanded?: boolean }
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const dayLabel = (date: string) => '星期' + weekdays[new Date(date + 'T12:00:00').getDay()]
const formatted = (date: string) => date.replaceAll('-', ' . ')
const monthText = (date: string) => date.slice(0, 4) + ' 年 ' + date.slice(5, 7) + ' 月'
const childRoute = (name: string) => '#/growth/' + encodeURIComponent(name)
// Bundled images are already web-sized. Uploaded originals may be several megabytes.
const previewUrl = (photo: Photo) => (photo.src.startsWith('blob:') ? photo.thumb : photo.src)

function groupBy(photos: Photo[], field: 'child' | 'date') {
  const groups = new Map<string, Photo[]>()
  for (const photo of photos) {
    const name = photo[field]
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

function DatePreview({ date, photos }: { date: string; photos: Photo[] }) {
  const [frame, setFrame] = useState(0)
  const frames = useMemo(() => {
    const cover =
      photos.find((p) => p.width > p.height && p.category === 'teacher') ??
      photos.find((p) => p.width > p.height) ??
      photos[0]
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
        <img src={previewUrl(frames[0])} alt="" loading="lazy" />
        {frame > 0 && frames[frame] && (
          <img key={frames[frame].id} className="ar-skim" src={previewUrl(frames[frame])} alt="" />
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
        <small>{photos.length} 张</small>
        <ArrowRight size={17} />
      </span>
    </a>
  )
}

function Calendar({
  months,
  filter,
  groups,
  select,
  expanded,
  toggle,
}: {
  months: string[]
  filter: string
  groups: Map<string, Photo[]>
  select: (month: string) => void
  expanded?: boolean
  toggle: () => void
}) {
  const month = filter || months[0]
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
          {!expanded && !filter ? (
            <>
              <span className="ar-current">{monthText(month)}</span>
              <span className="ar-all">全部月份</span>
            </>
          ) : (
            monthText(month)
          )}{' '}
          <ChevronDown size={16} />
          <select value={filter} aria-label="按月份查找" onChange={(e) => select(e.target.value)}>
            <option value="">全部日期</option>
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
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))]
  const month = months.includes(filter) ? filter : ''
  const visible = month ? dates.filter((d) => d.startsWith(month)) : dates
  if (!dates.length) return <Empty isDate />
  return (
    <section className="ar">
      <div className="ar-split">
        <aside className="ar-side">
          <p className="ar-kicker">Time archive</p>
          <h1>时光相册</h1>
          <Calendar
            months={months}
            filter={month}
            groups={groups}
            expanded={expanded}
            toggle={toggle}
            select={(next) => {
              select(next)
              window.scrollTo(0, 0)
            }}
          />
          <div className="ar-filter">
            {month ? (
              <button
                onClick={() => {
                  select('')
                  window.scrollTo(0, 0)
                }}
              >
                查看全部日期 <X size={13} />
              </button>
            ) : (
              <span>全部日期　·　{dates.length} 个拍摄日</span>
            )}
          </div>
        </aside>
        <div>
          <div className="ar-stream" key={month}>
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
              <img style={{ aspectRatio: ratio }} src={previewUrl(p)} alt={p.title} loading="lazy" />
            </button>
          )
        })}
      </div>
      {photos.length > limit && <More load={more} />}
    </section>
  )
}

export function Archive({ photos, open, selection }: Props) {
  const groups = useMemo(() => groupBy(photos, 'date'), [photos])
  const dates = [...groups.keys()].sort().reverse()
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

function Book({ name, photos }: { name: string; photos: Photo[] }) {
  const first = photos[0],
    last = photos[photos.length - 1]
  const portraits = [...photos].reverse().filter((p) => p.category === 'teacher')
  const cover = portraits.find((p) => p.height > p.width) ?? portraits[0] ?? last
  const inside = photos.find((p) => p !== cover)
  return (
    <a className="ar-book" href={childRoute(name)}>
      <span className="ar-binding" aria-hidden>
        <span className="ar-paper">{inside && <img loading="lazy" src={inside.thumb} alt="" />}</span>
        <span className="ar-cover">
          <img loading="lazy" src={previewUrl(cover)} alt="" />
        </span>
      </span>
      <span className="ar-book-title">{name}</span>
      <span className="ar-years">
        {first.date.slice(0, 4)}
        {first.date.slice(0, 4) !== last.date.slice(0, 4) && ' — ' + last.date.slice(0, 4)}　/　
        {photos.length} 张
      </span>
    </a>
  )
}

function Shelf({ groups }: { groups: Map<string, Photo[]> }) {
  const { limit, more, filter, select } = useView(24)
  const names = [...groups.keys()].filter((n) => n.toLowerCase().includes(filter.trim().toLowerCase()))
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
        {names.slice(0, limit).map((name) => (
          <Book key={name} name={name} photos={groups.get(name)!} />
        ))}
      </div>
      {!names.length && <p className="ar-missing">没有找到这本小册。</p>}
      {names.length > limit && <More load={more} />}
    </section>
  )
}

function Journal({ photos, open, selection }: Props) {
  const { filter, select, limit, more } = useView(16)
  const years = [...new Set(photos.map((p) => p.date.slice(0, 4)))]
  const active = years.includes(filter) ? filter : ''
  const moments = active ? photos.filter((p) => p.date.startsWith(active)) : photos
  if (!photos.length) return <Empty detail />
  return (
    <section className="ar ar-journal">
      <div className="ar-split">
        <aside className="ar-side">
          <Back />
          <h1>{selection}</h1>
          <p className="ar-total">{photos.length} 张照片</p>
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
          {moments.slice(0, limit).map((p, i) => (
            <article key={p.id}>
              <button onClick={() => open(moments, i)} aria-label={'查看原幅，' + p.title}>
                <img loading="lazy" src={previewUrl(p)} alt={p.title} width={p.width} height={p.height} />
              </button>
              <time dateTime={p.date}>{formatted(p.date)}</time>
              <h2>{p.title}</h2>
              {p.caption && <p>{p.caption}</p>}
            </article>
          ))}
          {moments.length > limit && <More load={more} />}
        </div>
      </div>
    </section>
  )
}

export function Growth({ photos, open, selection }: Props) {
  const groups = useMemo(
    () =>
      groupBy(
        [...photos].sort((a, b) => a.date.localeCompare(b.date)),
        'child',
      ),
    [photos],
  )
  return selection ? (
    <Journal key={selection} photos={groups.get(selection) ?? []} open={open} selection={selection} />
  ) : (
    <Shelf groups={groups} />
  )
}
