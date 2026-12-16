import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Grid3X3, LayoutGrid, Play, Scan, ChevronDown } from 'lucide-react'
import { Back, Empty } from './archiveTools'
import type { GalleryProps, Photo } from './types'
import { dayLabel, formatted } from './days'
import { PairLink } from './PairLink'
import { Season } from './Season'
import DaySheet from './DaySheet'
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
type Props = GalleryProps & { selection: string; dates: string[] }
const categories = [
  ['', '全部'],
  ['teacher', '我的镜头'],
  ['kids', '小小摄影师'],
] as const
export default function Day({ photos, open, selection, dates }: Props) {
  const [source, choose] = useState<Photo['category'] | ''>(history.state?.dayCategory || '')
  const [compact, shrink] = useState(!!history.state?.dayCompact)
  const mixed = photos.some((p) => p.category !== photos[0].category)
  const active = mixed ? source : ''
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
      <DaySheet key={active} photos={roll} open={open} dense={dense} />
      {roll.length > 7 && (
        <div className="day-end">
          {previous ? (
            <a href={'#/dates/' + previous}>
              <ChevronLeft size={18} />
              {formatted(previous)}
            </a>
          ) : (
            <span />
          )}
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
          {next ? (
            <a href={'#/dates/' + next}>
              {formatted(next)}
              <ChevronRight size={18} />
            </a>
          ) : (
            <span />
          )}
        </div>
      )}
    </section>
  )
}
