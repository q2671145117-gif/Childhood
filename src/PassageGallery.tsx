import { Proof } from './Proof'
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowUpRight, Play, Pause, Scan } from 'lucide-react'
import type { GalleryProps } from './types'
import { FrameSteps, ordinal } from './ExhibitTools'
import { GalleryPrint } from './GalleryPrint'
import { interrupted, mod, quiet, useTrack } from './useTrack'
import './passageGallery.css'

// A pair of receding arcs, measured in screen space. A continuous Catmull-Rom
// curve keeps each photograph on the same path while the eye travels forward.
const landscape = [
  [0, 0, 0.455, 0.74],
  [0.339, -0.128, 0.203, 0.36],
  [0.426, 0.161, 0.14, 0.24],
  [0.294, 0.353, 0.103, 0.156],
  [0.139, 0.421, 0.067, 0.093],
  [0, 0.433, 0.029, 0.055],
  [-0.09, 0.433, 0.02, 0.03],
]
const portrait = [
  [0, 0, 0.819, 0.49],
  [0.187, 0.329, 0.45, 0.164],
  [-0.198, 0.38, 0.216, 0.127],
  [-0.37, 0.236, 0.15, 0.089],
  [-0.414, 0.063, 0.085, 0.055],
  [-0.425, -0.02, 0.051, 0.033],
  [-0.42, -0.07, 0.023, 0.016],
]
function arc(stops: number[][], distance: number) {
  const i = Math.floor(distance),
    f = distance - i
  const here = stops[i],
    next = stops[i + 1]
  return here.map((v, k) => {
    const end = next[k],
      before = stops[i - 1]?.[k] ?? (k < 2 ? -end : end)
    const after = stops[i + 2]?.[k] ?? end
    return (
      v +
      0.5 *
        f *
        (end - before + f * (2 * before - 5 * v + 4 * end - after + f * (3 * (v - end) + after - before)))
    )
  })
}

const strands = [0, 7, -11, 22, -29]
const Trails = memo(function Trails({ vertical }: { vertical: boolean }) {
  return (
    <svg
      className="passage-strands"
      viewBox="0 0 1200 600"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden
    >
      {[0, 180].map((side) => (
        <g key={side} transform={`rotate(${side} 600 300)`}>
          {strands.map((j, i) => {
            const d = vertical
              ? `M 570 295 C 700 360 1240 ${422 + j} 916 506 S ${122 + j * 3} 536 97 380 Q 61 232 190 162`
              : `M 600 300 C 837 ${212 + j} ${1149 + j * 3} 111 1116 336 S 735 ${589 + j} 496 562 Q 175 525 0 610`
            return (
              <g key={j} opacity={i === 0 ? 0.73 : 0.28}>
                <path
                  d={d}
                  stroke="#ffe0a0"
                  strokeWidth={i === 0 ? 0.85 : 0.52}
                  vectorEffect="non-scaling-stroke"
                />
                {i < 3 && (
                  <path
                    className="passage-streak"
                    d={d}
                    pathLength="1"
                    strokeDasharray=".035 .965"
                    stroke="#ffedbb"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    style={{ animationDelay: -i * 2.13 + 's' }}
                  />
                )}
              </g>
            )
          })}
        </g>
      ))}
    </svg>
  )
})

