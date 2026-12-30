import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  ArrowLeftRight,
  Shuffle,
  ArrowRight,
  ChevronFirst,
  ChevronLast,
  Check,
  X,
  ListOrdered,
} from 'lucide-react'
import { dialogBack } from '../filmLab/dialogBack'
import { cue } from '../cue'
import { ordinal } from '../ExhibitTools'
import type { Photo } from '../types'
import { arranged, moveItem, same, type Sequence } from './order'
import type { Details } from './Ordering'
import './ticket.css'

const choices = {
  old: ['从早到晚', ArrowUpWideNarrow],
  recent: ['从晚到早', ArrowDownWideNarrow],
  mix: ['两种视角交替', ArrowLeftRight],
  backwards: ['倒放顺序', ArrowLeftRight],
  shuffle: ['打乱顺序', Shuffle],
} as const

// Borrow the existing light table. No downloads on drag, even when the
// two neighbours of a slot are hundreds of photos apart. The original
// date ticket remains visible for a print that is not mounted or ready.
function Cell({
  item,
  from,
  table,
  selected,
  number,
}: {
  item: Photo | undefined
  from: number
  table: RefObject<HTMLElement | null>
  selected: boolean
  number: number
}) {
  const target = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = target.current
    const img = table.current?.querySelector<HTMLImageElement>('[data-slide="' + from + '"] img')
    if (!item || !img || !el) return
    const draw = () => {
      if (
        !img.naturalWidth ||
        !img.naturalHeight ||
        !img.isConnected ||
        img.src !== new URL(item.thumb, document.baseURI).href
      )
        return
      const m = Math.min(288 / img.naturalWidth, 202 / img.naturalHeight)
      el.width = Math.round(m * img.naturalWidth) || 1
      el.height = Math.round(m * img.naturalHeight) || 1
      try {
        const ctx = el.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, el.width, el.height)
        if (!ctx.isContextLost?.()) el.setAttribute('data-lit', '')
      } catch {
        /* The date and source still identify the slot. */
      }
    }
    draw()
    img.addEventListener('load', draw)
    return () => {
      img.removeEventListener('load', draw)
      el.removeAttribute('data-lit')
      el.width = 0
    }
  }, [item, from, table])
  if (!item) return <div className="reel-blank" aria-hidden />
  return (
    <div className="reel-slot" data-pin={selected || undefined}>
      <div className="reel-emulsion" data-kids={item.category === 'kids' || undefined}>
        <div>
          <i>{item.date.slice(0, 4)}</i>
          {item.date.slice(5).replace('-', '.')}
        </div>
        <canvas ref={target} aria-hidden />
      </div>
      <div className="reel-edge">
        <b>{ordinal(number)}</b>
        <span>{item.category === 'kids' ? '小小摄影师' : '我的镜头'}</span>
      </div>
    </div>
  )
}

