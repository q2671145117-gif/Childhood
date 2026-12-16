import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Pause, Play, Scan } from 'lucide-react'
import { ExhibitSpace } from './ExhibitSpace'
import { GalleryPrint } from './GalleryPrint'
import { FrameSteps, ordinal } from './ExhibitTools'
import { sceneStyle } from './scene'
import { mod, useTrack, quiet, interrupted } from './useTrack'
import type { GalleryProps, Photo } from './types'
import './lightHall.css'

const Plaque = memo(function Plaque({ index, photo }: { index: number; photo: Photo }) {
  return (
    <span className="wall-label" aria-hidden>
      <b>{ordinal(index + 1)}</b> <time>{photo.date.replaceAll('-', ' . ')}</time>
    </span>
  )
})
const Print = memo(function Print({ photo, sharp }: { photo: Photo; sharp: boolean }) {
  return (
    <span className="oak-frame">
      <span className="mount">
        <GalleryPrint photo={photo} sharp={sharp} anticipate sizes="(orientation:portrait) 80vw, 50vw" />
        <Scan className="expand-frame" strokeWidth={1.3} />
      </span>
    </span>
  )
})

// The panels stand on a circle. A rotation moves the next photograph
// squarely into view while the returns, shadows and reflection travel with
// its wall. Only panels whose fronts can face the eye are mounted.
function HallPanel({
  photo,
  index,
  angle,
  active,
  choose,
  depth,
}: {
  photo?: Photo
  index: number
  angle: number
  depth: number
  active: boolean
  choose: () => void
}) {
  const ratio = photo ? photo.width / photo.height : 1
  const zIndex = 100 - Math.round(Math.abs(angle))
  const transform = 'translateZ(' + depth + 'px) rotateY(' + angle + 'deg) translateZ(var(--radius))'
  const style = { ...sceneStyle({ '--ratio': ratio }), zIndex, transform }
  return photo ? (
    <div className="hall-panel" style={style}>
      <button
        className="hung-print"
        aria-label={
          (active ? '查看原幅 ' : '走近 ') +
          photo.title +
          '，' +
          ordinal(index + 1) +
          ' ' +
          photo.date.replaceAll('-', ' . ')
        }
        tabIndex={active ? 0 : -1}
        onClick={choose}
        aria-current={active ? 'true' : undefined}
      >
        <Print photo={photo} sharp={active} />
        <Plaque index={index} photo={photo} />
      </button>
    </div>
  ) : null
}
function Salon({ photos, open, dark }: GalleryProps & { dark: boolean }) {
  const [playing, play] = useState(false)
  const [length, setLength] = useState({ w: 0, h: 0, top: 0, bottom: 0 })
  const room = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = room.current!,
      rail = foot.current!,
      head = el.previousElementSibling!
    const measure = () => {
      const { width: w, height: h, top: y } = el.getBoundingClientRect()
      const top = head.getBoundingClientRect().bottom - y
      const bottom = h - rail.offsetHeight
      setLength({ w, h, top, bottom })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(rail)
    observer.observe(head)
    measure()
    return () => observer.disconnect()
  }, [])
  const count = photos.length
  const { w, h, top, bottom } = length
  const pitch = w * (w / h < 0.8 ? 0.887 : w / h < 1.24 ? 0.738 : 0.612)
  const angle = w < h ? 34 : 47
  const gap = w * (w < h ? 0.027 : 0.056)
  const radius = ((pitch + gap) * 0.5) / Math.tan((angle * Math.PI) / 360)
  const track = useTrack({
    count,
    initial: mod(history.state?.position || 0, count),
    distance: () => pitch * 0.82,
    duration: 1190,
    onManual: () => play(false),
    remember: (position) => history.replaceState({ ...history.state, position }, ''),
  })
  const { position, index, target, step, jump, gestures, dragging } = track
  const current = photos[index]
  const dated = current.title.startsWith(current.date)
  const move = useRef(step)
  useLayoutEffect(() => {
    move.current = step
  })
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      if (!interrupted()) move.current(1, true)
    }, 6700)
    return () => clearInterval(timer)
  }, [playing])
  const roomHeight = bottom - top
  const eye = top + roomHeight * 0.45
  const floor = roomHeight * 0.515
  const travel = -(Math.sin(position * Math.PI) ** 2) * Math.min(w, h) * 0.066

  const focus = Math.max(w * 1.02, h * 0.85)
  const style = sceneStyle({
    '--eye': eye + 'px',
    '--depth': focus + 'px',
    '--panel': pitch + 'px',
    '--limit': Math.max(0, roomHeight * 0.72) + 'px',
    '--bottom': floor + 'px',
    '--radius': radius + 'px',
    '--light-end': top + 'px',
  })
  const panels = []
  const mid = Math.round(position)
  if (w > 0)
    for (let slot = mid - 1; slot <= mid + 1; slot++) {
      const d = slot - position
      const i = mod(slot, count)
      const visible = count >= 5 || (d > -count / 2 && d <= count / 2)
      panels.push(
        <HallPanel
          angle={d * angle}
          depth={travel - radius}
          key={slot}
          photo={visible ? photos[i] : undefined}
          index={i}
          active={slot === target}
          choose={() => {
            if (slot === target) {
              play(false)
              open(photos, index)
            } else jump(slot)
          }}
        />,
      )
    }
  function parallax(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || quiet() || dragging) return
    room.current?.style.setProperty('--pan', (e.clientX / w - 0.5) * 2 + '%')
    room.current?.style.setProperty('--rise', (e.clientY / h - 0.5) * 1.6 + '%')
  }
  return (
    <>
      <div
        ref={room}
        className={'hall' + (dragging ? ' walking' : '')}
        style={style}
        aria-label="光廊，拖动、滚动或用方向键移步"
        role="region"
        {...gestures}
        onPointerMove={(e) => {
          gestures.onPointerMove(e)
          parallax(e)
        }}
        onPointerLeave={() => {
          room.current?.style.removeProperty('--pan')
          room.current?.style.removeProperty('--rise')
        }}
      >
        <div className="hall-far" />
        <div className="hall-floor" />
        {w > 0 && (
          <ExhibitSpace space={{ w, h, eye, focus, floor, pitch, radius, travel, angle, position, dark }} />
        )}
        <div className="museum-glow" key={current.id} aria-hidden>
          <img alt="" src={current.thumb} />
        </div>
        <div className="hall-camera">{panels}</div>
        <div className="hall-atmosphere" />
      </div>
      <div ref={foot} className="hall-controls">
        <div className="hall-credit" key={current.id} aria-live={playing ? 'off' : 'polite'}>
          {!dated && <h2>{current.title}</h2>}
          <a href={'#/dates/' + current.date} aria-label={'查看拍摄日 ' + current.date}>
            <time dateTime={current.date}>{current.date.replaceAll('-', ' . ')}</time>
            <ArrowUpRight size={15} strokeWidth={1.25} />
          </a>
        </div>
        <FrameSteps index={index} count={count} step={step} jump={jump} />
        {count > 1 && (
          <button className="hall-tour" onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}
            {playing ? '停在这里' : '自动漫游'}
          </button>
        )}
      </div>
    </>
  )
}
export default memo(Salon)
