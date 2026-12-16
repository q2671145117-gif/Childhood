import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronDown, Grid3X3, LayoutGrid, Search, X } from 'lucide-react'
import { atHeight, contactLayout } from './contactLayout'
import { sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import { clamp, mod } from './useTrack'
import type { GalleryProps } from './types'
import './contact.css'

const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[.\s/-]+/g, '')
function save(fields: object) {
  if (!history.state?.light) history.replaceState({ ...history.state, ...fields }, '')
}

export default function Contact({ photos, open }: GalleryProps) {
  const [initial] = useState(() => photos[mod(history.state?.position || 0, photos.length)]?.id)
  const [focused, mark] = useState(initial)
  const [day, choose] = useState('')
  const [query, search] = useState('')
  const [dense, density] = useState(!!history.state?.sheetDense)
  const view = useRef<HTMLDivElement>(null)
  const [viewport, measure] = useState({ width: 0, height: 0 })
  const [scroll, shift] = useState(0)
  const anchor = useRef(initial)
  const wanted = useRef<number | null>(null)
  const { width, height } = viewport
  const narrow = width < 670
  const legend = dense ? 0 : narrow ? 32 : 43
  const gap = dense ? 4 : narrow ? 7 : 12
  const ideal = Math.min(
    width * (narrow ? (dense ? 0.207 : 0.355) : dense ? 0.102 : 0.19),
    Math.max(height * 0.69, 120),
  )
  const data = useMemo(
    () =>
      photos.map((p, index) => ({
        p,
        index,
        words: [p.title, p.child, p.caption, p.date].map(normalize).join(' '),
      })),
    [photos],
  )
  const days = useMemo(
    () =>
      Array.from(new Set(photos.map((p) => p.date)))
        .sort()
        .reverse(),
    [photos],
  )
  const filter = days.includes(day) ? day : ''
  const result = useMemo(() => {
    const q = normalize(query)
    const visible = data.filter(
      (item) => (!filter || item.p.date === filter) && (!q || item.words.includes(q)),
    )
    return { visible, list: visible.map((item) => item.p) }
  }, [data, filter, query])
  const { list, visible } = result
  const sheet = useMemo(
    () => contactLayout(list, width, ideal, gap, legend),
    [list, width, ideal, gap, legend],
  )
  const { rows } = sheet
  const start = atHeight(rows, scroll - height * 0.78)
  const end = atHeight(rows, scroll + height * 1.82) + 1
  const tab = visible.findIndex((o) => o.p.id === focused)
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
    if (!width) return
    const el = view.current!
    const index = list.findIndex((p) => p.id === anchor.current)
    const row = rows.find((r) => index >= r.start && index < r.end)
    el.scrollTop = row ? row.y + (row.height - height) / 2 : 0
    shift(el.scrollTop)
    anchor.current = ''
  }, [sheet])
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
          shift(area.scrollTop)
        })
    }
    area.addEventListener('scroll', scroll, { passive: true })
    return () => {
      area.removeEventListener('scroll', scroll)
      cancelAnimationFrame(frame)
    }
  }, [])
  function toggleDensity() {
    const row = rows[atHeight(rows, scroll + height / 2)]
    anchor.current = list[row && tab >= row.start && tab < row.end ? tab : row?.start]?.id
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
    if (target.y < scroll) el.scrollTop = target.y
    else if (target.y + target.height + legend > scroll + height)
      el.scrollTop = target.y + target.height + legend - height
    wanted.current = next
    shift(el.scrollTop)
    mark(list[next].id)
  }
  function inspect(i: number) {
    save({ position: visible[i].index })
    mark(list[i].id)
    open(list, i)
  }
  return (
    <div className="print-index">
      <div className="index-tools">
        <label className="sheet-date">
          <CalendarDays />
          <span>{filter ? filter.replaceAll('-', ' . ') : '全部日期'}</span>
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
        <span className="index-count" aria-live="polite">
          <b>{list.length}</b> 张
        </span>
        <label className="index-search">
          <Search />
          <input
            value={query}
            type="search"
            placeholder="找照片"
            aria-label="搜索照片"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button
          aria-label={dense ? '舒展排列' : '紧凑排列'}
          title={dense ? '舒展排列' : '紧凑排列'}
          onClick={toggleDensity}
        >
          {dense ? <LayoutGrid /> : <Grid3X3 />}
        </button>
      </div>
      <div className="index-viewport" ref={view} role="region" aria-label="全部作品">
        {!list.length && (
          <div className="index-empty">
            <p>没有找到相符的照片</p>
            <button
              onClick={() => {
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
                return (
                  <button
                    key={p.id}
                    data-place={i}
                    aria-label={'查看原幅 ' + p.title}
                    aria-current={focused === p.id || undefined}
                    tabIndex={i === entry ? 0 : -1}
                    title={p.title}
                    style={{ width: w }}
                    onClick={() => inspect(i)}
                    onKeyDown={(e) => move(e, i, start + n)}
                  >
                    <img
                      alt=""
                      draggable={false}
                      src={p.thumb}
                      decoding="async"
                      style={{ height: row.height }}
                    />
                    {!dense && (
                      <span>
                        <i>{ordinal(index + 1)}</i>
                        <span>{p.title}</span>
                      </span>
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
