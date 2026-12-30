import { useLayoutEffect, useRef, useState } from 'react'
import { Move, Pause, Play, Repeat2, RotateCcw, Maximize, Minimize } from 'lucide-react'
import {
  gate,
  grip,
  reframe,
  pan,
  project,
  centre,
  maxZoom,
  minZoom,
  type Focus,
  type Print,
  type Settings,
} from './sequence'
import type { usePlayhead } from './usePlayhead'

type Controls = Omit<ReturnType<typeof usePlayhead>, 'run'> & { run: (next: boolean) => void }
type Props = {
  prints: Pick<Print, 'id' | 'focus' | 'image'>[]
  video?: {
    fill: boolean
    ratio: number
    move?: () => number
    hold: () => void
    mark?: string
    retry: () => void
  }
  control: Controls
  settings: Omit<Settings, 'style' | 'compact'> & { style?: Settings['style'] }
  frozen: boolean
  large: boolean
  toggle: () => void
  refocus: (at: number, focus: Focus) => void
}
export function Stage({ prints, control, settings, frozen, refocus, large, toggle, video }: Props) {
  const { index, canvas, at, slider, digits, playing, run, seek, show, lost } = control
  const { shape, style, seconds } = settings
  const full = video?.fill ?? style === 'window'
  const pose = () =>
    video ? { mix: 0, move: video.move?.() ?? 0 } : project(prints.length, seconds, at.current)
  const print = prints[index]
  const points = useRef(new Map<number, { x: number; y: number }>())
  const touch = useRef<{ grip: ReturnType<typeof grip>; start: Focus; index: number } | null>(null)
  const focus = useRef(print.focus)
  function track(id: number, x: number, y: number) {
    const node = canvas.current!
    const bounds = node.getBoundingClientRect()
    points.current.set(id, {
      x: ((x - bounds.left) * node.width) / bounds.width,
      y: ((y - bounds.top) * node.height) / bounds.height,
    })
    return grip(points.current.values())
  }
  const [guides, grid] = useState(false)
  useLayoutEffect(() => {
    const node = canvas.current
    const reset = () => {
      const ids = [...points.current.keys()]
      points.current.clear()
      touch.current = null
      for (const id of ids) if (node?.hasPointerCapture(id)) node.releasePointerCapture(id)
      grid(false)
    }
    reset()
    window.addEventListener('blur', reset)
    window.addEventListener('resize', reset)
    return () => {
      window.removeEventListener('blur', reset)
      window.removeEventListener('resize', reset)
    }
  }, [shape, full, print.id, frozen, large, lost])
  const hold = () => {
    if (video) return video.hold()
    run(false)
    const clock = pose()
    if (clock.mix > 0) show(index)
  }
  const slide = (i: number, start: Focus, x: number, y: number) => {
    const node = canvas.current!
    const { image } = prints[i]
    const timing = pose()
    const frame = gate(
      node.width,
      node.height,
      video?.ratio ?? image.width / image.height,
      start,
      timing.move,
      !video && !!(i % 2),
    )
    refocus(i, pan(start, frame, (x * node.width) / node.clientWidth, (y * node.height) / node.clientHeight))
  }
  return (
    <>
      <div className="mt-booth">
        <div className="mt-lightbox" data-shape={shape}>
          <canvas
            aria-label={full ? '拖动画面或按方向键取景' : '静音短片预览'}
            ref={canvas}
            tabIndex={full && !frozen ? 0 : undefined}
            data-move={(full && !frozen) || undefined}
            onKeyDown={(e) => {
              if (!full || frozen) return
              if (e.key === ' ') {
                e.preventDefault()
                run(!playing)
              } else if (e.key.startsWith('Arrow')) {
                e.preventDefault()
                hold()
                const step = e.shiftKey ? 22 : 6
                slide(
                  index,
                  print.focus,
                  e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
                  e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0,
                )
              }
            }}
            onPointerDown={(e) => {
              if (!full || frozen || e.button !== 0 || points.current.size >= 2) return
              hold()
              if (!points.current.size) focus.current = print.focus
              e.currentTarget.setPointerCapture(e.pointerId)
              grid(true)
              touch.current = { grip: track(e.pointerId, e.clientX, e.clientY), start: focus.current, index }
            }}
            onPointerMove={(e) => {
              const cursor = touch.current
              if (!cursor || !points.current.has(e.pointerId) || frozen || !full || cursor.index !== index)
                return
              const fingers = track(e.pointerId, e.clientX, e.clientY)
              const node = e.currentTarget
              const timing = pose()
              focus.current = reframe(
                node.width,
                node.height,
                video?.ratio ?? print.image.width / print.image.height,
                cursor.start,
                timing.move,
                !video && !!(index % 2),
                cursor.grip,
                fingers,
              )
              refocus(index, focus.current)
            }}
            onLostPointerCapture={(e) => {
              points.current.delete(e.pointerId)
              if (points.current.size) {
                touch.current = { grip: grip(points.current.values()), start: focus.current, index }
              } else {
                touch.current = null
                grid(false)
              }
            }}
          />
          {guides && <i className="mt-cross" aria-hidden />}
          {!lost && video?.mark && <span className="sp-mark">{video.mark}</span>}
          {lost &&
            (video ? (
              <p role="alert">
                预览暂停{' '}
                <button type="button" disabled={frozen} onClick={video.retry}>
                  重试
                </button>
              </p>
            ) : (
              <p role="alert">预览暂停，请换个画幅再试。</p>
            ))}
        </div>
      </div>
      <div className="mt-clock">
        <button
          type="button"
          aria-label={playing ? '暂停短片预览' : '播放短片预览'}
          onClick={() => run(!playing)}
          disabled={frozen || lost}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <input
          ref={slider}
          type="range"
          min={0}
          max={seconds}
          step={0.01}
          aria-label="短片进度"
          disabled={frozen}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
        <span className="mt-time">
          <span ref={digits} /> / {seconds}s
        </span>
        <button
          type="button"
          onClick={() => {
            seek(seconds - 0.84)
            run(true)
          }}
          disabled={frozen || lost}
          title="从最后一秒查看循环"
          aria-label="试看首尾衔接"
        >
          <Repeat2 />
        </button>
        <button
          type="button"
          className="mt-float"
          onClick={toggle}
          disabled={frozen}
          aria-label={large ? '收起大画面' : '放大短片预览'}
          title={large ? '收起大画面' : '放大短片预览'}
        >
          {large ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {full && (!video || !playing) && (
        <div className="mt-lens">
          <span>
            <Move /> 拖动取景
          </span>
          <input
            type="range"
            min={minZoom}
            max={maxZoom}
            step={0.01}
            value={print.focus.zoom}
            disabled={frozen}
            aria-label={video ? '放大当前片段' : '放大当前照片'}
            aria-valuetext={Math.round(print.focus.zoom * 100) + '%'}
            onChange={(e) => {
              hold()
              refocus(index, { ...print.focus, zoom: e.currentTarget.valueAsNumber })
            }}
          />
          <span>{Math.round(print.focus.zoom * 100)}%</span>
          <button
            type="button"
            aria-label="恢复居中取景"
            title="恢复居中取景"
            disabled={frozen}
            onClick={() => {
              hold()
              refocus(index, centre())
            }}
          >
            <RotateCcw />
          </button>
        </div>
      )}
    </>
  )
}
