import { Seconds } from '../filmLab/Cut'
import { Handles, Strip } from '../filmLab/Strip'
import { durationMs, type Recording } from './timeline'

import { accurate } from './media'

async function stills(file: Blob, tiles: NodeListOf<HTMLCanvasElement>, signal: AbortSignal) {
  const lab = await accurate(signal)
  if (file instanceof File) await lab.stills(file, tiles, signal)
}
export type Edge = 'start' | 'end' | 'move'
type Props = {
  shot: Recording
  index: number
  mark: (edge: Edge, seconds: number, typed?: boolean) => void
  blocked: boolean
  defer: boolean
  pause: () => void
}
export function Trim({ shot, index, mark, blocked, defer, pause }: Props) {
  const { file, duration, clip } = shot
  const { start, end } = clip
  const seconds = durationMs(clip) / 1000
  return (
    <fieldset className="sp-clip" disabled={blocked} onFocus={pause}>
      <legend>
        第 {index + 1} 段{' '}
        <span>
          取 {seconds.toFixed(1)} 秒 · 原片 {duration.toFixed(1)} 秒
        </span>
      </legend>
      <div className="film-scrub film-timeline">
        <div className="film-lab-track" aria-hidden>
          <Strip file={file} stills={shot.precise ? stills : undefined} locked={blocked || defer} />
          <span style={{ left: (100 * start) / duration + '%', width: (100 * seconds) / duration + '%' }} />
        </div>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.05}
          value={(start + end) / 2}
          aria-label="平移整段"
          aria-valuetext={start.toFixed(1) + ' 到 ' + end.toFixed(1) + ' 秒'}
          disabled={blocked || duration - seconds < 0.099}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            mark(
              'move',
              start + (['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 1) * (e.shiftKey ? 1 : 0.1),
            )
          }}
          onChange={(e) => mark('move', e.target.valueAsNumber - seconds / 2)}
        />
        <Handles clip={clip} duration={duration} locked={blocked} ticks={10} mark={mark} />
      </div>
      <div className="sp-marks" key={shot.id}>
        <Seconds
          label="开始"
          min={0}
          max={Math.floor(duration * 10) / 10 - 1}
          value={start}
          change={(v) => mark('start', v, true)}
        />
        <Seconds
          label="结束"
          min={1}
          max={Math.floor(duration * 10) / 10}
          value={end}
          change={(v) => mark('end', v, true)}
        />
      </div>
    </fieldset>
  )
}
