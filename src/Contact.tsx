import { Proof } from './Proof'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronDown, Grid3X3, LayoutGrid, Search, X } from 'lucide-react'
import { atHeight, contactLayout } from './contactLayout'
import { sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import { clamp, mod } from './useTrack'
import { indexPrints, searchPrints } from './photographSearch'
import type { GalleryProps, Photo } from './types'
import type { ReactNode, ComponentType } from 'react'
import './contact.css'

function save(fields: object) {
  if (!history.state?.light) history.replaceState({ ...history.state, ...fields }, '')
}

// Only annotate the visible window. The index decides which photographs match.
// Preserve the exhibited spelling, including full-width letters and punctuation.
const folded = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s./·\-—–]+/g, '')
function marked(line: string, words: string[], width: number) {
  if (!line) return
  const flat = folded(line)
  const ranges = words
    .map((word) => {
      const start = flat.indexOf(word)
      return { start, end: start + word.length }
    })
    .filter(({ start }) => start >= 0)
  if (!ranges.length) return
  const letters = Array.from(line)
  let offset = 0
  const lit = letters.map((letter) => {
    const start = offset
    offset += folded(letter).length
    return ranges.some((r) => r.start < offset && r.end > start)
  })
  // A long caption might mention the query only in its final sentence.
  const first = lit.indexOf(true)
  let from = first < width - 2 ? 0 : Math.max(0, first - Math.floor(width / 3))
  while (from > 0 && from < first && /[\s，、。！？]/.test(letters[from])) from++
  const parts: ReactNode[] = []
  if (from) parts.push('…')
  for (let start = from; start < letters.length;) {
    let end = start + 1
    while (end < letters.length && lit[end] === lit[start]) end++
    const text = letters.slice(start, end).join('')
    parts.push(lit[start] ? <mark key={start}>{text}</mark> : text)
    start = end
  }
  return parts
}

const Evidence = memo(function Evidence({
  id,
  photo: p,
  prefix,
  words,
  width,
}: {
  id: string
  photo: Photo
  prefix: string
  words: string[]
  width: number
}) {
  const title = marked(p.title, words, width - 2)
  const names = [
    ['摄影', p.photographerLabel],
    ['摄影', p.photographer?.name],
    ['创作', p.creator?.name],
    [p.category === 'kids' ? '摄影' : '出镜', p.child],
  ]
  const credit = names.find(([, name]) => name && words.some((word) => folded(name).includes(word)))
  const context = credit ? (
    <>
      {credit[0]} · {marked(credit[1]!, words, width - 3)}
    </>
  ) : (
    marked(p.caption, words, width * 2)
  )
  const date = p.date.replaceAll('-', '.')
  const sameDate = p.title.includes(p.date)
  return (
    <span className="contact-match">
      <span>
        <i>{prefix}</i>
        <span>{title ?? (sameDate && !context ? <mark>{p.title}</mark> : p.title)}</span>
      </span>
      <small id={id}>{context ?? (!sameDate && (title ? date : <mark>{date}</mark>))}</small>
    </span>
  )
})

type Scope = Photo['category'] | ''
type Bookmark = {
  path: string
  author?: string
  position: number
  query: string
  day: string
  category: Scope
  focus: string
  center: string
  top: number
  width: number
  height: number
  count: number
}
// Each browser entry can return to its own sheet. Only an opaque handle
// goes into history, never a search string, photograph or list of results.
const bookmarks = new Map<string, Bookmark>()
const above = -0.78
const below = 1.82
function visit() {
  const { sheetVisit, author, position = 0 } = history.state ?? {}
  const path = location.hash
  const old = bookmarks.get(sheetVisit)
  if (old?.path === path && old.author === author && old.position === position)
    return { key: sheetVisit as string, path, old }
  return { key: crypto.getRandomValues(new Uint32Array(2)).join('-'), path, old: undefined }
}
export type FinderTools = {
  query: string
  search: (s: string) => void
  category: Scope
  filter: (s: Scope) => void
  matches: Photo[]
  enter: () => void
  surprise: () => void
  count: ReactNode
}

