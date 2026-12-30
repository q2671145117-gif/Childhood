import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Images, LoaderCircle, RotateCcw } from 'lucide-react'
import { abortable, deadline } from '../network'
import type { Desk } from './Workshop'

type Props = {
  file: File | null
  visible: boolean
  disabled: boolean
  pause: () => void
  useFilm: (file: File) => void
}
type Room = {
  View: typeof import('./Workshop').default
  root: HTMLElement
  desk: Desk
  open: boolean
}

// Only the small invitation travels with the background editor. After
// a handoff the edit stays in memory, without a hidden video, URL or RAF.
// Replacing, saving or cancelling the local selection releases the desk.
export function PhotoMovie({ file, visible, disabled, pause, useFilm }: Props) {
  const entry = useRef<HTMLButtonElement>(null)
  const [room, show] = useState<Room>()
  const [busy, wait] = useState(false)
  const [failed, fail] = useState(false)
  const desk = room?.desk
  useLayoutEffect(() => () => desk?.reel.close(), [desk])
  useLayoutEffect(() => {
    if (room && !room.open && !file) show(undefined)
  }, [file, room])
  async function enter() {
    const button = entry.current
    const root = button?.closest<HTMLElement>('.admin')
    if (!button || !root || disabled || busy) return
    pause()
    if (room) return show({ ...room, open: true })
    wait(true)
    fail(false)
    try {
      const module = await abortable(import('./Workshop'), deadline(16000))
      if (!button.isConnected || button.disabled || document.hidden) return
      show({ View: module.default, root, desk: module.prepare(), open: true })
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  function close(movie?: File) {
    show(room && (movie || file) ? { ...room, open: false } : undefined)
    if (movie && movie !== file) useFilm(movie)
    else entry.current?.focus({ preventScroll: true })
  }
  if (!visible) return null
  return (
    <>
      <button
        type="button"
        onClick={enter}
        disabled={disabled}
        aria-disabled={disabled}
        aria-busy={busy}
        ref={entry}
        className="film-make"
        aria-haspopup="dialog"
        title={file ? '继续调整本机照片，保存或更换视频后结束编排' : '从本机照片制作静音循环短片'}
      >
        {failed ? <RotateCcw /> : busy ? <LoaderCircle /> : <Images />}
        {busy ? '正在打开…' : failed ? '重试照片成片' : file ? '调整照片' : '照片成片'}
      </button>
      {room?.open && createPortal(<room.View desk={room.desk} prior={file} close={close} />, room.root)}
    </>
  )
}
