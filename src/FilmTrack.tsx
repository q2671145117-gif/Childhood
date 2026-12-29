import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

import { FilmJog } from './FilmJog'

type Props = {
  stage: RefObject<HTMLElement | null>
  video: HTMLVideoElement
  duration: number
  choose: (time: number) => void
}

const frames = 5

// Only in the empty margin of a letterboxed film. Numbers work as cue
// points immediately, and develop into stills as the decoder passes them.
// Never seek in the background, read pixels, or open another media source.
export function FilmTrack({ stage, video, duration, choose }: Props) {
  const row = useRef<HTMLDivElement>(null)
  const [position, place] = useState<'below' | 'aside'>()
  const stops = useRef<number[]>([])
  useEffect(() => {
    const node = stage.current!
    const check = () => {
      const ratio = video.videoWidth / video.videoHeight
      const w = node.clientWidth,
        h = node.clientHeight
      place(
        h - w / ratio >= 198 && w >= 287 ? 'below' : w - h * ratio >= 320 && h >= 454 ? 'aside' : undefined,
      )
    }
    const watch = new ResizeObserver(check)
    watch.observe(node)
    video.addEventListener('resize', check)
    check()
    return () => {
      watch.disconnect()
      video.removeEventListener('resize', check)
    }
  }, [stage, video])

  useLayoutEffect(() => {
    if (!position) return
    const cells = [...row.current!.querySelectorAll('canvas')]
    const interval = duration / frames
    let active = -1
    stops.current = []
    const expose = () => {
      if (document.hidden || video.seeking || video.readyState < 2) return
      const t = video.currentTime
      const index = Math.min(frames - 1, Math.floor(t / interval))
      if (active !== index) {
        cells[active]?.parentElement?.removeAttribute('aria-current')
        cells[index]?.parentElement?.setAttribute('aria-current', 'true')
        active = index
      }
      const cell = cells[index]
      if (!cell || stops.current[index] !== undefined) return
      const ctx = cell.getContext('2d')
      if (!ctx) return
      const ratio = video.videoWidth / video.videoHeight
      cell.width = Math.max(1, Math.round(Math.min(192, 192 * ratio)))
      cell.height = Math.max(1, Math.round(Math.min(192, 192 / ratio)))
      try {
        ctx.drawImage(video, 0, 0, cell.width, cell.height)
        stops.current[index] = t
        cell.setAttribute('data-ready', '')
        cell.parentElement!.setAttribute('aria-label', '停在 ' + t.toFixed(1) + ' 秒')
      } catch {
        /* Keep the numbered cue if this frame is unavailable. */
      }
    }
    expose()
    video.addEventListener('timeupdate', expose)
    video.addEventListener('seeked', expose)
    return () => {
      video.removeEventListener('timeupdate', expose)
      video.removeEventListener('seeked', expose)
    }
  }, [position, duration, video])
  if (!position) return null
  return (
    <>
      {position === 'aside' && <FilmJog video={video} duration={duration} choose={choose} />}
      <div
        className="film-track"
        key={position}
        ref={row}
        data-at={position}
        role="group"
        aria-label="轻点底片，定格一帧"
      >
        {Array.from({ length: frames }, (_, i) => {
          const at = (duration * i) / frames
          return (
            <button
              aria-label={'停在 ' + at.toFixed(1) + ' 秒'}
              key={i}
              onClick={() => choose(stops.current[i] ?? at)}
            >
              <span aria-hidden>0{i + 1}</span>
              <canvas aria-hidden />
            </button>
          )
        })}
      </div>
    </>
  )
}
