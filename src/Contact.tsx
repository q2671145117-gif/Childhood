import { bookmarks, sheetKey, followsScreenLink, rememberSheet, type Scope } from './sheetVisits'
import { TileProof } from './ProofLoss'
import IndexRuler from './IndexRuler'
import { pick, PickStrip, useRanks } from './PickStrip'
import { usePickRange } from './usePickRange'
import { Star } from './Star'
import {
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { ArrowRight, CalendarDays, ChevronDown, Grid3X3, LayoutGrid, Search, X } from 'lucide-react'
import { atHeight, contactLayout, sheetWindow } from './contactLayout'
import { canPrefetch } from './network'
import { Presentation, sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import { clamp, mod, interrupted } from './useTrack'
import { indexPrints, searchPrints, subjectsInPrint } from './photographSearch'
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
  photo: p,
  prefix,
  words,
  width,
}: {
  photo: Photo
  prefix: string
  words: string[]
  width: number
}) {
  const title = marked(p.title, words, width - 2)
  const cast = subjectsInPrint(p).filter((name) => words.some((word) => folded(name).includes(word)))
  const names = [
    ['摄影', p.photographerLabel],
    ['摄影', p.photographer?.name],
    ['创作', p.creator?.name],
    ['出镜', cast.join('、')],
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
        <i>{prefix}</i> <span>{title ?? (sameDate && !context ? <mark>{p.title}</mark> : p.title)}</span>
      </span>
      <small>{context ?? (!sameDate && (title ? date : <mark>{date}</mark>))}</small>
    </span>
  )
})

function visit() {
  const { sheetVisit, author, position = 0 } = history.state ?? {}
  const path = location.hash
  const old = bookmarks.get(sheetVisit)
  if (old?.path === path && old.author === author && old.position === position)
    return { key: sheetVisit as string, path, old }
  return {
    key: sheetKey(),
    path,
    old: undefined,
    // A different photographer gets a new sheet, but the tray is shared.
    keepPicking: old?.path === path && old.author !== author && old.picking,
  }
}
export type FinderTools = {
  query: string
  search: (s: string) => void
  category: Scope
  filter: (s: Scope) => void
  matches: Photo[]
  current: number
  drawn: boolean
  enter: (place?: number) => void
  surprise: () => void
  count: ReactNode
}

