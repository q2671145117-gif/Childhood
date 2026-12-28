import { Proof } from './Proof'
import { memo, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Grid3X3, LayoutGrid, Play, Scan, ChevronDown } from 'lucide-react'
import { Back, Empty } from './archiveTools'
import type { GalleryProps, Photo } from './types'
import { dateCover, dayLabel, formatted } from './days'
import { PairLink } from './PairLink'
import { Season } from './Season'
import DaySheet, { type SheetHandle } from './DaySheet'
import { DayRuler } from './DayRuler'
import './day.css'

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
type Props = GalleryProps & { selection: string; dates: string[]; groups: Map<string, Photo[]> }
const categories = [
  ['', '全部'],
  ['teacher', '我的镜头'],
  ['kids', '小小摄影师'],
] as const
const Nearby = memo(function Nearby({
  date,
  photos,
  earlier = false,
}: {
  date: string
  photos: Photo[]
  earlier?: boolean
}) {
  const cover = dateCover(photos)
  return (
    <a
      href={'#/dates/' + date}
      aria-label={(earlier ? '上一辑，' : '下一辑，') + date + '，' + photos.length + ' 张'}
    >
      {earlier && <ChevronLeft size={18} />}
      <span className="day-postcard">
        <Proof photo={cover} src={cover.thumb} loading="lazy" decoding="async" alt="" />
      </span>
      <span>
        <small>
          {earlier ? '上一辑' : '下一辑'} · {photos.length} 张
        </small>
        <time dateTime={date}>{formatted(date)}</time>
      </span>
      {!earlier && <ChevronRight size={18} />}
    </a>
  )
})

export default function Day({ photos, open, selection, dates, groups }: Props) {
  const sheet = useRef<SheetHandle>(null)
  const [position, setPosition] = useState(0)
  const [source, choose] = useState<Photo['category'] | ''>(history.state?.dayCategory || '')
  const [compact, shrink] = useState(!!history.state?.dayCompact)
  const mixed = useMemo(() => photos.some((p) => p.category !== photos[0].category), [photos])
  const active = mixed && (source === 'teacher' || source === 'kids') ? source : ''
  const roll = useMemo(
    () => (active ? photos.filter((p) => p.category === active) : photos),
    [photos, active],
  )
  if (!photos.length) return <Empty detail isDate />
  const album = photos[0].album
  const caption = typeof album?.title === 'string' && album.title !== selection ? album.title.trim() : ''
  const story = typeof album?.story === 'string' ? album.story.trim() : ''
  const index = dates.indexOf(selection)
  const previous = dates[index + 1],
    next = dates[index - 1]
  const many = roll.length > 1
  const dense = roll.length > 4 && compact
  return (
    <section className="ar ar-detail">
      <div className="ar-bar">
        <Back isDate />
        {mixed && <PairLink date={selection} />}
        <nav className="ar-jump" aria-label="相邻拍摄日">
          {previous && (
            <a href={'#/dates/' + previous} aria-label={'上一辑，' + previous}>
              <ChevronLeft size={16} />
              上一辑
            </a>
          )}
          {next && (
            <a href={'#/dates/' + next} aria-label={'下一辑，' + next}>
              下一辑
              <ChevronRight size={16} />
            </a>
          )}
        </nav>
      </div>
      <header className="ar-day-head">
        <Season date={selection} />
        <h1>
          <time dateTime={selection}>{formatted(selection)}</time>
        </h1>
        <div>
          <span>{dayLabel(selection)}</span>
          <i aria-hidden />
          <span>{photos.length} 张照片</span>
          <em aria-hidden>{months[Number(selection.slice(5, 7)) - 1]}</em>
        </div>
      </header>
      {(caption || story) && (
        <div className="day-story">
          {caption && <h2>{caption}</h2>}
          {story && <p>{story}</p>}
        </div>
      )}
      <div className="day-tools">
        {mixed ? (
          <div className="day-scope" role="group" aria-label="按镜头筛选">
            {categories.map(([id, title]) => (
              <button
                key={id}
                aria-pressed={id === active}
                onClick={() => {
                  if (id === active) return
                  history.replaceState({ ...history.state, y: 0, dayCategory: id }, '')
                  choose(id)
                  window.scrollTo(0, 0)
                }}
              >
                {title}
              </button>
            ))}
          </div>
        ) : (
          <span className="day-by">{photos[0].category === 'teacher' ? '我的镜头' : '小小摄影师'}</span>
        )}
        {roll.length >= 12 && (
          <DayRuler key={active} photos={roll} position={position} jump={(i) => sheet.current?.jump(i)} />
        )}
        <button
          className="day-play"
          onClick={() => open(roll, 0, many ? 'play' : undefined)}
          title={many ? '放映这一天' : '查看原幅'}
          aria-label={many ? '放映这一天' : '查看原幅'}
        >
          {many ? <Play fill="currentColor" /> : <Scan />}
          <span>{many ? '放映这一天' : '查看原幅'}</span>
        </button>
        {roll.length > 4 && (
          <button
            className="day-density"
            aria-pressed={dense}
            aria-label="紧凑排列"
            title={dense ? '舒展排列' : '紧凑排列'}
            onClick={() => {
              history.replaceState({ ...history.state, dayCompact: !compact }, '')
              shrink(!compact)
            }}
          >
            {dense ? <LayoutGrid /> : <Grid3X3 />}
          </button>
        )}
      </div>
      <DaySheet key={active} ref={sheet} photos={roll} open={open} dense={dense} onPosition={setPosition} />
      {(previous || next || roll.length > 7) && (
        <div className="day-end">
          {previous ? <Nearby earlier date={previous} photos={groups.get(previous)!} /> : <span />}
          <button
            aria-label="回到这一天的开头"
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              })
            }
          >
            <ChevronDown size={18} />
          </button>
          {next ? <Nearby date={next} photos={groups.get(next)!} /> : <span />}
        </div>
      )}
    </section>
  )
}
