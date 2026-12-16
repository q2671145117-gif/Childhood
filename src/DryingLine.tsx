import { cue } from './cue'
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { CalendarDays, ChevronDown, Wind, Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { Sky, Weather } from './Sky'
import { GalleryPrint } from './GalleryPrint'
import { FrameSteps } from './ExhibitTools'
import { useTrack, clamp, mod, quiet } from './useTrack'
import './dryingLine.css'

const Peg = memo(function Peg() {
  return (
    <span className="peg" aria-hidden>
      <i />
    </span>
  )
})
function Paper({
  photo,
  active,
  near,
  style,
  inspect,
}: {
  photo: Photo
  active: boolean
  near: boolean
  style: CSSProperties
  inspect: () => void
}) {
  const automatic = /^\d{4}[-.]\d{2}[-.]\d{2}(\s*[·•]\s*\d+)?$/.test(photo.title.trim())
  const title = automatic ? photo.title.replaceAll('-', ' . ') : photo.title
  return (
    <button
      className="line-print"
      style={style}
      tabIndex={active ? 0 : -1}
      aria-current={active ? 'true' : undefined}
      aria-label={(active ? '查看原幅 ' : '移到中央 ') + title + ' ' + photo.child}
      onClick={inspect}
    >
      <span className="line-paper">
        <span className="line-image">
          <GalleryPrint
            photo={photo}
            sharp={active}
            anticipate={near}
            sizes="(max-width: 650px) 78vw, 36vw"
          />
          {active && <Scan strokeWidth={1.3} aria-hidden />}
        </span>
        <span className="line-legend">
          <span>{title}</span>
          {photo.child && <small>{photo.child}</small>}
        </span>
      </span>
      <Peg />
    </button>
  )
}
const DayPicker = memo(function DayPicker({
  photos,
  day,
  choose,
}: {
  photos: Photo[]
  day: string
  choose: (i: number) => void
}) {
  const dates = useMemo(() => {
    const map = new Map<string, number>()
    photos.forEach((p, i) => {
      if (!map.has(p.date)) map.set(p.date, i)
    })
    return [...map].sort((a, b) => b[0].localeCompare(a[0]))
  }, [photos])
  return (
    <label className="sun-date">
      <CalendarDays aria-hidden />
      <time dateTime={day}>{day.replaceAll('-', ' . ')}</time>
      {dates.length > 1 && (
        <>
          <ChevronDown aria-hidden size={14} />
          <select
            aria-label="按日期找照片"
            value={day}
            onChange={(e) => choose(dates.find((d) => d[0] === e.target.value)![1])}
          >
            {dates.map(([d]) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </>
      )}
    </label>
  )
})

export default function DryingLine({ photos, open }: GalleryProps) {
  const count = photos.length
  const stage = useRef<HTMLDivElement>(null)
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = stage.current!
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  const tall = h > w * 0.8
  const narrow = tall && w < 700
  const pictWidth = Math.min(w * (narrow ? 0.82 : tall ? 0.63 : w < 1060 ? 0.407 : 0.341), h * 0.8)
  const pitch = pictWidth * (narrow ? 0.746 : tall ? 0.87 : 1.066)
  const track = useTrack({
    count,
    initial: mod(history.state?.position || 0, count),
    distance: () => pitch,
    remember: (position) => history.replaceState({ ...history.state, position }, ''),
  })
  const { position, index, target, step, jump, gestures, dragging } = track
  const launch = useRef(-Infinity)
  function gust() {
    if (performance.now() - launch.current < 700 || count < 2) return
    launch.current = performance.now()
    cue('wind')
    step(Math.min(count - 1, 2 + Math.floor(Math.random() * 2)))
    if (quiet()) return
    const el = stage.current!
    el.querySelectorAll('.line-paper').forEach((paper, i) => {
      paper.animate(
        [
          { rotate: '0deg' },
          { rotate: '-9deg', offset: 0.27 },
          { rotate: '5deg', offset: 0.52 },
          { rotate: '-2deg', offset: 0.77 },
          { rotate: '0deg' },
        ],
        { duration: 1650, delay: i * 65, easing: 'ease-in-out' },
      )
    })
    el.querySelector('.fair-weather')?.animate(
      [
        { transform: 'translate(0,0)' },
        { transform: 'translate(8%,-2%)', offset: 0.56 },
        { transform: 'translate(0,0)' },
      ],
      { duration: 3500, easing: 'ease-in-out' },
    )
    el.querySelector('.gust-lines')?.animate(
      [
        { transform: 'translateX(-22%)', opacity: 0 },
        { opacity: 0.8, offset: 0.32 },
        { transform: 'translateX(45%)', opacity: 0 },
      ],
      { duration: 1450, easing: 'ease-in-out' },
    )
  }
  const prints = []
  const sag = Math.min(0.101 * h, (tall ? 0.047 : 0.071) * w)
  const hangingY = h * (tall ? 0.275 : 0.234)
  const rope = `M0 ${hangingY - sag} Q${w / 2} ${hangingY + sag} ${w} ${hangingY - sag}`
  const radius = pitch ? Math.min(6, Math.ceil(w / (2 * pitch) + 0.42)) : 0
  const middle = Math.round(position)
  for (let n = middle - radius; n <= middle + radius && w > 0; n++) {
    // With a very small selection never hang the same print twice.
    const d = n - position
    if (count <= 2 * radius && (d <= -count / 2 || d > count / 2)) continue
    const i = mod(n, count)
    const photo = photos[i]
    const f = (d * pitch) / w
    if (Math.abs(f) > 0.5 + (Math.max(pictWidth, pitch) * 0.8) / w && n !== target) continue
    const size = 1 / (1 + (tall ? 0.39 : 0.165) * d * d)
    const ratio = photo.width / photo.height
    const printWidth = Math.min(pictWidth, (h * 0.662) / (0.924 / ratio + 0.182)) * size
    const angle = (Math.atan((-8 * sag * f) / w) * 180) / Math.PI
    const pull = dragging ? Math.sin((target - position) * 2) * 7 : clamp(target - position, -1, 1) * -6
    const style = {
      width: printWidth,
      left: w * (0.5 + f),
      top: hangingY - sag * (2 * f) ** 2,
      transform: 'translateX(-50%) rotate(' + (angle + (i % 2 ? 1.4 : -1.5)) + 'deg)',
      zIndex: 100 - Math.round(Math.abs(d) * 12),
      '--pendulum': pull + 'deg',
      '--ratio': ratio,
      '--peg-turn': [-3, 5, -7, 3][i % 4] + 'deg',
      '--time': 6.1 + (i % 5) * 0.8 + 's',
      '--wait': (-i % 7) * 1.41 + 's',
    } as CSSProperties
    prints.push(
      <Paper
        key={n}
        near={Math.abs(d) < 1.18}
        photo={photo}
        style={style}
        active={n === target}
        inspect={() => (n === target ? open(photos, index) : jump(n))}
      />,
    )
  }
  const day = photos[index].date
  return (
    <>
      <Sky />
      <div
        className={'sun-line' + (dragging ? ' is-dragging' : '')}
        ref={stage}
        {...gestures}
        role="region"
        aria-label="晒照片，横向拖动或用左右方向键浏览"
      >
        <Weather />
        <svg className="twine" aria-hidden>
          <path d={rope} fill="none" stroke="#936a3b" strokeWidth="2.4" />
          <path d={rope} fill="none" stroke="#fee6b6" strokeDasharray="1.5 2.4" strokeWidth="1.3" />
        </svg>
        {prints}
        <svg className="gust-lines" aria-hidden viewBox="0 0 920 120" fill="none">
          <path
            d="M10 72C162 24 388 18 458 63S476 113 473 80S682 38 914 54M224 19Q309 6 385 25M604 75Q701 51 804 80"
            stroke="white"
            strokeLinecap="round"
            strokeWidth="2"
          />
        </svg>
      </div>
      <div className="fair-controls">
        <DayPicker photos={photos} day={day} choose={jump} />
        <FrameSteps index={index} count={count} step={step} jump={jump} />
        {count > 1 && (
          <button className="send-wind" onClick={gust}>
            <Wind size={22} strokeWidth={1.4} />
            吹一阵风
          </button>
        )}
      </div>
    </>
  )
}
