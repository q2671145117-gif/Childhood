import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { player, type Playback } from './playback'
import './sound.css'

export default function Sound({ page }: { page: string }) {
  const audio = useRef<ReturnType<typeof player> | null>(null)
  const [state, show] = useState<Playback>('off')
  useLayoutEffect(() => {
    const device = player(show)
    audio.current = device
    return () => {
      device.dispose()
      audio.current = null
    }
  }, [])
  useLayoutEffect(() => {
    audio.current?.scene(page)
  }, [page])
  const [hint, invite] = useState(false)
  useEffect(() => {
    if (state !== 'waiting' || page) {
      invite(false)
      return
    }
    const appear = window.setTimeout(() => invite(true), 1100)
    const leave = window.setTimeout(() => invite(false), 7400)
    return () => {
      clearTimeout(appear)
      clearTimeout(leave)
    }
  }, [state, page])
  const unavailable = state === 'failed'
  const playing = state === 'playing'
  const loading = state === 'starting'
  const label = !window.AudioContext
    ? '当前浏览器不支持音乐'
    : unavailable
      ? '音乐未能载入，点按重试'
      : loading
        ? '正在开启音乐，再点一次取消'
        : playing
          ? '关闭音乐和环境音'
          : '开启音乐和环境音'
  return (
    <button
      type="button"
      className="cil-sound"
      title={label}
      aria-label={label}
      aria-pressed={playing}
      aria-busy={loading || undefined}
      data-unavailable={unavailable || undefined}
      disabled={!window.AudioContext}
      onClick={() => audio.current?.toggle()}
    >
      <svg
        aria-hidden="true"
        width="24"
        height="22"
        viewBox="0 0 24 22"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        {[3, 9, 17, 8, 13, 4].map((height, i) => (
          <line
            key={i}
            x1={2 + i * 4}
            x2={2 + i * 4}
            y1={11 - height / 2}
            y2={11 + height / 2}
            style={{ animationDelay: '-' + i * 0.37 + 's' }}
          />
        ))}
      </svg>
      {hint && state === 'waiting' && (
        <span className="sound-invite" aria-hidden="true">
          轻触听音乐
          <svg width="64" height="7" viewBox="0 0 64 7" fill="none">
            <path
              d="M2 5Q25 1 61 2Q42 2 29 5"
              stroke="var(--sun)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.6"
            />
          </svg>
        </span>
      )}
      {unavailable && (
        <span className="sound-fault" role="status">
          暂时无法播放，点按重试
        </span>
      )}
    </button>
  )
}
