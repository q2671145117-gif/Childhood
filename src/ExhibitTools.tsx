import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { sceneStyle } from './scene'
import './exhibitTools.css'

export const ordinal = (n: number) => String(n).padStart(2, '0')

export function FrameSteps({
  count,
  index,
  step,
  jump,
  readout,
  noun = '作品',
  unit = '张',
  loop = true,
}: {
  count: number
  index: number
  step: (n: number) => void
  jump: (i: number) => void
  readout?: (index: number) => { display: string; total: string; description: string }
  noun?: string
  unit?: string
  loop?: boolean
}) {
  const [seek, setSeek] = useState<number | null>(null)
  const current = seek ?? index
  if (count < 2) return null
  const label = readout?.(current)
  return (
    <div className="frame-steps">
      <button disabled={!loop && index === 0} aria-label={'上一' + unit + noun} onClick={() => step(-1)}>
        <ArrowLeft />
      </button>
      <div>
        <strong>{label?.display ?? ordinal(current + 1)}</strong>
        <input
          type="range"
          aria-label={'选择' + noun}
          aria-valuetext={label?.description}
          min="1"
          max={count}
          value={current + 1}
          style={sceneStyle({ '--cursor': current / (count - 1) })}
          // The native range owns the thumb drag. Explicit capture can
          // leave WebKit at the first press, without any further input.
          onPointerDown={() => setSeek(index)}
          onChange={(e) => {
            const i = +e.target.value - 1
            if (seek === null) jump(i)
            else setSeek(i)
          }}
          onPointerUp={(e) => {
            if (seek === null) return
            setSeek(null)
            jump(+e.currentTarget.value - 1)
          }}
          onPointerCancel={() => setSeek(null)}
          onLostPointerCapture={() => setSeek(null)}
          onBlur={() => setSeek(null)}
        />
        <span>{label?.total ?? ordinal(count)}</span>
      </div>
      <button
        disabled={!loop && index === count - 1}
        aria-label={'下一' + unit + noun}
        onClick={() => step(1)}
      >
        <ArrowRight />
      </button>
    </div>
  )
}
