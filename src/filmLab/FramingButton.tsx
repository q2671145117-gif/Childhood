import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Crop } from 'lucide-react'
import type { Source, Clip } from './clip'
import type { Framed } from './framing'

type Panel = (typeof import('./Reframe'))['default']

export function FramingButton({
  source,
  clip,
  video,
  disabled,
  framing,
  apply,
  home,
}: {
  home: boolean
  source: Source | null
  clip: Clip
  video: RefObject<HTMLVideoElement | null>
  disabled: boolean
  framing?: Framed
  apply: (framing?: Framed) => void
}) {
  const [view, show] = useState<{ Panel: Panel; host: Element; player: HTMLVideoElement; at: number }>()
  const [loading, load] = useState(false)
  const [failed, fail] = useState(false)
  const launch = useRef<HTMLButtonElement>(null)
  const serial = useRef(0)
  useLayoutEffect(() => {
    show(undefined)
    load(false)
    fail(false)
    return () => {
      serial.current++
    }
  }, [source, disabled])

  async function open() {
    const player = video.current
    const host = launch.current?.closest('.admin')
    if (!player || !source || !host || disabled || loading) return
    const id = ++serial.current
    player.pause()
    fail(false)
    load(true)
    try {
      const { default: Panel } = await import('./Reframe')
      if (serial.current === id && source.url === player.src && player.isConnected)
        show({ Panel, host, player, at: player.currentTime })
    } catch {
      if (serial.current === id) fail(true)
    } finally {
      if (serial.current === id) load(false)
    }
  }
  function close(moving = false) {
    if (view && source?.url === view.player.src) {
      const seconds = moving ? clip.start : view.at
      if (Math.abs(view.player.currentTime - seconds) > 0.001) view.player.currentTime = seconds
    }
    show(undefined)
    requestAnimationFrame(() => launch.current?.focus({ preventScroll: true }))
  }
  if (source && Math.min(source.width, source.height) < 32) return null
  return (
    <>
      <button
        type="button"
        ref={launch}
        aria-haspopup="dialog"
        className="film-frame-key"
        data-changed={!!framing || undefined}
        aria-busy={loading || undefined}
        title={framing ? '重新取景，或恢复原构图' : '选择横幅、方幅或竖幅，调整取景中心'}
        disabled={!source || disabled || loading}
        onClick={open}
      >
        <Crop aria-hidden />
        {loading ? '载入中' : framing ? '已取景' : '取景'}
      </button>
      {failed && (
        <span role="alert" className="adm-note">
          取景工具未能载入，请重试。
        </span>
      )}
      {view &&
        source &&
        !disabled &&
        createPortal(
          <view.Panel
            home={home}
            player={view.player}
            source={source}
            clip={clip}
            previous={framing}
            cancel={() => close()}
            save={(choice) => {
              apply(choice)
              close(!!choice?.box.to)
            }}
          />,
          view.host,
        )}
    </>
  )
}
