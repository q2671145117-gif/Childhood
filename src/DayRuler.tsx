import { Proof } from './Proof'
import { useEffect, useRef, useState } from 'react'
import type { Photo } from './types'
import { sceneStyle } from './scene'

type Props = {
  photos: Photo[]
  position: number
  jump: (index: number) => void
}

// Track a gesture separately from the sheet. A pause requests one thumbnail.
// Release commits a single scroll, even when crossing thousands of prints.
export function DayRuler({ photos, position, jump }: Props) {
  const pointer = useRef<number | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [preview, setPreview] = useState<Photo | null>(null)
  // Keep the track width unchanged as the number of visible digits grows.
  const digits = String(photos.length).length
  const number = (i: number) => String(i + 1).padStart(digits, '0')
  const last = photos.length - 1
  const index = Math.min(last, drag ?? position)
  const sample = drag !== null ? photos[index] : null

  useEffect(() => {
    if (!sample) return
    const timer = window.setTimeout(() => setPreview(sample), 80)
    return () => clearTimeout(timer)
  }, [sample])

  function cancel() {
    pointer.current = null
    setDrag(null)
    setPreview(null)
  }

  return (
    <div className="day-ruler" style={sceneStyle({ '--day-progress': index / last })}>
      <div className="day-track">
        <input
          type="range"
          min={0}
          max={last}
          value={index}
          aria-label="定位当天照片"
          aria-valuetext={'第 ' + (index + 1) + ' 张，共 ' + photos.length + ' 张'}
          title="拖动预览，松开定位"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            pointer.current = e.pointerId
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag(index)
          }}
          onChange={(e) => {
            const value = e.currentTarget.valueAsNumber
            if (pointer.current === null) jump(value)
            else setDrag(value)
          }}
          onPointerUp={(e) => {
            if (e.pointerId !== pointer.current) return
            jump(e.currentTarget.valueAsNumber)
            cancel()
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onBlur={cancel}
        />
        <i aria-hidden />
        {sample && (
          <span className="day-sample" aria-hidden>
            {preview === sample && <Proof photo={sample} src={sample.thumb} alt="" decoding="async" />}
            <b>{number(index)}</b>
          </span>
        )}
      </div>
      <span aria-hidden>
        <strong>{number(index)}</strong>
        <i>/</i>
        {number(last)}
      </span>
    </div>
  )
}