// Only inspect the wider set after a scoped search comes up empty. Prefer
// keeping the exact day, then the photographer group, then the words alone.
function widerSearch(data: ReturnType<typeof indexPrints>, query: string, date: string, category: Scope) {
  const matches = searchPrints(data, query)
  if (!matches.length) return
  if (category) {
    const count = date ? matches.filter(({ p }) => p.date === date).length : matches.length
    if (count) return { date, category: '' as Scope, label: '全部分类', count }
  }
  const count = category ? matches.filter(({ p }) => p.category === category).length : matches.length
  if (count) return { date: '', category, label: '全部日期', count }
  return { date: '', category: '' as Scope, label: '全部作品', count: matches.length }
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
  // A date can disappear on a catalogue refresh. Only display dates in
  // the current public set, and let the visitor choose a wider search.
  const unavailable = !!filter && !days.includes(filter)
  const value = unavailable ? 'unavailable' : filter
  return (
    <label className="sheet-date" data-filtered={!!filter || undefined}>
      <CalendarDays />
      <span key={value}>
        {unavailable ? '日期不可用' : filter ? filter.replaceAll('-', ' . ') : '全部日期'}
      </span>
      <ChevronDown />
      <select aria-label="筛选拍摄日期" value={value} onChange={(e) => choose(e.target.value)}>
        <option value="">全部日期</option>
        {unavailable && (
          <option value="unavailable" disabled>
            日期不可用
          </option>
        )}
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
  const [picking, choosePrints] = useState(
    () => origin.old?.picking ?? (origin.keepPicking || origin.path === '#/find/pick'),
  )
  const present = useContext(Presentation)
  useEffect(() => {
    if (!picking) return
    const enter = (event: MouseEvent) => {
      if (!followsScreenLink(event, origin.path)) return
      event.preventDefault()
      present('#/screening', { fromPick: origin.key }, true)
    }
    // Picks can come from many different searches. Return to the last
    // previewed print only if it is already in sight on this sheet.
    const resume = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      const area = view.current
      const image = area?.querySelector(
        'button[aria-pressed="true"] img[data-print-source="' + CSS.escape(id) + '"]',
      )
      if (!area || !image || location.hash !== origin.path) return
      const frame = image.getBoundingClientRect()
      const box = area.getBoundingClientRect()
      if (frame.bottom <= box.top || frame.top >= box.bottom) return
      mark(id)
      image.closest('button')?.focus({ preventScroll: true })
    }
    document.addEventListener('click', enter, true)
    window.addEventListener('pick-return', resume)
    return () => {
      document.removeEventListener('click', enter, true)
      window.removeEventListener('pick-return', resume)
    }
  }, [picking, origin, present])
  const pickKey = useRef<HTMLButtonElement>(null)
  const ranks = useRanks(picking)
  const [category, filterBy] = useState<Scope>(origin.old?.category ?? '')
  const [initial] = useState(() =>
    finder && history.state?.position == null
      ? ''
      : (photos[mod(history.state?.position || 0, photos.length || 1)]?.id ?? ''),
  )
  const [focused, mark] = useState(origin.old?.focus ?? initial)
  const [drawn, draw] = useState('')
  const [filter, choose] = useState(origin.old?.day ?? '')
  const [query, search] = useState(origin.old?.query ?? '')
  const [dense, density] = useState(!!history.state?.sheetDense)
  const view = useRef<HTMLDivElement>(null)
  const [viewport, measure] = useState({ width: 0, height: 0, typeSize: 12 })
  const [position, shift] = useState({ top: 0, start: 0, end: 0, limited: false })
  const offset = position.top
  const [anchor, pin] = useState(origin.old?.center ?? initial)
  const wanted = useRef<number | null>(null)
  const { width, height, typeSize } = viewport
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
  // The grid is virtualised; a larger browser font needs real space in
  // its row model as well as in the labels. Finder titles can take two
  // lines, and a match may have a second pair of lines under the title.
  const textHeight = finder ? 2.3 : 1.6
  const legend = dense
    ? 0
    : evidence
      ? Math.max(narrow ? 64 : 78, Math.ceil((textHeight + 2.4) * typeSize) + 7)
      : Math.max(narrow ? 32 : 43, Math.ceil(textHeight * typeSize) + 4)
  const gap = dense ? 4 : narrow ? 7 : 12
  const data = useMemo(() => indexPrints(photos), [photos])
  const days = useMemo(
    () =>
      Array.from(new Set(photos.map((p) => p.date)))
        .sort()
        .reverse(),
    [photos],
  )
  const result = useMemo(() => {
    const visible = searchPrints(data, query, filter, category)
    const wider =
      finder && !visible.length && (filter || category)
        ? widerSearch(data, query, filter, category)
        : undefined
    return { visible, list: visible.map((item) => item.p), wider }
  }, [data, filter, query, category, finder])
  const { list, visible, wider } = result
  const range = usePickRange(list, ranks, () => enter(cursor ?? 0))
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
    if (
      saved &&
      saved.width === width &&
      saved.height === height &&
      saved.legend === legend &&
      saved.count === list.length &&
      row
    )
      scroll = saved.top
    else scroll = row ? Math.max(0, row.y + (row.height - height) / 2) : 0
  }
  // A visitor often starts typing straight away. Give the first sheet and
  // each new set of results one viewport plus a small margin. Expand the
  // ordinary look-ahead at the first gesture, or immediately on restoration.
  const limited = !canPrefetch()
  const [browsing, browse] = useState<string>()
  const opening = !limited && !scroll && browsing !== criteria
  const browseAhead = opening ? () => browse(criteria) : undefined
  // Never carry the previous direction across a reflow, keyboard jump or
  // bookmark. In particular, a new result list can reuse the same offset.
  function land(top: number) {
    return { top, limited, ...sheetWindow(rows, top, height, legend, limited ? { delta: 0 } : undefined) }
  }
  const viewportRows = reflow || position.limited !== limited ? land(scroll) : position
  const start = viewportRows.start
  const end = opening ? atHeight(rows, height * 1.12) + 1 : viewportRows.end
  const tab = useMemo(() => visible.findIndex((o) => o.p.id === focused), [visible, focused])
  const entry =
    tab >= rows[start]?.start && tab < rows[end - 1]?.end ? tab : rows[atHeight(rows, scroll)]?.start
  useLayoutEffect(() => {
    const el = view.current!
    const ruler = el.querySelector<HTMLElement>('.sheet-type-size')!
    const resize = () => {
      const width = el.querySelector('.contact')!.getBoundingClientRect().width,
        height = el.clientHeight,
        typeSize = Math.max(12, ruler.offsetHeight)
      measure((v) =>
        v.width === width && v.height === height && v.typeSize === typeSize ? v : { width, height, typeSize },
      )
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    observer.observe(ruler)
    resize()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!width || !height || !reflow) return
    const el = view.current!
    el.scrollTop = scroll
    align({ list, rows, height, criteria })
    shift(land(el.scrollTop))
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
    rememberSheet(origin.key, {
      path: origin.path,
      author: history.state?.author,
      position: history.state?.position ?? 0,
      query,
      day: filter,
      picking,
      dense,
      category,
      focus: focused,
      center: center || '',
      top,
      width,
      height,
      legend,
      count: list.length,
    })
  }, [origin, query, filter, category, focused, rows, list, width, height, scroll, picking, dense])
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
    let previous = area.scrollTop
    let frame = 0
    const scroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          const top = area.scrollTop
          // React can skip several frames within one row. Only the most
          // recent frame describes how fast the reader is moving now.
          const delta = top - previous
          previous = top
          // Keep the exact return position, but update React only as a row
          // crosses the overscan, visible edges or centre used for reflow.
          const saved = bookmarks.get(origin.key)
          if (saved && !history.state?.light && location.hash === origin.path) saved.top = top
          shift((last) => {
            if (last.top === top) return last
            const movement = limited ? { delta, previous: last.limited ? last : undefined } : undefined
            const next = { top, limited, ...sheetWindow(rows, top, height, legend, movement) }
            if (!last.top || !top || last.start !== next.start || last.end !== next.end) return next
            for (const edge of [0, 0.5, 1]) {
              const y = height * edge
              if (atHeight(rows, last.top + y) !== atHeight(rows, top + y)) return next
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
  }, [origin, rows, height, legend, limited])
  function toggleDensity() {
    const row = rows[atHeight(rows, scroll + height / 2)]
    pin(list[row && tab >= row.start && tab < row.end ? tab : row?.start]?.id)
    save({ sheetDense: !dense })
    density(!dense)
  }
  function move(e: KeyboardEvent, i: number, rowIndex: number) {
    if (e.altKey || e.shiftKey || e.metaKey || e.ctrlKey) return
    if (e.key.toLowerCase() === 's' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (!e.repeat) {
        choosePrints(true)
        mark(list[i].id)
        if (!range.select(i, false, true)) pick(list[i].id, e.currentTarget as HTMLButtonElement)
      }
      return
    }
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
    shift(land(el.scrollTop))
    mark(list[next].id)
  }
  function enter(place = 0, focus = true) {
    const row = rows.find((r) => place >= r.start && place < r.end)
    if (!row) return
    const el = view.current!
    el.scrollTop = place ? row.y + (row.height + legend - height) / 2 : 0
    shift(land(el.scrollTop))
    mark(list[place].id)
    if (!focus) {
      wanted.current = null
      return
    }
    const button = el.querySelector<HTMLButtonElement>('[data-place="' + place + '"]')
    wanted.current = button ? null : place
    button?.focus({ preventScroll: true })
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
    const place = skip && next >= tab ? next + 1 : next
    draw(list[place].id)
    inspect(place)
  }
  const count = (
    <span className="index-count" aria-live="polite">
      <b key={list.length}>{list.length}</b> 张
    </span>
  )
  const Tools = finder
  const center = rows[atHeight(rows, scroll + height / 2)]
  const visibleFocus =
    tab >= rows[atHeight(rows, scroll)]?.start && tab < rows[atHeight(rows, scroll + height)]?.end
  const cursor = visibleFocus
    ? tab
    : scroll <= 1
      ? 0
      : scroll + height >= sheet.height
        ? list.length - 1
        : center?.start
  return (
    <div
      className="print-index"
      data-picking={picking || undefined}
      onKeyDown={(e) => {
        if (
          !picking ||
          e.key !== 'Escape' ||
          e.defaultPrevented ||
          e.nativeEvent.isComposing ||
          interrupted()
        )
          return
        if (e.target instanceof HTMLInputElement && e.target.value) return
        e.preventDefault()
        if (range.bar) return range.close()
        choosePrints(false)
        pickKey.current?.focus({ preventScroll: true })
      }}
    >
      <div className="index-tools">
        {Tools && (
          <Tools
            {...{ query, search, category, filter: filterBy, matches: list, count, enter, surprise }}
            current={tab}
            drawn={list[tab]?.id === drawn}
          />
        )}
        <div className="sheet-options">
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
          )}
          <div className="sheet-switches">
            <button
              className="pick-key"
              type="button"
              ref={pickKey}
              aria-pressed={picking}
              title={picking ? '结束选片，保留已选照片' : '连续选择照片加入放映室'}
              onClick={() => choosePrints(!picking)}
            >
              <Star lit={picking} />
              {picking ? '完成' : '选片'}
            </button>
            <button
              aria-label={dense ? '舒展排列' : '紧凑排列'}
              title={dense ? '舒展排列' : '紧凑排列'}
              onClick={toggleDensity}
            >
              {dense ? <LayoutGrid /> : <Grid3X3 />}
            </button>
          </div>
        </div>
      </div>
      {height >= (picking ? 100 : 132) && sheet.height > height * 1.9 && list.length > 1 && (
        <IndexRuler photos={list} position={cursor} height={height} jump={enter} />
      )}
      <div
        className="index-viewport"
        ref={view}
        role="region"
        aria-label="全部作品"
        onWheel={browseAhead}
        onTouchMove={browseAhead}
        onScroll={browseAhead}
      >
        <span className="sheet-type-size" aria-hidden>
          一
        </span>
        {!list.length && (
          <div className="index-empty">
            <p>没有找到相符的照片</p>
            <div className="index-actions">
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
              {wider && (
                <button
                  className="finder-widen"
                  onClick={() => {
                    wanted.current = 0
                    mark('')
                    choose(wider.date)
                    filterBy(wider.category)
                  }}
                >
                  <span>
                    在{wider.label}找 · {wider.count} 张
                  </span>
                  <ArrowRight size={16} aria-hidden />
                </button>
              )}
            </div>
          </div>
        )}
        <div
          onPointerLeave={range.hover ? () => range.hover?.(undefined) : undefined}
          className={'contact' + (dense ? ' dense' : '')}
          style={{ height: sheet.height, ...sceneStyle({ '--gap': gap + 'px', '--legend': legend + 'px' }) }}
        >
          {rows.slice(start, end).map((row, n) => (
            <div className="contact-line" key={row.start} style={{ top: row.y }}>
              {row.widths.map((w, k) => {
                const i = row.start + k
                const { p, index } = visible[i]
                const rank = ranks?.get(p.id)
                const prefix = finder ? (p.category === 'kids' ? '童' : '师') : ordinal(index + 1)
                return (
                  <button
                    key={p.id}
                    data-place={i}
                    data-range={range.boundary(i)}
                    data-kid={(finder && p.category === 'kids') || undefined}
                    onPointerEnter={
                      range.hover
                        ? (e) => {
                            if (e.pointerType === 'mouse') range.hover?.(i)
                          }
                        : undefined
                    }
                    aria-pressed={picking ? !!rank : undefined}
                    aria-keyshortcuts="S"
                    aria-current={focused === p.id || undefined}
                    tabIndex={i === entry ? 0 : -1}
                    title={p.title}
                    data-caption={(finder && !/^\d{4}-\d{2}-\d{2} · \d+$/.test(p.title)) || undefined}
                    style={{ width: w }}
                    onClick={(e) => {
                      if (!picking) return inspect(i)
                      mark(p.id)
                      if (!range.select(i, e.shiftKey, !e.detail)) pick(p.id, e.currentTarget)
                    }}
                    onKeyDown={(e) => move(e, i, start + n)}
                  >
                    <TileProof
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
                    <span className="nonvisual">{picking ? '选片 ' : '查看原幅 '}</span>
                    {picking && (
                      <em className="pick-rank" data-long={(rank && rank >= 1000) || undefined}>
                        {rank}
                      </em>
                    )}
                    {dense && <span className="nonvisual">{p.title}</span>}
                    {evidence ? (
                      <Evidence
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
      {picking && (range.bar ?? <PickStrip open={open} range={range.launcher} undo={range.undo} />)}
    </div>
  )
}
