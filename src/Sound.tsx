import { useEffect, useRef, useState } from 'react'
import { listen } from './cue'
import type { makeSoundscape } from './score'
import './sound.css'

export default function Sound({ page }: { page: string }) {
  const audio = useRef<ReturnType<typeof makeSoundscape> | null>(null)
  const context = useRef<AudioContext | null>(null)
  const deadline = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [loading, load] = useState(false)
  const [unavailable, fail] = useState(false)
  useEffect(() => {
    if (!unavailable) return
    const clear = window.setTimeout(() => fail(false), 4800)
    return () => clearTimeout(clear)
  }, [unavailable])
  useEffect(() => {
    audio.current?.scene(page)
  }, [page, loading])
  useEffect(() => {
    const onVisibility = () => audio.current?.play(playing)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [playing])
  useEffect(() => {
    const detach = listen((name, level) => audio.current?.playCue(name, level))
    return () => {
      detach()
      clearTimeout(deadline.current)
      audio.current?.dispose()
      void context.current?.close()
      context.current = null
    }
  }, [])
  function abort(startFailed: boolean) {
    clearTimeout(deadline.current)
    void context.current?.close()
    context.current = null
    load(false)
    fail(startFailed)
  }
  async function toggle() {
    if (loading) return abort(false)
    if (!window.AudioContext) return
    if (!audio.current) {
      let attempt: AudioContext | null = null
      load(true)
      fail(false)
      try {
        // Start within the user's gesture (also required by mobile Safari).
        // A missing output device can leave resume() pending indefinitely.
        const ctx = new AudioContext()
        attempt = context.current = ctx
        deadline.current = window.setTimeout(() => abort(true), 9000)
        const [{ makeSoundscape }] = await Promise.all([import('./score'), ctx.resume()])
        if (context.current !== ctx) return
        clearTimeout(deadline.current)
        const space = makeSoundscape(ctx)
        space.scene(page)
        audio.current = space
        load(false)
      } catch {
        if (attempt === context.current) abort(true)
        return
      }
    }
    audio.current.play(!playing)
    setPlaying(!playing)
  }
  const label = !window.AudioContext
    ? '当前浏览器不支持环境音'
    : unavailable
      ? '环境音未能载入，点按重试'
      : loading
        ? '正在开启环境音，再点一次取消'
        : playing
          ? '关闭环境音'
          : '开启环境音'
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
      onClick={toggle}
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
      {unavailable && (
        <span className="sound-fault" role="status">
          暂时无法播放，点按重试
        </span>
      )}
    </button>
  )
}
