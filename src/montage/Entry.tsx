import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentType, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { Film, Images, LoaderCircle, RotateCcw } from 'lucide-react'
import { abortable, deadline } from '../network'
import type { EditorProps } from './bench'

export type Join = { start: (files: File[]) => void }
type Props = {
  file: File | null
  visible: boolean
  disabled: boolean
  pause: () => void
  useFilm: (file: File) => void
  handle?: Ref<Join>
  initial?: File
}
type Editor<D> = EditorProps<D> & { seed?: File[] }
type Workshop<D> = { default: ComponentType<Editor<D>>; prepare: () => D }
type Room<D> = {
  View: ComponentType<Editor<D>>
  root: HTMLElement
  desk: D
  open: boolean
  seed?: File[]
}

// Only the small invitations travel with the background editor. After
// a handoff the edit stays in memory, without a hidden video, URL or RAF.
// Replacing, saving or cancelling the local selection releases the desk.
function Invitation<D extends { reel: { close: () => void } }>({
  file,
  visible,
  disabled,
  pause,
  useFilm,
  load,
  video = false,
  handle,
  initial,
}: Props & { load: () => Promise<Workshop<D>>; video?: boolean }) {
  const entry = useRef<HTMLButtonElement>(null)
  const [room, show] = useState<Room<D>>()
  const [busy, wait] = useState(false)
  const [failed, fail] = useState(false)
  const desk = room?.desk
  useLayoutEffect(() => () => desk?.reel.close(), [desk])
  useLayoutEffect(() => {
    if (room && !room.open && !file && !disabled) show(undefined)
    else if (room?.open && room.seed) show({ ...room, seed: undefined })
  }, [file, room, disabled])
  useImperativeHandle(handle, () => ({ start: (files) => void enter(files) }))
  async function enter(seed?: File[]) {
    const button = entry.current
    const root = button?.closest<HTMLElement>('.admin')
    if (!button || !root || disabled || busy) return
    pause()
    if (room) return show({ ...room, open: true })
    wait(true)
    fail(false)
    try {
      const module = await abortable(load(), deadline(16000))
      if (
        !button.isConnected ||
        button.disabled ||
        document.hidden ||
        root.querySelector('dialog.montage[open]')
      )
        return
      show({ View: module.default, root, desk: module.prepare(), open: true, seed })
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  function close(movie?: File) {
    show(room && (movie || file) ? { ...room, open: false, seed: undefined } : undefined)
    if (movie && movie !== file) useFilm(movie)
    else entry.current?.focus({ preventScroll: true })
  }
  if (!visible) return null
  const name = video ? '拼接视频' : '照片成片'
  const material = video ? '视频和照片' : '照片'
  const Icon = video ? Film : Images
  return (
    <>
      <button
        type="button"
        onClick={() => void enter(initial ? [initial] : undefined)}
        disabled={disabled}
        aria-disabled={disabled || busy}
        aria-busy={busy}
        ref={entry}
        className={video ? 'film-join' : 'film-make'}
        aria-haspopup="dialog"
        title={
          file
            ? '继续调整本机' + material + '，保存或更换视频后结束编排'
            : initial
              ? '把当前试播的视频加入拼接'
              : '从本机' + material + '制作静音循环短片'
        }
      >
        {failed ? <RotateCcw /> : busy ? <LoaderCircle /> : <Icon />}
        {busy ? '正在打开…' : failed ? '重试' + name : file ? (video ? '调整片段' : '调整照片') : name}
      </button>
      {room?.open &&
        createPortal(<room.View desk={room.desk} prior={file} seed={room.seed} close={close} />, room.root)}
    </>
  )
}

export function PhotoMovie(props: Props) {
  return <Invitation {...props} load={() => import('./Workshop')} />
}
export function SpliceMovie(props: Props) {
  return <Invitation {...props} video load={() => import('../splice/Workshop')} />
}
