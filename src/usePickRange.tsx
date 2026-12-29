import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Plus, Minus, RotateCcw, X } from 'lucide-react'
import { cue } from './cue'
import { tray } from './selection'
import type { Photo } from './types'
import './pickRange.css'

type Slice = { first?: number; last?: number }
type Receipt = { edit: NonNullable<ReturnType<typeof tray.batch>>; verb: string }

// One range on the current filtered sequence. Its endpoints never go in a
// URL or a bookmark. Changing the filter cancels an unfinished selection.
export function usePickRange(list: Photo[], ranks: Map<string, number> | undefined, focusSheet: () => void) {
  const active = !!ranks && list.length > 1
  const [pending, set] = useState<Slice>()
  const [receipt, record] = useState<Receipt>()
  const [over, point] = useState<number>()
  const previous = useRef<number | undefined>(undefined)
  const trigger = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const review = useRef<HTMLDivElement>(null)
  const check = useRef(false)
  const first = pending?.first
  const last = pending?.last
  const edge = last ?? over ?? first

  useLayoutEffect(() => {
    set(undefined)
    point(undefined)
    record(undefined)
    previous.current = undefined
  }, [list, active])
  useLayoutEffect(() => {
    if (!pending && restore.current) {
      restore.current = false
      trigger.current?.focus({ preventScroll: true })
    }
  }, [pending])
  useLayoutEffect(() => {
    if (check.current && last !== undefined) {
      check.current = false
      const bar = review.current
      const key =
        bar?.querySelector<HTMLButtonElement>('.range-in') ??
        bar?.querySelector<HTMLButtonElement>('.range-out')
      key?.focus({ preventScroll: true })
    }
  }, [pending, last])
  function close() {
    restore.current = true
    set(undefined)
    point(undefined)
  }
  function begin(e: { detail: number }) {
    if (!e.detail) focusSheet()
    record(undefined)
    point(undefined)
    set({})
  }
  function select(index: number, extend = false, keyboard = false) {
    record(undefined)
    point(undefined)
    if (!pending && (!active || !extend)) {
      previous.current = index
      return false
    }
    const from = pending ? first : previous.current
    check.current = keyboard && from !== undefined
    set(from === undefined ? { first: index } : { first: from, last: index })
    cue('paper', 0.15)
    return true
  }
  function boundary(index: number) {
    if (first === undefined || edge === undefined) return
    if (index === first) return 'start'
    if (index === edge) return 'end'
    if (index > Math.min(first, edge) && index < Math.max(first, edge)) return 'between'
  }
  const selection = useMemo(() => {
    if (first === undefined || last === undefined || !ranks || !list[first] || !list[last]) return
    // Traverse in the user's direction. Already picked photos retain their
    // seats, including those outside the current filter.
    const ids: string[] = []
    let included = 0
    const delta = first > last ? -1 : 1
    for (let i = first; i !== last + delta; i += delta) {
      ids.push(list[i].id)
      if (ranks.has(list[i].id)) included++
    }
    return { ids, included, fresh: ids.length - included }
  }, [first, last, list, ranks])
  function apply(action: 'add' | 'remove') {
    if (!selection) return
    const edit = tray.batch(selection.ids, action)
    if (edit) {
      record({ edit, verb: action === 'add' ? '加入' : '移出' })
      previous.current = last
      cue('paper', action === 'add' ? 0.32 : 0.2)
    }
    close()
  }
  const launcher = !active ? null : (
    <button
      type="button"
      className="range-key"
      aria-label="连选照片"
      ref={trigger}
      title="点首尾两张选一段，或按住 Shift 点另一张"
      onClick={begin}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M4 5H2.7v14H4m16 0h1.3V5H20" />
        <rect x="6" y="7" width="12" height="10" rx="1.1" />
        <path d="m9 12 6 0m-2-2 2 2-2 2" />
      </svg>
      连选
    </button>
  )
  const undo = receipt?.edit.valid() ? (
    <button
      className="range-undo"
      type="button"
      aria-label={'撤销刚才' + receipt.verb + '的 ' + receipt.edit.count + ' 张'}
      onClick={() => {
        receipt.edit.undo()
        record(undefined)
        previous.current = undefined
        trigger.current?.focus({ preventScroll: true })
        cue('paper', 0.18)
      }}
    >
      <RotateCcw />
      撤销
    </button>
  ) : null
  const bar =
    pending && active ? (
      <div
        className="pick-strip range-bar"
        ref={review}
        role="group"
        aria-label="连选照片"
        data-review={selection ? '' : undefined}
        data-wide={
          selection && selection.included > 0 && selection.fresh > 0 && Math.max(first ?? 0, last ?? 0) >= 99
            ? ''
            : undefined
        }
      >
        <div className="range-hint" role="status" aria-atomic>
          {first === undefined ? (
            <span>点第一张</span>
          ) : selection && last !== undefined ? (
            <span>
              <span className="nonvisual">第</span>
              <b>{first + 1}</b>
              <ArrowRight aria-hidden />
              <span className="nonvisual">到第</span>
              <b>{last + 1}</b>
              <span className="nonvisual">张</span>
            </span>
          ) : (
            <span>
              从第 <b>{first + 1}</b> 张起，点末张
            </span>
          )}
        </div>
        {first === undefined ? (
          <button
            type="button"
            className="range-all"
            title="只选当前筛选结果"
            aria-label={'全选 ' + list.length + ' 张筛选结果'}
            onClick={() => {
              check.current = true
              set({ first: 0, last: list.length - 1 })
              point(undefined)
            }}
          >
            全选 <b>{list.length}</b> 张
          </button>
        ) : !selection ? (
          <button className="range-again" type="button" onClick={begin}>
            重选
          </button>
        ) : (
          <>
            {selection.included > 0 && (
              <button
                type="button"
                className="range-out"
                aria-label={'移出 ' + selection.included + ' 张已选照片'}
                title="仅从放映室移出，不影响照片库"
                onClick={() => apply('remove')}
              >
                <Minus /> 移出 <b>{selection.included}</b>
              </button>
            )}
            {selection.fresh > 0 && (
              <button
                type="button"
                className="range-in"
                aria-label={'加入 ' + selection.fresh + ' 张到放映室'}
                onClick={() => apply('add')}
              >
                <Plus /> 加入 <b>{selection.fresh}</b>
              </button>
            )}
          </>
        )}
        <button className="range-back" type="button" aria-label="取消连选" onClick={close}>
          <X />
          <span>取消</span>
        </button>
      </div>
    ) : null
  return {
    launcher,
    undo,
    bar,
    close,
    select,
    boundary,
    hover: first !== undefined && last === undefined ? point : undefined,
  }
}