function Currents({ photos, open }: GalleryProps) {
  const stage = useRef<HTMLDivElement>(null)
  const [{ w, h }, resize] = useState({ w: 0, h: 0 })
  const [playing, play] = useState(false)
  const vertical = w < h * 1.2
  const count = photos.length
  const { index, target, position, step, jump, gestures, dragging } = useTrack({
    count,
    initial: mod(history.state?.position || 0, count),
    distance: () => (vertical ? h * 0.34 : w * 0.33),
    duration: 960,
    vertical,
    onManual: () => play(false),
    remember: (position) => history.replaceState({ ...history.state, position }, ''),
  })
  const selected = photos[index]
  useLayoutEffect(() => {
    const node = stage.current!
    const measure = () => resize({ w: node.clientWidth, h: node.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!playing || count <= 1) return
    const timer = setInterval(() => {
      if (!interrupted()) step(1, true)
    }, 4800)
    return () => clearInterval(timer)
  }, [playing, step, count])
  // With a small filtered set, keep the departing edge in the DOM during
  // travel. Cross-fade its return on the far side, including the two-print case.
  const focus = count < 11 ? Math.floor(position) : Math.round(position)
  const blend = count > 1 && count < 11 ? position - focus : 0
  const length = Math.min(count, 11)
  const cards = []
  if (w && h)
    for (let n = 0; n < length + (blend ? 1 : 0); n++) {
      const offset = n - Math.floor((length - 1) / 2),
        at = focus + offset,
        k = mod(at, count),
        p = photos[k]
      const shift = at - position,
        distance = Math.abs(shift)
      const [x, y, bw, bh] = arc(vertical ? portrait : landscape, distance)
      const ratio = p.width / p.height
      const width = Math.min(bw * w, bh * h * ratio)
      const direction = Math.sign(shift),
        tilt = direction * Math.min(1, distance)
      const first = at === target
      const edge = n === 0 ? 1 - blend : n === length ? blend : 1
      const light = edge * Math.max(0, 1 - distance * 0.17) * Math.min(1, Math.max(0, 5.25 - distance))
      const twist = tilt * Math.min(1, distance * 0.75)
      const style = {
        width,
        pointerEvents: light < 0.07 ? 'none' : undefined,
        height: width / ratio,
        left: 50 + direction * x * 100 + '%',
        top: 50 + direction * y * 100 + '%',
        zIndex: Math.round(100 - 12 * distance),
        '--shine': light,
        '--roll': Math.min(4, distance) * 2 + 's',
        transform: `translate(-50%,-50%) perspective(${Math.max(w, h) * 0.81}px) rotateZ(${twist * (vertical ? 5 : -4)}deg) rotateY(${-tilt * (vertical ? 11 : 21)}deg) rotateX(${twist * (vertical ? 16 : 6)}deg)`,
      } as CSSProperties
      cards.push(
        <button
          key={at}
          style={style}
          className="passage-print"
          tabIndex={first ? 0 : -1}
          aria-current={first ? 'true' : undefined}
          aria-label={first ? '查看原幅 ' + p.title : '前往第 ' + (k + 1) + ' 张 · ' + p.title}
          onClick={() => {
            play(false)
            if (first) open(photos, index)
            else jump(at)
          }}
        >
          <span className="passage-mount">
            <span className="passage-glass">
              <GalleryPrint
                photo={p}
                sharp={first}
                anticipate={Math.abs(at - target) === 1}
                sizes="(orientation: portrait) 82vw,46vw"
              />
              {first && <Scan size={23} strokeWidth={1.25} />}
            </span>
            <i aria-hidden>{ordinal(k + 1)}</i>
          </span>
        </button>,
      )
    }
  return (
    <>
      <div className="passage-sky" aria-hidden="true">
        <Proof photo={selected} alt="" src={selected.thumb} key={selected.thumb} />
        {Array.from({ length: 54 }, (_, i) => (
          <i
            key={i}
            style={{
              left: mod(i * 71.48, 100) + '%',
              top: mod(i * 37.73, 100) + '%',
              animationDelay: -i * 2.18 + 's',
              animationDuration: 9 + mod(i, 7) + 's',
            }}
          />
        ))}
      </div>
      <div
        className="passage-stage"
        ref={stage}
        data-axis={vertical ? 'y' : 'x'}
        role="region"
        aria-label={
          vertical ? '穿行，上下滑动换片，轻点中央查看原幅' : '穿行，拖动、滚轮或方向键换片，点击中央查看原幅'
        }
        {...gestures}
        onPointerMove={(e) => {
          gestures.onPointerMove(e)
          if (dragging && e.buttons && !e.currentTarget.hasPointerCapture(e.pointerId) && e.isPrimary)
            e.currentTarget.setPointerCapture(e.pointerId)
          if (dragging || quiet() || e.pointerType !== 'mouse') return
          const r = e.currentTarget.getBoundingClientRect()
          e.currentTarget.style.setProperty('--drift-x', ((e.clientX - r.x) / w - 0.5) * -21 + 'px')
          e.currentTarget.style.setProperty('--drift-y', ((e.clientY - r.y) / h - 0.5) * -17 + 'px')
        }}
        onPointerLeave={(e) => {
          e.currentTarget.style.removeProperty('--drift-x')
          e.currentTarget.style.removeProperty('--drift-y')
        }}
      >
        <Trails vertical={vertical} />
        <div className="passage-lens">{cards}</div>
      </div>
      <div className="passage-foot" data-alone={count === 1 || undefined}>
        <div className="passage-caption" aria-live={playing ? 'off' : 'polite'} key={selected.id}>
          {!selected.title.startsWith(selected.date) && <h2>{selected.title}</h2>}
          <a href={'#/dates/' + selected.date}>
            {selected.date.replaceAll('-', ' . ')} <ArrowUpRight size={14} />
          </a>
        </div>
        <FrameSteps count={count} index={index} jump={jump} step={step} />
        {count > 1 && (
          <button className="passage-play" onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}
            {playing ? '停在这里' : '自动穿行'}
          </button>
        )}
      </div>
    </>
  )
}
export default memo(Currents)