const position = (n: number, max: number) => Math.min(max, Math.max(1, Math.round(n)))
type Pick = 'one' | Sequence
export default function Ticket({ photos, index, edits, table, close }: Details & { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  const done = useRef(false)
  const [original] = useState(photos)
  const n = photos.length
  const [value, set] = useState(String(index + 1))
  const [mode, choose] = useState<Pick>('one')
  const [whole, tab] = useState(false)
  const [random, shuffle] = useState<Photo[]>()
  const selected = photos[index]
  const mixed = useMemo(() => photos.some((p) => p.category !== photos[0]?.category), [photos])
  const order = useMemo(() => new Map(photos.map((p, i) => [p, i])), [photos])
  const valid = /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= n
  const slot = valid ? Number(value) - 1 : index
  const one = !whole
  const next = useMemo(
    () =>
      one
        ? moveItem(photos, index, slot)
        : mode === 'one'
          ? photos
          : mode === 'shuffle'
            ? (random ?? photos)
            : arranged(photos, mode),
    [photos, index, slot, mode, random, one],
  )
  const target = one ? slot : 0
  const first = one ? slot - 1 : 0
  const identical = same(photos, next)
  const ready = !identical && (!one || valid)
  const closeOnce = () => {
    if (done.current) return
    done.current = true
    close()
  }
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    // Some mobile browsers shrink only the visual viewport for the
    // number pad. Fit the slip there without following a pinch-to-zoom.
    const viewport = window.visualViewport
    const fit = () => {
      const keyboard = viewport && viewport.scale === 1 && viewport.height < innerHeight - 110
      const height = keyboard ? viewport.height : innerHeight
      const y = keyboard ? Math.max(0, viewport.offsetTop) : 0
      node.toggleAttribute('data-short', height < 524)
      node.toggleAttribute('data-tiny', height < 410)
      node.toggleAttribute('data-keypad', !!keyboard)
      node.style.setProperty('--ticket-space', height + 'px')
      node.style.top = y + 'px'
      node.style.bottom = Math.max(0, innerHeight - height - y) + 'px'
    }
    fit()
    viewport?.addEventListener('scroll', fit)
    viewport?.addEventListener('resize', fit)
    window.addEventListener('resize', fit)
    window.dispatchEvent(new Event('exhibit-dialog'))
    return () => {
      viewport?.removeEventListener('scroll', fit)
      viewport?.removeEventListener('resize', fit)
      window.removeEventListener('resize', fit)
      node.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  useLayoutEffect(() => {
    if (!done.current && photos !== original) closeOnce()
  }, [photos, original])
  if (!selected || original !== photos) return <dialog className="quick-roll" ref={modal} />
  const apply = () => {
    if (!ready || done.current) return
    if (
      edits.reorder(
        next.map((p) => p.id),
        one || mode === 'one' ? '移动' : choices[mode][0],
        next[target].id,
      )
    )
      cue('seal')
    closeOnce()
  }
  const option = (key: Sequence) => {
    if (key === 'shuffle') {
      const batch = arranged(photos, key)
      if (n > 2 && same(batch, random ?? [])) batch.push(batch.shift()!)
      shuffle(same(batch, photos) ? arranged(photos, 'backwards') : batch)
    }
    choose(key)
    cue('paper')
  }
  const options: Sequence[] = ['old', 'recent', mixed ? 'mix' : 'backwards', 'shuffle']
  const hint = one
    ? !valid
      ? '输入 1 至 ' + n + ' 之间的整数'
      : slot === index
        ? '第 ' + (index + 1) + ' 张　·　' + selected.date.replaceAll('-', '.')
        : '第 ' + (index + 1) + ' 张 → 第 ' + (slot + 1) + ' 张'
    : mode === 'one'
      ? '选一种顺序，看看开头的照片'
      : identical
        ? '已经是这个顺序了'
        : mode === 'mix'
          ? '老师与孩子交替，剩余照片接在最后'
          : mode === 'old' || mode === 'recent'
            ? '同一天内保留原来的顺序'
            : mode === 'shuffle'
              ? '再点一次，可以重新打乱'
              : '最后一张放在最前'

  return (
    <dialog
      className="quick-roll"
      ref={modal}
      aria-labelledby="order-title"
      {...dialogBack(closeOnce, closeOnce)}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.detail) {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            closeOnce()
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <div className="reel-top">
          <h2 id="order-title">
            <ListOrdered />
            快速排片
          </h2>
          <span>共 {n} 张</span>
          <button type="button" aria-label="关闭快速排片" onClick={closeOnce}>
            <X />
          </button>
        </div>
        <div className="reel-mode" role="group" aria-label="调整范围">
          <button type="button" aria-pressed={one} onClick={() => tab(false)}>
            移动这一张
          </button>
          <button type="button" aria-pressed={whole} onClick={() => tab(true)}>
            整卷排序
          </button>
        </div>
        <div className="reel-press">
          <div
            className="reel-run"
            key={one ? 'one' : mode}
            aria-label={one ? '新位置和相邻两张' : '开头三张'}
            role="group"
          >
            {[first, first + 1, first + 2].map((i) => {
              const item = next[i]
              return (
                <Cell
                  key={item?.id ?? 'blank' + i}
                  from={order.get(item) ?? -1}
                  selected={i === target}
                  number={i + 1}
                  item={item}
                  table={table}
                />
              )
            })}
          </div>
        </div>
        <div className="reel-tools">
          {one ? (
            <div className="reel-single">
              <div>
                <button type="button" disabled={valid && slot === 0} onClick={() => set('1')}>
                  <ChevronFirst />
                  最前
                </button>
                <label>
                  第{' '}
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="移到第几张"
                    aria-invalid={!valid}
                    aria-describedby="edit-note"
                    value={value}
                    onChange={(e) => set(e.target.value.normalize('NFKC').trim())}
                    onFocus={(e) => e.currentTarget.select()}
                    onKeyDown={(e) => {
                      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
                      e.preventDefault()
                      set(String(position(slot + 1 + (e.key === 'ArrowUp' ? 1 : -1), n)))
                    }}
                  />{' '}
                  张
                </label>
                <button type="button" disabled={valid && slot === n - 1} onClick={() => set(String(n))}>
                  最后
                  <ChevronLast />
                </button>
              </div>
              <input
                type="range"
                min={1}
                max={n}
                value={slot + 1}
                aria-label="放映位置"
                aria-valuetext={'第 ' + (slot + 1) + ' 张'}
                onChange={(e) => set(e.currentTarget.value)}
              />
            </div>
          ) : (
            <div className="reel-sequence" role="group" aria-label="整卷放映顺序">
              {options.map((id) => {
                const [label, Icon] = choices[id]
                return (
                  <button type="button" key={id} aria-pressed={mode === id} onClick={() => option(id)}>
                    <Icon />
                    {label}
                  </button>
                )
              })}
            </div>
          )}
          <span role="status" id="edit-note">
            {hint}
          </span>
        </div>
        <div className="reel-end">
          <button type="button" onClick={closeOnce}>
            取消
          </button>
          <button className="reel-apply" type="submit" disabled={!ready}>
            {one ? '移到这里' : '应用顺序'}
            {one ? <ArrowRight /> : <Check />}
          </button>
        </div>
      </form>
    </dialog>
  )
}