// Updating a controlled select visits every option, even when its children
// are unchanged. Keep hundreds of dates out of the scrolling work.
const DateFilter = memo(function DateFilter({
  days,
  filter,
  choose,
}: {
  days: string[]
  filter: string
  choose: (day: string) => void
}) {
  return (
    <label className="sheet-date" data-filtered={!!filter || undefined}>
      <CalendarDays />
      <span key={filter}>{filter ? filter.replaceAll('-', ' . ') : '全部日期'}</span>
      <ChevronDown />
      <select aria-label="筛选拍摄日期" value={filter} onChange={(e) => choose(e.target.value)}>
        <option value="">全部日期</option>
        {days.map((d) => (
          <option value={d} key={d}>
            {d}
          </option>
        ))}
      </select>
    </label>
  )
})

export default function Contact({
  photos,
  open,
  finder,
}: GalleryProps & { finder?: ComponentType<FinderTools> }) {
  const [origin] = useState(visit)
  const [category, filterBy] = useState<Scope>(origin.old?.category ?? '')
  const [initial] = useState(() =>
    finder && history.state?.position == null
      ? ''
      : (photos[mod(history.state?.position || 0, photos.length || 1)]?.id ?? ''),
  )
  const [focused, mark] = useState(origin.old?.focus ?? initial)
  const [day, choose] = useState(origin.old?.day ?? '')
  const [query, search] = useState(origin.old?.query ?? '')
  const [dense, density] = useState(!!history.state?.sheetDense)
  const view = useRef<HTMLDivElement>(null)
  const [viewport, measure] = useState({ width: 0, height: 0 })
  const [offset, shift] = useState(0)
  const [anchor, pin] = useState(origin.old?.center ?? initial)
  const wanted = useRef<number | null>(null)
  const { width, height } = viewport
  const narrow = width < 670
  const words = useMemo(
    () =>
      query
        .normalize('NFKC')
        .split(/[\s,、]+/)
        .map(folded)
        .filter(Boolean),
    [query],
  )
  const evidence = !dense && words.length > 0
  const legend = dense ? 0 : evidence ? (narrow ? 64 : 78) : narrow ? 32 : 43
  const gap = dense ? 4 : narrow ? 7 : 12
  const data = useMemo(() => indexPrints(photos), [photos])
  const days = useMemo(
    () =>
      Array.from(new Set(photos.map((p) => p.date)))
        .sort()
        .reverse(),
    [photos],
  )
  const filter = days.includes(day) ? day : ''
  const result = useMemo(() => {
    const visible = searchPrints(data, query, filter, category)
    return { visible, list: visible.map((item) => item.p) }
  }, [data, filter, query, category])
  const { list, visible } = result
  const size = narrow ? (dense ? 0.207 : 0.355) : dense ? 0.102 : 0.19
  const roomy = evidence && list.length <= 3
  const ideal = Math.min(width * (roomy ? (narrow ? 0.5 : 0.28) : size), Math.max(height * 0.69, 120))
  const sheet = useMemo(
    () => contactLayout(list, width, ideal, gap, legend),
    [list, width, ideal, gap, legend],
  )
  const { rows } = sheet
  const [prior, align] = useState<{ list: Photo[]; rows: typeof rows; height: number; criteria: string }>()
  const criteria = JSON.stringify([query, filter, category])
  // Derive the new window before mounting images. A previous pixel offset
  // can point to hundreds of unrelated frames after a change of density.
  const reflow = prior?.rows !== rows || prior.height !== height
  let scroll = offset
  if (reflow && width && height) {
    let id = anchor
    if (!id && prior?.criteria === criteria && prior.rows.length && offset > 0) {
      const old = prior.rows[atHeight(prior.rows, offset + prior.height / 2)]
      id = prior.list[old.start]?.id
    }
    const index = id ? list.findIndex((p) => p.id === id) : -1
    const row = rows.find((r) => index >= r.start && index < r.end)
    const saved = prior ? undefined : origin.old
    if (saved && saved.width === width && saved.height === height && saved.count === list.length && row)
      scroll = saved.top
    else scroll = row ? Math.max(0, row.y + (row.height - height) / 2) : 0
  }
  // A visitor often starts typing straight away. Give the first sheet and
  // each new set of results one viewport plus a small margin. Expand the
  // ordinary look-ahead at the first gesture, or immediately on restoration.
  const [browsing, browse] = useState<string>()
  const opening = !scroll && browsing !== criteria
  const browseAhead = opening ? () => browse(criteria) : undefined
  const start = atHeight(rows, scroll + height * above)
  const end = atHeight(rows, scroll + height * (opening ? 1.12 : below)) + 1
  const tab = useMemo(() => visible.findIndex((o) => o.p.id === focused), [visible, focused])
  const entry =
    tab >= rows[start]?.start && tab < rows[end - 1]?.end ? tab : rows[atHeight(rows, scroll)]?.start
  useLayoutEffect(() => {
    const el = view.current!
    const resize = () => {
      const width = el.querySelector('.contact')!.getBoundingClientRect().width,
        height = el.clientHeight
      measure((v) => (v.width === width && v.height === height ? v : { width, height }))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!width || !height || !reflow) return
    const el = view.current!
    el.scrollTop = scroll
    align({ list, rows, height, criteria })
    shift(el.scrollTop)
    pin('')
  }, [sheet, height])
  useLayoutEffect(() => {
    if (location.hash === origin.path && history.state?.sheetVisit !== origin.key)
      save({ sheetVisit: origin.key })
  }, [origin])
  useLayoutEffect(() => {
    if (!width || !height || location.hash !== origin.path || history.state?.light) return
    const top = view.current!.scrollTop
    const centerRow = rows[atHeight(rows, top + height / 2)]
    const center = centerRow && (top > 0 || !focused) ? list[centerRow.start]?.id : ''
    bookmarks.delete(origin.key)
    bookmarks.set(origin.key, {
      path: origin.path,
      author: history.state?.author,
      position: history.state?.position ?? 0,
      query,
      day: filter,
      category,
      focus: focused,
      center: center || '',
      top,
      width,
      height,
      count: list.length,
    })
    if (bookmarks.size > 24) bookmarks.delete(bookmarks.keys().next().value!)
  }, [origin, query, filter, category, focused, rows, list, width, height, scroll])
  useLayoutEffect(() => {
    if (wanted.current === null) return
    const button = view.current?.querySelector<HTMLButtonElement>('[data-place="' + wanted.current + '"]')
    if (button) {
      button.focus({ preventScroll: true })
      wanted.current = null
    }
  })
  useEffect(() => {
    const area = view.current!
    let frame = 0
    const scroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          const top = area.scrollTop
          // Keep the exact return position, but update React only as a row
          // crosses the overscan, visible edges or centre used for reflow.
          const saved = bookmarks.get(origin.key)
          if (saved && !history.state?.light && location.hash === origin.path) saved.top = top
          shift((last) => {
            if (!last || !top) return top
            for (const edge of [above, 0, 0.5, 1, below]) {
              const y = height * edge
              if (atHeight(rows, last + y) !== atHeight(rows, top + y)) return top
            }
            return last
          })
        })
    }
    area.addEventListener('scroll', scroll, { passive: true })
    return () => {
      area.removeEventListener('scroll', scroll)
      cancelAnimationFrame(frame)
    }
  }, [origin, rows, height])
  function toggleDensity() {
    const row = rows[atHeight(rows, scroll + height / 2)]
    pin(list[row && tab >= row.start && tab < row.end ? tab : row?.start]?.id)
    save({ sheetDense: !dense })
    density(!dense)
  }
  function move(e: KeyboardEvent, i: number, rowIndex: number) {
    if (e.altKey || e.shiftKey || e.metaKey || e.ctrlKey) return
    let next = i
    const row = rows[rowIndex]
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = list.length - 1
    else if (e.key === 'ArrowLeft') next = i - 1
    else if (e.key === 'ArrowRight') next = i + 1
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const neighbor = rows[rowIndex + (e.key === 'ArrowUp' ? -1 : 1)]
      if (neighbor) next = Math.min(neighbor.end - 1, neighbor.start + i - row.start)
    } else return
    e.preventDefault()
    next = clamp(next, 0, list.length - 1)
    const target = rows.find((r) => next >= r.start && next < r.end)!
    const el = view.current!
    if (target.y < el.scrollTop) el.scrollTop = target.y
    else if (target.y + target.height + legend > el.scrollTop + height)
      el.scrollTop = target.y + target.height + legend - height
    wanted.current = next
    shift(el.scrollTop)
    mark(list[next].id)
  }
  function enter() {
    if (!list.length) return
    wanted.current = 0
    view.current!.scrollTop = 0
    shift(0)
    mark(list[0].id)
    view.current!.querySelector<HTMLButtonElement>('[data-place="0"]')?.focus({ preventScroll: true })
  }
  function inspect(i: number) {
    const bookmark = bookmarks.get(origin.key)
    if (bookmark) {
      bookmark.focus = list[i].id
      bookmark.position = visible[i].index
      bookmark.top = view.current!.scrollTop
    }
    save({ position: visible[i].index })
    mark(list[i].id)
    open(list, i)
  }
  function surprise() {
    if (!list.length) return
    // Keep the current search order in the viewer. Skip the last choice.
    const skip = list.length > 1 && tab >= 0
    const next = Math.floor(Math.random() * (list.length - Number(skip)))
    inspect(skip && next >= tab ? next + 1 : next)
  }
  const count = (
    <span className="index-count" aria-live="polite">
      <b key={list.length}>{list.length}</b> 张
    </span>
  )
  const Tools = finder
  return (
    <div className="print-index">
      <div className="index-tools">
        {Tools && (
          <Tools {...{ query, search, category, filter: filterBy, matches: list, count, enter, surprise }} />
        )}
        <DateFilter days={days} filter={filter} choose={choose} />
        {!finder && (
          <>
            {count}
            <label className="index-search">
              <Search />
              <input
                value={query}
                type="search"
                autoComplete="off"
                spellCheck={false}
                maxLength={120}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) enter()
                }}
                placeholder="找照片"
                aria-label="搜索照片"
                onChange={(e) => search(e.target.value)}
              />
            </label>
          </>
        )}{' '}
        <button
          aria-label={dense ? '舒展排列' : '紧凑排列'}
          title={dense ? '舒展排列' : '紧凑排列'}
          onClick={toggleDensity}
        >
          {dense ? <LayoutGrid /> : <Grid3X3 />}
        </button>
      </div>
      <div
        className="index-viewport"
        ref={view}
        role="region"
        aria-label="全部作品"
        onWheel={browseAhead}
        onTouchMove={browseAhead}
        onScroll={browseAhead}
      >
        {!list.length && (
          <div className="index-empty">
            <p>没有找到相符的照片</p>
            <button
              onClick={() => {
                filterBy('')
                choose('')
                search('')
              }}
            >
              <X size={15} />
              清除筛选
            </button>
          </div>
        )}
        <div
          className={'contact' + (dense ? ' dense' : '')}
          style={{ height: sheet.height, ...sceneStyle({ '--gap': gap + 'px', '--legend': legend + 'px' }) }}
        >
          {rows.slice(start, end).map((row, n) => (
            <div className="contact-line" key={row.start} style={{ top: row.y }}>
              {row.widths.map((w, k) => {
                const i = row.start + k
                const { p, index } = visible[i]
                const prefix = finder ? (p.category === 'kids' ? '童' : '师') : ordinal(index + 1)
                return (
                  <button
                    key={p.id}
                    data-place={i}
                    aria-label={'查看原幅 ' + (dense ? '' : prefix + ' ') + p.title}
                    aria-describedby={evidence ? 'contact-note-' + i : undefined}
                    aria-current={focused === p.id || undefined}
                    tabIndex={i === entry ? 0 : -1}
                    title={p.title}
                    data-caption={(finder && !/^\d{4}-\d{2}-\d{2} · \d+$/.test(p.title)) || undefined}
                    style={{ width: w }}
                    onClick={() => inspect(i)}
                    onKeyDown={(e) => move(e, i, start + n)}
                  >
                    <Proof
                      photo={p}
                      alt=""
                      draggable={false}
                      data-print-source={p.id}
                      src={p.thumb}
                      decoding="async"
                      fetchPriority={
                        i === entry
                          ? 'high'
                          : row.y + row.height < scroll || row.y > scroll + height
                            ? 'low'
                            : 'auto'
                      }
                      style={{ height: row.height }}
                    />
                    {evidence ? (
                      <Evidence
                        id={'contact-note-' + i}
                        photo={p}
                        prefix={prefix}
                        words={words}
                        width={Math.max(3, Math.floor(w / (narrow ? 13 : 16)))}
                      />
                    ) : (
                      !dense && (
                        <span>
                          <i>{prefix}</i> <span>{p.title}</span>
                        </span>
                      )
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
