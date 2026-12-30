import { useEffect, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ListOrdered, Undo2, Redo2 } from 'lucide-react'
import { useLazyDialog } from '../useLazyDialog'
import { interrupted } from '../overlay'
import type { Photo } from '../types'
import type { OrderHistory } from './order'
import { cue } from '../cue'

export type Details = {
  photos: Photo[]
  index: number
  edits: OrderHistory
  table: RefObject<HTMLElement | null>
}
export function Ordering({ photos, index, edits, confirm, table }: Details & { confirm: boolean }) {
  const door = useLazyDialog<object, Details>(
    'orderTicket',
    () => import('./Ticket'),
    () => ({}),
  )
  const { undo, redo } = edits
  function step(advance: boolean) {
    if (!confirm && edits.step(advance)) cue('paper')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.isComposing ||
        !(e.ctrlKey || e.metaKey) ||
        interrupted() ||
        (e.target as Element)?.closest?.('input,select,textarea,[contenteditable],.top')
      )
        return
      const k = e.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      e.preventDefault()
      if (!e.repeat) step(k === 'y' || e.shiftKey)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const visit = door.shown
  return (
    <>
      <span className="order-state">
        <span aria-live="polite">已选 {photos.length} 张</span>
        <button
          type="button"
          className="order-ticket"
          ref={door.entry}
          aria-haspopup="dialog"
          aria-expanded={!!visit}
          disabled={confirm || photos.length < 2}
          aria-busy={door.busy || undefined}
          onClick={door.open}
        >
          <ListOrdered />
          {door.failed ? '重试排片' : door.busy ? '准备中' : '快速排片'}
          <ChevronDown />
        </button>
        <button
          type="button"
          disabled={confirm || !undo}
          title={'撤销' + (undo ?? '') + '（Ctrl Z）'}
          aria-label={'撤销' + (undo ?? '')}
          aria-keyshortcuts="Control+z Meta+z"
          onClick={() => step(false)}
        >
          <Undo2 />
        </button>
        <button
          type="button"
          disabled={confirm || !redo}
          title={'重做' + (redo ?? '') + '（Ctrl Shift Z）'}
          aria-label={'重做' + (redo ?? '')}
          aria-keyshortcuts="Control+Shift+z Meta+Shift+z"
          onClick={() => step(true)}
        >
          <Redo2 />
        </button>
      </span>
      {visit &&
        createPortal(
          <visit.Show table={table} photos={photos} edits={edits} index={index} close={door.close} />,
          document.body,
        )}
    </>
  )
}
