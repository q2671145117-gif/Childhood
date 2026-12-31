import { cue } from './cue'
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { CalendarDays, ChevronDown, Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { Sky, Weather } from './Sky'
import { preparePaperGrain } from './paperGrain'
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

// Each folded corner has a sunlit face and a darker return. Keep the stem
// still when either the slow breeze or the visitor sets the blades moving.
const Pinwheel = memo(function Pinwheel() {
  return (
    <svg className="windmill" aria-hidden viewBox="0 0 52 62" fill="none">
      <path d="m25 25 3.3 34" stroke="#966c43" strokeWidth="2.8" strokeLinecap="round" />
      <path d="m24.7 25 3.1 34" stroke="#f0c282" strokeWidth="1.4" strokeLinecap="round" />
      <g transform="translate(26 25)">
        <g className="windmill-turn">
          <g className="windmill-blades">
            {[
              ['#f9bf41', '#d88720'],
              ['#83b9c9', '#437f9e'],
              ['#f88e67', '#d15c43'],
              ['#9db885', '#5f885b'],
            ].map(([front, fold], i) => (
              <g key={front} transform={`rotate(${90 * i})`}>
                <path d="M0 0 -17 -17H0Q4 -10 0 0Z" fill={front} />
                <path d="M0 0Q3 -10 0 -17C8 -14 10 -4 0 0Z" fill={fold} />
                <path d="M-16 -16.5 -.5 -16.5 -1 -4" stroke="#fffbe2" opacity=".55" />
              </g>
            ))}
          </g>
        </g>
        <circle r="3.3" fill="#fff8dc" stroke="#98562c" />
        <circle r="1.6" fill="#e9a331" />
      </g>
    </svg>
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
  const stamp = /^(\d{4})[-.](\d{2})[-.](\d{2})(?:\s*[·•]\s*(\d+))?$/.exec(photo.title.trim())
  return (
    <button
      className="line-print"
      style={style}
      tabIndex={active ? 0 : -1}
      aria-current={active ? 'true' : undefined}
      aria-label={(active ? '查看原幅 ' : '移到中央 ') + photo.title + ' ' + photo.child}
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
          {stamp ? (
            <time dateTime={stamp.slice(1, 4).join('-')}>
              <span>{stamp[1]} . </span>
              {stamp[2]} . {stamp[3]}
              {photo.child && stamp[4] && ' · ' + stamp[4]}
            </time>
          ) : (
            <span>{photo.title}</span>
          )}
          {photo.child ? (
            <small>{photo.child}</small>
          ) : (
            stamp?.[4] && <small className="print-edition">{stamp[4]}</small>
          )}
          <svg aria-hidden viewBox="0 0 122 10" preserveAspectRatio="none">
            <path d="M2 7Q38 1 115 3Q63 4 35 8" pathLength="1" />
          </svg>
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
  const fan = useRef<HTMLButtonElement>(null)
  const breeze = useRef(new Set<Animation>())
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = stage.current!
    const room = el.parentElement!
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let density = 0
    let resolution: MediaQueryList | undefined
    let clearGrain: (() => void) | undefined
    const rest = () => {
      room.toggleAttribute('data-resting', document.hidden)
      if (document.hidden || motion.matches) breeze.current.forEach((a) => a.cancel())
      const next = motion.matches ? 0 : window.devicePixelRatio || 1
      if (next === density || (document.hidden && !motion.matches)) return
      resolution?.removeEventListener('change', rest)
      clearGrain?.()
      density = next
      // Moving between displays may change density without resizing the stage.
      resolution = density ? matchMedia('(resolution: ' + density + 'dppx)') : undefined
      resolution?.addEventListener('change', rest)
      clearGrain = density ? preparePaperGrain(el, density) : undefined
    }
    rest()
    document.addEventListener('visibilitychange', rest)
    motion.addEventListener('change', rest)
    return () => {
      resolution?.removeEventListener('change', rest)
      clearGrain?.()
      observer.disconnect()
      document.removeEventListener('visibilitychange', rest)
      motion.removeEventListener('change', rest)
      room.removeAttribute('data-resting')
      breeze.current.forEach((a) => a.cancel())
    }
  }, [])
  const tall = h > w * 0.8
  const narrow = tall && w < 700
  const pictWidth = Math.min(w * (narrow ? 0.82 : tall ? 0.63 : w < 1060 ? 0.407 : 0.355), h * 0.84)
  const paperWidth = (n: number) => {
    const photo = photos[mod(n, count)]
    return Math.min(pictWidth, (h * (tall ? 0.66 : 0.69)) / (0.924 * (photo.height / photo.width) + 0.182))
  }
  // Use the two real paper widths between adjacent pegs. With three upright
  // photographs a fixed landscape pitch leaves almost half the sky empty.
  const clearance = narrow ? 0.76 : tall ? 0.88 : 1.065
  const minPitch = Math.min(w * (narrow ? 0.42 : tall ? 0.35 : 0.2), pictWidth * clearance)
  const pitch = (n: number) => Math.max(minPitch, ((paperWidth(n) + paperWidth(n + 1)) / 2) * clearance)
  const track = useTrack({
    count,
    initial: mod(history.state?.position || 0, count),
    distance: () => pitch(history.state?.position || 0),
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
    breeze.current.forEach((a) => a.cancel())
    const blow = (node: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      if (!node) return
      const animation = node.animate(frames, options)
      breeze.current.add(animation)
      animation.onfinish = animation.oncancel = () => breeze.current.delete(animation)
    }
    blow(
      fan.current?.querySelector('.windmill-blades') ?? null,
      [{ transform: 'rotate(0turn)' }, { transform: 'rotate(3turn)' }],
      {
        duration: 2100,
        easing: 'cubic-bezier(.14,.4,.24,1)',
      },
    )
    el.querySelectorAll('.line-paper').forEach((paper, i, papers) => {
      blow(
        paper,
        [
          { rotate: '0deg' },
          { rotate: '9deg', offset: 0.23 },
          { rotate: '-4deg', offset: 0.49 },
          { rotate: '2deg', offset: 0.75 },
          { rotate: '0deg' },
        ],
        { duration: 1650, delay: (papers.length - i - 1) * 64, easing: 'ease-in-out' },
      )
    })
    blow(
      el.querySelector('.fair-weather'),
      [
        { transform: 'translate(0,0)' },
        { transform: 'translate(-7%,-3%)', offset: 0.35 },
        { transform: 'translate(0,0)' },
      ],
      { duration: 3500, easing: 'ease-in-out' },
    )
    // Build the trajectories once per gust. Each print stays in front
    // of the flying seeds, even when a new photo joins the moving line.
    if (h > 230) {
      const keys = el.querySelectorAll('.kite-seeds > *')
      keys.forEach((key, i) => {
        const wing = i < 4
        const phase = i * 2.4
        const frames = Array.from({ length: 19 }, (_, n) => {
          const t = n / 18
          const a = phase + t * (7.7 + (i % 3))
          const x = w * (0.97 - 0.95 * t + 0.046 * Math.sin(a))
          const y = h * (0.09 + 0.13 * t * t + 0.058 * Math.cos(a) + 0.026 * Math.sin(a * 1.6))
          const tilt = 52 * Math.sin(a) + 14 * Math.cos(a * 1.7)
          const fold = wing ? 0.72 + 0.27 * Math.cos(a * 1.8) : 1
          return {
            transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scaleY(${fold.toFixed(2)})`,
            opacity: Math.min(1, 6 * t, 4 * (1 - t)) * (wing ? 0.95 : 0.82),
          }
        })
        blow(key, frames, {
          duration: 1810 + ((i * 217) % 740),
          delay: (i * 167) % 647,
          easing: 'cubic-bezier(.22,.2,.25,.95)',
        })
      })
    }
    el.querySelectorAll('.gust-lines path').forEach((path, i) =>
      blow(
        path,
        [
          { strokeDashoffset: 1, opacity: 0 },
          { opacity: 1, offset: 0.3 },
          { strokeDashoffset: -1, opacity: 0 },
        ],
        {
          duration: 1640 - i * 175,
          delay: i * 140,
          easing: 'cubic-bezier(.36,.15,.27,.96)',
        },
      ),
    )
  }
  const prints = []
  const slack = Math.min(0.101 * h, (tall ? 0.047 : 0.071) * w)
  // A passing photograph briefly lifts the centre. The cord and every peg
  // share the same quadratic, so the two ends stay fixed during a swipe.
  const anchor = h * (tall ? 0.275 : 0.234) - slack
  const sag = slack - Math.min(13, slack * 0.45) * Math.sin(Math.PI * position) ** 2
  const rope = `M0 ${anchor} Q${w / 2} ${anchor + 2 * sag} ${w} ${anchor}`
  const radius = minPitch ? Math.min(6, Math.ceil(w / (2 * minPitch) + 0.42)) : 0
  const middle = Math.round(position)
  const left = Math.floor(position)
  let offset = (left - position) * pitch(left)
  for (let n = middle - radius; n < left; n++) offset -= pitch(n)
  for (let n = middle - radius; n <= middle + radius && w > 0; n++) {
    const f = offset / w
    offset += pitch(n)
    // With a very small selection never hang the same print twice.
    const d = n - position
    if (count <= 2 * radius && (d <= -count / 2 || d > count / 2)) continue
    const i = mod(n, count)
    const photo = photos[i]
    const size = 1 / (1 + (tall ? 0.39 : 0.165) * d * d)
    const ratio = photo.width / photo.height
    const printWidth = paperWidth(n) * size
    if (Math.abs(f) > 0.5 + (printWidth * 0.8) / w && n !== target) continue
    const angle = (Math.atan((-8 * sag * f) / w) * 180) / Math.PI
    const pull = dragging ? Math.sin((target - position) * 2) * 7 : clamp(target - position, -1, 1) * -6
    const style = {
      width: printWidth,
      left: w * (0.5 + f),
      top: anchor + sag * (1 - (2 * f) ** 2),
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
        <svg className="gust-lines" aria-hidden viewBox="0 0 920 120" fill="none" preserveAspectRatio="none">
          <path pathLength="1" d="M917 70C769 35 587 18 503 53S495 119 489 74 322 11 3 82" />
          <path pathLength="1" d="M852 37Q781 14 675 20M377 79Q221 46 98 81" />
          <path pathLength="1" d="M718 82Q638 59 574 80M301 12Q199 13 127 33" />
        </svg>
      </div>
      <div className="fair-controls">
        <DayPicker photos={photos} day={day} choose={jump} />
        <FrameSteps index={index} count={count} step={step} jump={jump} />
        {count > 1 && (
          <button className="send-wind" ref={fan} onClick={gust}>
            <Pinwheel />
            吹一阵风
          </button>
        )}
      </div>
    </>
  )
}
