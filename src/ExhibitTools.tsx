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
  noun = '作品',
  unit = '张',
  loop = true,
}: {
  count: number
  index: number
  step: (n: number) => void
  jump: (i: number) => void
  noun?: string
  unit?: string
  loop?: boolean
}) {
  const [seek, setSeek] = useState<number | null>(null)
  const current = seek ?? index
  if (count < 2) return null
  return (
    <div className="frame-steps">
      <button disabled={!loop && index === 0} aria-label={'上一' + unit + noun} onClick={() => step(-1)}>
        <ArrowLeft />
      </button>
      <div>
        <strong>{ordinal(current + 1)}</strong>
        <input
          type="range"
          aria-label={'选择' + noun}
          min="1"
          max={count}
          value={current + 1}
          style={sceneStyle({ '--cursor': current / (count - 1) })}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setSeek(index)
          }}
          onChange={(e) => {
            const i = +e.target.value - 1
            if (seek === null) jump(i)
            else setSeek(i)
          }}
          onPointerUp={(e) => {
            setSeek(null)
            jump(+e.currentTarget.value - 1)
          }}
          onPointerCancel={() => setSeek(null)}
        />
        <span>{ordinal(count)}</span>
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
