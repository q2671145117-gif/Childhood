import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Expand, Minimize, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { FilmTrack } from './FilmTrack'
import { sceneStyle } from './scene'
import './matinee.css'

type Props = {
  video: HTMLVideoElement
  slot: HTMLElement
  plane: boolean
  close: () => void
  onFailure: () => void
}

function clock(time: number) {
  return '00:' + String(Math.floor(time)).padStart(2, '0')
}

// Borrow the already-playing element, including its position and buffer.
// There is no second URL (even for the blurred projection on the walls).
export default function Matinee({ video, slot, plane, close, onFailure }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLButtonElement>(null)
  const light = useRef<HTMLCanvasElement>(null)
  const rail = useRef<HTMLInputElement>(null)
  const readout = useRef<HTMLOutputElement>(null)
  const [running, run] = useState(true)
  const [turned, turn] = useState(false)
  const [immersive, enter] = useState(false)
  const [denied, reject] = useState(false)
  const [duration, length] = useState(video.duration)
  const [away, hide] = useState(document.hidden)
  const [drag, hold] = useState(false)
  const stop = useRef(close)
  const failed = useRef(onFailure)
  stop.current = close
  failed.current = onFailure
  const seek = (time: number) => {
    if (Number.isFinite(duration) && Number.isFinite(time))
      video.currentTime = Math.max(0, Math.min(time, duration - 0.001))
  }
  useLayoutEffect(() => {
    const modal = dialog.current!
    const screenNode = screen.current!
    const container = stage.current!
    const orientation = matchMedia('(orientation:portrait)')
    const rotate = () => turn(false)
    const leave = () => enter(document.fullscreenElement === container)
    const visible = () => hide(document.hidden)
    const error = () => failed.current()
    const changed = () => length(video.duration)
    const audio = () => {
      if (!video.muted) video.muted = true
    }
    const release = () => hold(false)
    modal.showModal()
    screenNode.prepend(video)
    screenNode.focus({ preventScroll: true })
    video.addEventListener('volumechange', audio)
    video.addEventListener('durationchange', changed)
    video.addEventListener('error', error)
    document.addEventListener('visibilitychange', visible)
    document.addEventListener('fullscreenchange', leave)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('blur', release)
    orientation.addEventListener('change', rotate)
    return () => {
      if (document.fullscreenElement === container) void document.exitFullscreen().catch(() => {})
      orientation.removeEventListener('change', rotate)
      document.removeEventListener('fullscreenchange', leave)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('blur', release)
      video.removeEventListener('volumechange', audio)
      video.removeEventListener('durationchange', changed)
      video.removeEventListener('error', error)
      slot.append(video)
      modal.close()
      document.querySelector<HTMLButtonElement>('.film-expand')?.focus({ preventScroll: true })
    }
  }, [video, slot])

  // In a short landscape viewport use every available pixel for film.
  // The controls overlay it without resizing the image when they reappear.
  useEffect(() => {
    const node = stage.current!
    const short = matchMedia('(max-height:500px) and (orientation:landscape)')
    let timer = 0
    function wake() {
      clearTimeout(timer)
      node.removeAttribute('data-quiet')
      if (!away && running && !drag && (immersive || short.matches)) {
        timer = window.setTimeout(() => node.setAttribute('data-quiet', ''), 2700)
      }
    }
    wake()
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const
    for (const type of events) node.addEventListener(type, wake)
    short.addEventListener('change', wake)
    return () => {
      clearTimeout(timer)
      for (const type of events) node.removeEventListener(type, wake)
      short.removeEventListener('change', wake)
    }
  }, [drag, away, running, immersive])

  useEffect(() => {
    if (!running || away || drag) {
      video.pause()
      return
    }
    let active = true
    let attempt = 0
    const play = () => {
      const id = ++attempt
      video.play().catch((e) => {
        if (!active || id !== attempt) return
        if (e.name === 'NotAllowedError' || e.name === 'AbortError') run(false)
        else failed.current()
      })
    }
    // WebKit can pause at the instant a native MP4 wraps back to zero.
    // Never restart a still frame chosen by the viewer or a hidden page.
    const rewind = () => {
      if (video.loop && video.paused && video.currentTime < 0.1 && !document.hidden) play()
    }
    video.addEventListener('seeked', rewind)
    play()
    return () => {
      active = false
      video.removeEventListener('seeked', rewind)
    }
  }, [video, running, drag, away])

  const usable = Number.isFinite(duration) && duration > 0
  useEffect(() => {
    if (away) return
    const input = rail.current!,
      timer = readout.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    const canvas = light.current!
    const brush = canvas.getContext('2d')
    let count = 0,
      last = -1,
      second = ''
    function update() {
      const t = video.currentTime
      if (usable && !drag) {
        input.value = String(t)
        input.style.setProperty('--played', (t / duration) * 100 + '%')
      }
      if (clock(t) !== second) {
        second = clock(t)
        timer.textContent = second
        input.setAttribute('aria-valuetext', second)
      }
      // A very low resolution wash on the dark walls. Never read the
      // pixels back. The film itself is always presented by the decoder.
      if (!still.matches && brush && !video.seeking && video.readyState >= 2 && Math.abs(t - last) > 0.26) {
        try {
          brush.drawImage(video, 0, 0, canvas.width, canvas.height)
        } catch {
          /* The ambient wash is optional. */
        }
        last = t
      }
    }
    const frame = () => {
      update()
      count = video.requestVideoFrameCallback(frame)
    }
    if (video.requestVideoFrameCallback && running && !drag) count = video.requestVideoFrameCallback(frame)
    update()
    video.addEventListener('timeupdate', update)
    video.addEventListener('seeked', update)
    return () => {
      if (count) video.cancelVideoFrameCallback(count)
      video.removeEventListener('timeupdate', update)
      video.removeEventListener('seeked', update)
    }
  }, [running, drag, away, usable, video, duration])

  async function fullscreen() {
    reject(false)
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen()
      else await stage.current?.requestFullscreen()
    } catch {
      reject(true)
    }
  }
  const toggle = () => run(!running)
  const label = running ? '暂停短片' : '继续播放短片'
  const Icon = running ? Pause : Play
  return createPortal(
    <dialog
      ref={dialog}
      aria-label={plane ? '纸飞机 · 静音短片' : '全幅观看 · 静音短片'}
      className="matinee"
      onCancel={(e) => {
        e.preventDefault()
        stop.current()
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
          seek(video.currentTime + (e.key === 'ArrowRight' ? 1 : -1))
        else if (e.key === 'Home') seek(0)
        else if (e.key === 'End') seek(duration)
        else if (e.key === ' ' && !(e.target as Element).closest('button')) toggle()
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div
        className="matinee-room"
        ref={stage}
        style={sceneStyle({ '--aspect': video.videoWidth / video.videoHeight || 1 })}
        data-turned={turned || undefined}
        data-paused={!running || undefined}
      >
        <canvas aria-hidden width="32" height="20" ref={light} />
        <div className="matinee-head">
          <button onClick={close} className="matinee-back" aria-label="返回封面">
            <ArrowLeft /> <span>返回封面</span>
          </button>
          <h2>
            {plane ? '纸飞机' : '光影片段'}
            <em lang="en">{plane ? 'Paper plane' : 'Childhood in motion'}</em>
            <svg
              className="matinee-tail"
              aria-hidden
              viewBox="0 0 206 38"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
            >
              <path
                pathLength="1"
                d="M8 27 C60 39 97 6 109 14 C122 25 83 29 88 17 Q91 10 112 18 Q152 36 187 10"
                strokeWidth="1.4"
              />
              <path d="m193 3 2 6 6 2-6 1-2 7-1-6-6-2 6-2Z" fill="currentColor" />
            </svg>
          </h2>
          <div>
            <button
              title={turned ? '恢复方向' : '旋转画面'}
              aria-label={turned ? '恢复方向' : '旋转画面'}
              aria-pressed={turned}
              onClick={() => turn(!turned)}
            >
              <RotateCw />
            </button>
            {document.fullscreenEnabled && (
              <button
                title={immersive ? '退出全屏' : '全屏观看'}
                aria-label={immersive ? '退出全屏' : '全屏观看'}
                onClick={fullscreen}
              >
                {immersive ? <Minimize /> : <Expand />}
              </button>
            )}
          </div>
        </div>
        <div className="matinee-view" ref={view}>
          <button ref={screen} onClick={toggle} className="matinee-film" aria-label={label} tabIndex={-1}>
            {!running && !drag && (
              <span>
                <Play fill="currentColor" />
              </span>
            )}
          </button>
          {usable && !turned && !immersive && (
            <FilmTrack
              video={video}
              duration={duration}
              stage={view}
              choose={(t) => {
                run(false)
                if (Math.abs(t - video.currentTime) > 0.0005) seek(t)
              }}
            />
          )}
          {denied && (
            <span className="matinee-denied" role="status">
              此浏览器暂时不能全屏，可旋转画面观看。
            </span>
          )}
        </div>
        <div className="matinee-controls">
          <button onClick={toggle} aria-label={label} title={label}>
            <Icon fill="currentColor" />
          </button>
          <output ref={readout} aria-live="off">
            00:00
          </output>
          <input
            ref={rail}
            aria-label="短片进度"
            type="range"
            min={0}
            max={usable ? duration : 1}
            step=".01"
            defaultValue={0}
            disabled={!usable}
            onPointerDown={() => hold(true)}
            onPointerUp={() => hold(false)}
            onLostPointerCapture={() => hold(false)}
            onPointerCancel={() => hold(false)}
            onBlur={() => hold(false)}
            onChange={(e) => {
              const n = e.currentTarget.valueAsNumber
              e.currentTarget.style.setProperty('--played', (n / duration) * 100 + '%')
              seek(n)
            }}
          />
          <time>{usable ? clock(duration) : '--:--'}</time>
          <button
            onClick={() => {
              seek(0)
              run(true)
            }}
            aria-label="从头播放"
            title="从头播放"
          >
            <RotateCcw />
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
