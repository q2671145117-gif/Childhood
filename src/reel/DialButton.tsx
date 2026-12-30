import { Disc3, ChevronDown } from 'lucide-react'
import { useEffect, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useLazyDialog } from '../useLazyDialog'
import { interrupted } from '../overlay'
import type { Photo } from '../types'

export type Carousel = {
  photos: Photo[]
  index: number
  table: RefObject<HTMLElement | null>
  select: (position: number, run: boolean) => void
}
export function DialButton({ pause, ...current }: Carousel & { pause: () => void }) {
  const door = useLazyDialog<object, Carousel>(
    'slideDial',
    () => import('./Dial'),
    () => ({}),
    pause,
  )
  const visit = door.shown
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'j' ||
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.isComposing ||
        (event.target as Element)?.closest?.('.top,input,select,textarea,[contenteditable]') ||
        interrupted() ||
        door.entry.current?.closest('[inert]')
      )
        return
      event.preventDefault()
      void door.open()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <>
      <button
        ref={door.entry}
        className="slide-dial-key"
        title="转动选片盘，跳到指定照片（J）"
        onClick={door.open}
        aria-haspopup="dialog"
        aria-expanded={!!visit}
        aria-keyshortcuts="J"
        aria-busy={door.busy || undefined}
      >
        <Disc3 />
        {door.busy ? '准备中' : door.failed ? '重试选片盘' : '选片盘'}
        <small>{current.photos.length} 张</small>
        <ChevronDown />
      </button>
      {visit && createPortal(<visit.Show {...current} close={door.close} />, document.body)}
    </>
  )
}
