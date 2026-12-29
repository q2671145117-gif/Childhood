import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { original, silent, type Ambience, type Mix } from '../mix'
import type { player, Playback } from '../playback'
import Record from './Record'
import Landscape from './Landscape'
import Meter from './Meter'
import './deck.css'

export type Player = ReturnType<typeof player>
type Props = { player: Player; state: Playback; close: () => void }

const places: [Ambience, string, string][] = [
  ['room', '随展厅', '随展厅变换风景'],
  ['leaves', '树梢', '树叶间的风和鸟鸣'],
  ['surf', '海边', '远近两道潮汐'],
  ['rain', '窗雨', '雨落在窗沿上'],
  ['night', '夏夜', '草丛里的虫鸣'],
]

export default function Deck({ player, state, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  const [mix, set] = useState(player.mix)
  const playing = state === 'playing'
  const loading = state === 'starting'
  const name = playing ? '暂停' : loading ? '取消' : state === 'failed' ? '重试' : '播放'
  function adjust(next: Mix) {
    player.adjust(next)
    set(next)
  }
  function toggle() {
    player.toggle()
    set(player.mix)
  }
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    return () => {
      node.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  const current = places.find(([value]) => value === mix.ambience)!
  const caption =
    state === 'failed'
      ? '未能播放，请再试一次'
      : loading
        ? '正在落针…'
        : silent(mix)
          ? '播放会恢复默认音量'
          : !mix.sound
            ? '只听配乐'
            : !mix.music
              ? '只听环境与音效'
              : current[2]
  return (
    <dialog
      ref={dialog}
      className="record-deck"
      aria-label="小唱机"
      data-playing={playing}
      data-place={mix.ambience}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (outside.current && e.target === e.currentTarget) close()
      }}
    >
      <section className="deck-case">
        <div className="deck-machine">
          <Record onClick={toggle} playing={playing} title={name + ' Childhood in Light 明天见'} />
          <div className="deck-face">
            <button className="deck-switch" type="button" onClick={toggle} aria-busy={loading || undefined}>
              {playing || loading ? (
                <Pause size={15} fill="currentColor" aria-hidden />
              ) : (
                <Play size={15} fill="currentColor" aria-hidden />
              )}
              {name}
            </button>
            <span className="deck-etch">小唱机</span>
            <Meter player={player} playing={playing} />
          </div>
        </div>
        <div className="deck-sleeve">
          <div className="deck-title">
            <h2>明天见</h2>
            <span lang="en">See you tomorrow</span>
            <Landscape mode={mix.ambience} />
          </div>
          <div className="deck-sound">
            <div className="deck-scenes" role="group" aria-label="环境声">
              {places.map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === mix.ambience}
                  title={description}
                  onClick={() => adjust({ ...mix, ambience: value })}
                >
                  {label}
                </button>
              ))}
            </div>
            {(['music', 'sound'] as const).map((channel) => (
              <label className="deck-level" key={channel}>
                <span>{channel === 'music' ? '配乐' : '环境音'}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={mix[channel]}
                  style={{ '--level': mix[channel] + '%' } as CSSProperties}
                  aria-label={channel === 'music' ? '配乐音量' : '环境与音效音量'}
                  aria-valuetext={mix[channel] + '%'}
                  onChange={(e) => adjust({ ...mix, [channel]: e.currentTarget.valueAsNumber })}
                />
                <span aria-hidden="true">{mix[channel]}</span>
              </label>
            ))}
            <div className="deck-caption">
              <span role="status">{caption}</span>
              <button
                type="button"
                aria-label="恢复默认音量和环境声"
                title="恢复默认音量和环境声"
                onClick={() => adjust(original)}
              >
                <RotateCcw aria-hidden size={14} /> 默认
              </button>
            </div>
          </div>
        </div>
        <button type="button" className="deck-close" aria-label="关闭小唱机" onClick={close}>
          <X strokeWidth={1.45} size={21} aria-hidden />
        </button>
      </section>
    </dialog>
  )
}
