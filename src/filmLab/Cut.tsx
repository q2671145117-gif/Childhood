import { useState, type RefObject } from 'react'
import { Scissors } from 'lucide-react'
import { FramingButton } from './FramingButton'
import type { Framed } from './framing'
import type { Source } from './clip'
import { canBlend, expectedSize, lengthOfClip, type Clip, type Profile } from './clip'

export function Seconds({
  label,
  value,
  max,
  min,
  change,
}: {
  label: string
  value: number
  max: number
  min: number
  change: (value: number) => void
}) {
  const [text, setText] = useState<string | null>(null)
  function commit(input: HTMLInputElement) {
    const n = input.valueAsNumber
    setText(null)
    if (text !== null && Number.isFinite(n) && n !== value) change(n)
  }
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="decimal"
        aria-label={label + '秒数'}
        step={0.1}
        min={min}
        max={max}
        value={text ?? value.toFixed(1)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(e.currentTarget)
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.currentTarget)}
      />
      秒
    </label>
  )
}

export function Cut({
  clip,
  framing,
  onFraming,
  source,
  home,
  video,
  duration,
  profile,
  light,
  compact,
  onCompact,
  rendering,
  locked,
  smooth,
  onSmooth,
  mark,
}: {
  clip: Clip
  home: boolean
  framing?: Framed
  source: Source | null
  onFraming: (choice?: Framed) => void
  video: RefObject<HTMLVideoElement | null>
  duration: number
  profile: Profile
  light: Profile | null
  compact: boolean
  onCompact: (enable: boolean) => void
  rendering: boolean
  locked: boolean
  smooth: boolean
  onSmooth: (active: boolean) => void
  mark: (side: keyof Clip, seconds: number) => void
}) {
  const { start, end } = clip
  const available = canBlend(clip)
  const seconds = lengthOfClip(clip, smooth)
  const { width, height } = (compact && light ? light : profile).config
  const last = Math.floor(duration * 10) / 10
  return (
    <div className="film-cut">
      <b>
        <Scissors /> 本机剪辑
        <FramingButton
          home={home}
          video={video}
          framing={framing}
          clip={clip}
          source={source}
          disabled={locked}
          apply={onFraming}
        />
        <output>成片 {seconds.toFixed(1)} 秒</output>
      </b>
      <p className="adm-note">
        {framing?.box.to
          ? smooth
            ? '已设运镜。点画面生成副本，试看首尾衔接。'
            : '已设运镜。点画面试播，调整选段会改变运镜速度。'
          : smooth
            ? '试看会生成一份副本，可返回剪辑。'
            : '拖动胶片两端选段，点画面循环试播。'}
      </p>
      <fieldset disabled={locked}>
        <div>
          <Seconds label="开始" value={start} min={0} max={last - 0.1} change={(s) => mark('start', s)} />
          <button type="button" onClick={() => mark('start', video.current!.currentTime)}>
            设为起点
          </button>
        </div>
        <div>
          <Seconds
            label="结束"
            value={end}
            min={start + 0.1}
            max={Math.min(last, start + 30)}
            change={(s) => mark('end', s)}
          />
          <button type="button" onClick={() => mark('end', video.current!.currentTime)}>
            设为终点
          </button>
        </div>
        <label className="film-blend">
          <input
            type="checkbox"
            role="switch"
            aria-label="柔和衔接"
            aria-describedby="blend-note"
            checked={smooth}
            disabled={!available}
            onChange={(event) => onSmooth(event.target.checked)}
          />
          柔和衔接
          <small id="blend-note">{available ? '首尾重叠 0.5 秒' : '选满 3 秒可用'}</small>
        </label>
      </fieldset>
      {light && (
        <div role="group" aria-label="副本画质与预计大小" className="film-pack">
          {[profile, light].map((choice, i) => (
            <button
              key={i}
              type="button"
              disabled={locked}
              aria-pressed={compact === Boolean(i)}
              onClick={() => onCompact(Boolean(i))}
            >
              {i ? '轻量' : '清晰'} <small>约 {expectedSize(choice, seconds)}</small>
            </button>
          ))}
        </div>
      )}
      <p className="film-cut-info">
        {profile.format === 'MP4' ? 'H.264 MP4' : 'WebM'} · {width} × {height} ·{' '}
        {light ? '最长 30 秒' : '约 ' + expectedSize(profile, seconds)}
      </p>
      <p className="adm-note">
        {rendering
          ? '正在本机静音处理。请保持此页打开，切到后台会停止。'
          : '去掉声音和拍摄信息，文件大小以成片为准。'}
      </p>
    </div>
  )
}
