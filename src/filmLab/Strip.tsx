import { memo, useEffect, useRef, useSyncExternalStore, type PointerEvent, type RefObject } from 'react'
import type { Clip } from './clip'
import { createReader, readLocal, releaseReader, timestamp } from './reader'

const cells = 8
function watchVisibility(change: () => void) {
  document.addEventListener('visibilitychange', change)
  return () => document.removeEventListener('visibilitychange', change)
}

// Only the local editor instantiates this reader. Seek a single muted
// element through the existing Blob URL, never the preview itself.
// Keep only eight tiny, in-memory canvases. They have no download URLs.
export const Strip = memo(function Strip({
  file,
  stills,
  video,
  locked,
}: {
  file: Blob
  stills?: (file: Blob, tiles: NodeListOf<HTMLCanvasElement>, signal: AbortSignal) => Promise<void>
  video?: RefObject<HTMLVideoElement | null>
  locked: boolean
}) {
  const row = useRef<HTMLDivElement>(null)
  const hidden = useSyncExternalStore(watchVisibility, () => document.hidden)
  useEffect(() => {
    const tiles = Array.from(row.current!.querySelectorAll('canvas'))
    return () => {
      for (const tile of tiles) {
        tile.width = tile.height = 0
        delete tile.dataset.ready
      }
    }
  }, [file])

  useEffect(() => {
    const player = video?.current
    if (locked || (video && !player?.src.startsWith('blob:')) || hidden) return
    // A tab switch or export interrupts the reader. Resume at the first
    // unpainted cell when the editor becomes visible and idle again.
    const tiles = row.current!.querySelectorAll('canvas')
    let index = Array.from(tiles).findIndex((tile) => !tile.dataset.ready)
    if (index < 0) return
    if (stills) {
      const job = new AbortController()
      const timer = window.setTimeout(() => job.abort(), 8000)
      void stills(file, tiles, job.signal)
        .catch(() => {})
        .finally(() => clearTimeout(timer))
      return () => {
        clearTimeout(timer)
        job.abort()
      }
    }
    const reader = createReader()
    const owned = player ? null : URL.createObjectURL(file)
    const limit = window.setTimeout(dispose, 8000)
    let closed = false
    let tick = 0
    function dispose() {
      if (closed) return
      closed = true
      window.clearTimeout(limit)
      cancelAnimationFrame(tick)
      reader.onloadeddata = reader.onseeked = reader.onerror = null
      releaseReader(reader)
      if (owned) URL.revokeObjectURL(owned)
    }
    function next() {
      if (closed || index === cells || !Number.isFinite(reader.duration)) return dispose()
      try {
        reader.currentTime = ((index + 0.5) * reader.duration) / cells
      } catch {
        dispose()
      }
    }
    // After a seek the playhead and even VideoFrame.timestamp may
    // already point at the new picture while drawImage still sees the
    // preceding one. Allow a full paint between seeked and the capture.
    reader.onloadeddata = next
    reader.onerror = dispose
    reader.onseeked = () => {
      cancelAnimationFrame(tick)
      tick = requestAnimationFrame(() => {
        if (!closed) tick = requestAnimationFrame(() => sample(0))
      })
    }
    function sample(attempt: number) {
      if (closed || reader.seeking) return
      if (reader.readyState < 2) {
        if (attempt === 3) return dispose()
        tick = requestAnimationFrame(() => sample(attempt + 1))
        return
      }
      try {
        const { videoWidth, videoHeight } = reader
        const scale = Math.min(1, 160 / videoWidth, 96 / videoHeight)
        const tile = tiles[index++]
        tile.width = Math.round(videoWidth * scale)
        tile.height = Math.round(videoHeight * scale)
        const context = tile.getContext('2d')
        if (!context || !tile.width || !tile.height) return dispose()
        if (timestamp(reader) > reader.currentTime * 1000 + 250) return dispose()
        context.drawImage(reader, 0, 0, tile.width, tile.height)
        tile.dataset.ready = 'true'
        next()
      } catch {
        // A thumbnail failure leaves the ruler and both controls usable.
        dispose()
      }
    }
    readLocal(reader, owned ?? player!.src)
    return dispose
  }, [video, file, locked, hidden, stills])

  return (
    <div className="film-cells" ref={row}>
      {Array.from({ length: cells }, (_, i) => (
        <canvas key={i} width={0} height={0} />
      ))}
    </div>
  )
})

export function Handles({
  clip,
  duration,
  locked,
  mark,
  ticks = 1,
}: {
  clip: Clip
  ticks?: number
  duration: number
  locked: boolean
  mark: (side: keyof Clip, seconds: number) => void
}) {
  const drag = useRef<{ id: number; x: number; from: number; scale: number } | null>(null)
  return (
    <div className="film-handles" role="group" aria-label="调整选段">
      {(['start', 'end'] as const).map((side) => {
        const left = side === 'start'
        const value = clip[side]
        // A dragged edge stays on its side of the opposite mark. Decisecond
        // integers avoid a fractional tick crossing the 30 s limit.
        const min = left ? Math.max(0, Math.round(clip.end * 10) - 300) : Math.round(clip.start * 10) + ticks
        const max = left
          ? Math.round(clip.end * 10) - ticks
          : Math.min(Math.floor(duration * 10), Math.round(clip.start * 10) + 300)
        function set(seconds: number) {
          if (locked) return
          const tick = Math.max(min, Math.min(max, Math.round(seconds * 10)))
          if (tick / 10 !== value) mark(side, tick / 10)
        }
        function move(event: PointerEvent<HTMLDivElement>) {
          const data = drag.current
          if (data?.id !== event.pointerId) return
          // A busy browser can coalesce the last pointermove. Always use
          // the release coordinate for the final tenth of a second.
          if (event.type === 'pointerup') drag.current = null
          set(data.from + (event.clientX - data.x) * data.scale)
        }
        return (
          <div
            key={side}
            role="slider"
            tabIndex={locked ? -1 : 0}
            className={'film-handle film-' + side}
            aria-disabled={locked}
            aria-label={left ? '片段起点' : '片段终点'}
            aria-valuemin={min / 10}
            aria-valuemax={max / 10}
            aria-valuenow={value}
            aria-valuetext={value.toFixed(1) + ' 秒'}
            style={{ left: (100 * value) / duration + '%' }}
            onPointerDown={(e) => {
              if (locked || drag.current || !e.isPrimary || e.button !== 0) return
              const width = e.currentTarget.parentElement!.getBoundingClientRect().width
              e.currentTarget.focus({ preventScroll: true })
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { id: e.pointerId, x: e.clientX, from: value, scale: duration / width }
              mark(side, value)
            }}
            onPointerMove={move}
            onPointerUp={move}
            onLostPointerCapture={(e) => {
              if (drag.current?.id === e.pointerId) drag.current = null
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 1 : 0.1
              switch (e.key) {
                case 'ArrowRight':
                case 'ArrowUp':
                  set(value + step)
                  break
                case 'ArrowLeft':
                case 'ArrowDown':
                  set(value - step)
                  break
                case 'PageUp':
                  set(value + 1)
                  break
                case 'PageDown':
                  set(value - 1)
                  break
                case 'Home':
                  set(min / 10)
                  break
                case 'End':
                  set(max / 10)
                  break
                default:
                  return
              }
              e.preventDefault()
            }}
          />
        )
      })}
    </div>
  )
}
