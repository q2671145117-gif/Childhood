import { useLayoutEffect, useRef, type PointerEvent } from 'react'

type Props = { video: HTMLVideoElement; duration: number; choose: (time: number) => void }
const tau = Math.PI * 2

// A jog wheel for the unused space to the left of a portrait film.
// Use relative turns (including crossings of 12 o'clock). A short move
// through the spindle follows the finger horizontally instead.
export function FilmJog({ video, duration, choose }: Props) {
  const wheel = useRef<HTMLDivElement>(null)
  const spool = useRef<HTMLSpanElement>(null)
  const counter = useRef<HTMLTimeElement>(null)
  const moving = useRef<
    undefined | { id: number; x: number; y: number; cx: number; cy: number; travel: number; t: number }
  >(undefined)
  const seconds = duration / Math.ceil(duration / 3)
  const refresh = useRef(0)
  const show = (t: number, turn = true) => {
    const pos = Math.max(0, Math.min(t, duration))
    if (turn) spool.current!.style.transform = 'rotate(' + pos / seconds + 'turn)'
    const clock = counter.current!
    const stamp = '00:' + pos.toFixed(1).padStart(4, '0')
    if (clock.textContent !== stamp) {
      clock.textContent = stamp
      wheel.current!.setAttribute('aria-valuenow', String(+pos.toFixed(3)))
      wheel.current!.setAttribute('aria-valuetext', pos.toFixed(1) + ' 秒')
    }
  }
  useLayoutEffect(() => {
    let frame = 0
    const reduce = matchMedia('(prefers-reduced-motion:reduce)')
    const tick = () => {
      if (document.hidden || moving.current) return
      show(video.currentTime, !reduce.matches || video.paused || video.seeking)
    }
    const spin = () => {
      frame = 0
      tick()
      if (!document.hidden && !video.paused && !reduce.matches && video.requestVideoFrameCallback) {
        frame = video.requestVideoFrameCallback(spin)
      }
    }
    const sync = () => {
      if (frame) video.cancelVideoFrameCallback(frame)
      if (document.hidden) moving.current = undefined
      spin()
    }
    const events = ['playing', 'pause', 'seeked']
    events.forEach((e) => video.addEventListener(e, sync))
    video.addEventListener('timeupdate', tick)
    document.addEventListener('visibilitychange', sync)
    reduce.addEventListener('change', sync)
    sync()
    return () => {
      cancelAnimationFrame(refresh.current)
      if (frame) video.cancelVideoFrameCallback(frame)
      events.forEach((e) => video.removeEventListener(e, sync))
      video.removeEventListener('timeupdate', tick)
      document.removeEventListener('visibilitychange', sync)
      reduce.removeEventListener('change', sync)
    }
  }, [duration, seconds, video])
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const t = video.currentTime
    moving.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      t,
      travel: 0,
    }
    choose(t)
    show(t)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const p = moving.current
    if (!p || p.id !== e.pointerId) return
    const x = p.x - p.cx,
      y = p.y - p.cy,
      dx = e.clientX - p.x,
      dy = e.clientY - p.y
    const a = x * x + y * y
    const radians = a < 400 ? dx / 48 : Math.atan2(x * dy - y * dx, a + x * dx + y * dy)
    p.travel += Math.hypot(dx, dy)
    p.x = e.clientX
    p.y = e.clientY
    p.t = Math.max(0, Math.min(duration, p.t + (Math.min(1, Math.max(-1, radians)) * seconds) / tau))
    show(p.t)
    if (!refresh.current)
      refresh.current = requestAnimationFrame(() => {
        refresh.current = 0
        if (moving.current === p) choose(p.t)
      })
  }
  const finish = (e: PointerEvent<HTMLDivElement>) => {
    const p = moving.current
    if (!p || p.id !== e.pointerId) return
    cancelAnimationFrame(refresh.current)
    refresh.current = 0
    const t = p.travel < 4 && e.type === 'pointerup' ? p.t + (p.x < p.cx ? -0.1 : 0.1) : p.t
    moving.current = undefined
    show(t)
    choose(t)
  }
  return (
    <div className="film-jog">
      <div
        role="slider"
        aria-label="转动胶盘微调进度"
        tabIndex={0}
        ref={wheel}
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={0}
        onPointerDown={start}
        onPointerMove={move}
        onLostPointerCapture={finish}
        onPointerUp={finish}
        onPointerCancel={finish}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return
          let to = video.currentTime
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to -= 0.1
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to += 0.1
          else if (e.key === 'Home') to = 0
          else if (e.key === 'End') to = duration
          else return
          e.preventDefault()
          e.stopPropagation()
          choose(to)
          show(to)
        }}
      >
        <span className="film-spool" aria-hidden ref={spool}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <i key={i} style={{ transform: 'rotate(' + i * 60 + 'deg) translateY(-118%)' }} />
          ))}
        </span>
        <i aria-hidden className="film-pin" />
      </div>
      <time ref={counter} aria-hidden />
      <span>转动胶盘微调</span>
    </div>
  )
}
