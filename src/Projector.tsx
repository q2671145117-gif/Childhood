import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Photo } from './types'

const seconds = 6.5
export type FrameReadiness = { photo: Photo; status: 'waiting' | 'ready' | 'error' }

// A projection has its own clock. Images belong to the normal three-slide
// strip. The clock never fetches another copy or asks for a download URL.
export function useProjection(current: Photo, next: Photo, advance: () => void, autoplay = false) {
  const [playing, run] = useState(() => autoplay && current !== next && !document.hidden)
  const [due, setDue] = useState<Photo>()
  const [error, fail] = useState('')
  const [front, monitor] = useState<FrameReadiness>()
  const [back, queue] = useState<FrameReadiness>()
  const ready = front?.photo === current ? front.status : 'waiting'
  const waiting = back?.photo === next ? back.status : 'waiting'
  const move = useRef(advance)
  useLayoutEffect(() => {
    move.current = advance
  })
  const stop = useCallback(() => {
    run(false)
    setDue(undefined)
    fail('')
  }, [])
  const start = () => {
    if (current === next || document.hidden) return
    fail('')
    setDue(undefined)
    run(true)
  }
  useEffect(() => {
    if (!playing) return
    const suspend = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', suspend)
    return () => document.removeEventListener('visibilitychange', suspend)
  }, [playing, stop])

  useEffect(() => {
    if (!playing || ready === 'error') {
      if (playing) stop()
      return
    }
    if (ready !== 'ready') return
    const timer = window.setTimeout(() => setDue(current), seconds * 1000)
    return () => clearTimeout(timer)
  }, [playing, ready, current, stop])

  useEffect(() => {
    if (!playing || due !== current || ready !== 'ready') return
    // Stay on the previous print if the following exposure is late. Never
    // dissolve to black. The visitor can restart or advance by hand on error.
    if (waiting === 'ready') {
      setDue(undefined)
      if (document.hidden) stop()
      else move.current()
      return
    }
    const pause = () => {
      stop()
      fail('下一张暂未载入，已暂停放映')
    }
    // Give a slow connection a further twelve seconds after the normal hold.
    if (waiting === 'error') return pause()
    const timer = window.setTimeout(pause, 12000)
    return () => clearTimeout(timer)
  }, [playing, current, due, waiting, ready, stop])
  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => fail(''), 4500)
    return () => clearTimeout(timer)
  }, [error])
  return {
    playing,
    start,
    stop,
    monitor,
    queue,
    ready: ready === 'ready',
    notice: error || (playing && due === current && waiting === 'waiting' ? '正在准备下一张' : ''),
  }
}

export function PlayButton({
  projection,
  toggle,
  id,
}: {
  projection: ReturnType<typeof useProjection>
  toggle: () => void
  id: string
}) {
  const { playing, ready } = projection
  const label = playing ? '暂停放映' : '放映这组照片'
  return (
    <button
      className="pv-play"
      type="button"
      aria-label={label}
      title={label + '（空格）'}
      aria-keyshortcuts="Space"
      onClick={toggle}
      aria-pressed={playing}
    >
      <svg className="pv-clock" viewBox="0 0 40 40" fill="none" aria-hidden>
        <circle cx="20" cy="20" r="18" />
        {playing && ready && (
          <circle
            key={id}
            cx="20"
            cy="20"
            r="18"
            pathLength="1"
            style={{ animationDuration: seconds + 's' }}
          />
        )}
      </svg>
      {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      <span>{playing ? '暂停' : '放映'}</span>
    </button>
  )
}
