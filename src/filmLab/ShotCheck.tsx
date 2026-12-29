import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Play, Pause, SkipBack } from 'lucide-react'
import { clock, markFrame, type Clip } from './clip'
import { followFrame } from './monitor'

// A rehearsal uses the edit player's existing range loop. The guide, the
// two viewfinders and the playhead sample its clock; nothing gets recorded.
type Props = {
  player: HTMLVideoElement
  clip: Clip
  draw: () => void
  fail: () => void
}

export function playShot(player: HTMLVideoElement) {
  if (player.paused) {
    void player.play().catch(() => {
      /* Keep scrubbing available when the browser declines playback. */
    })
  } else player.pause()
}

export default function ShotCheck({ player, clip, draw, fail }: Props) {
  const [playing, setPlaying] = useState(!player.paused)
  const handle = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLSpanElement>(null)
  const render = useEffectEvent(draw)
  const recover = useEffectEvent(fail)
  const last = markFrame(clip, 'end')
  useLayoutEffect(() => {
    const input = handle.current!
    const label = time.current!
    const report = () => setPlaying(!player.paused)
    player.addEventListener('play', report)
    player.addEventListener('pause', report)
    report()
    const stop = followFrame(player, () => {
      try {
        render()
        const t = Math.min(last, Math.max(clip.start, player.currentTime))
        const display = clock(t)
        input.value = String(t)
        if (label.textContent !== display) {
          label.textContent = display
          input.setAttribute('aria-valuetext', display)
        }
      } catch {
        recover()
      }
    })
    return () => {
      player.removeEventListener('play', report)
      player.removeEventListener('pause', report)
      stop()
    }
  }, [player, clip.start, last])
  return (
    <div className="frame-test">
      <div>
        <button
          type="button"
          aria-label="从选段开头试看"
          onClick={() => {
            player.currentTime = clip.start
            if (player.paused) playShot(player)
          }}
        >
          <SkipBack aria-hidden />
        </button>
        <button type="button" autoFocus onClick={() => playShot(player)}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {playing ? '暂停试看' : '继续试看'}
        </button>
        <span className="frame-clock">
          <span ref={time}>{clock(clip.start)}</span> / {clock(clip.end)}
        </span>
      </div>
      <input
        type="range"
        min={clip.start}
        max={last}
        defaultValue={clip.start}
        step=".01"
        aria-label="取景试看位置"
        ref={handle}
        onPointerDown={() => player.pause()}
        onChange={({ currentTarget }) => {
          player.pause()
          player.currentTime = currentTarget.valueAsNumber
        }}
      />
    </div>
  )
}
