import { Seconds } from '../filmLab/Cut'
import type { Photograph, Motion } from './timeline'

const moves = [
  ['steady', '静止'],
  ['push', '推近'],
  ['pull', '拉远'],
] as const

export function Still({
  shot,
  index,
  blocked,
  pause,
  duration,
  motion,
}: {
  shot: Photograph
  index: number
  blocked: boolean
  pause: () => void
  duration: (n: number) => void
  motion: (choice: Motion) => void
}) {
  const seconds = shot.clip.end
  return (
    <fieldset className="sp-clip sp-still" disabled={blocked} onFocus={pause}>
      <legend>
        第 {index + 1} 段 <span>照片 · {seconds.toFixed(1)} 秒</span>
      </legend>
      <div className="sp-marks sp-length">
        <Seconds label="停留" min={1} max={30} value={seconds} change={duration} />
        <input
          type="range"
          aria-label="照片停留时间"
          aria-valuetext={seconds.toFixed(1) + ' 秒'}
          min={1}
          max={30}
          step={0.1}
          value={seconds}
          onChange={(e) => duration(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="sp-moves" role="group" aria-label="照片运镜">
        {moves.map(([mode, title]) => (
          <button
            type="button"
            key={mode}
            data-move={mode}
            aria-pressed={mode === shot.still}
            onClick={() => motion(mode)}
          >
            <svg aria-hidden viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.35">
              <rect x="2" y="3" width="20" height="14" rx="1.4" />
              {mode === 'steady' ? (
                <path d="M10 7v6m4-6v6" />
              ) : (
                <rect x="7" y="6.5" width="10" height="7" rx=".7" />
              )}
            </svg>
            {title}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
