import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, LoaderCircle, Monitor, PanelsTopLeft, Smartphone, X } from 'lucide-react'
import type { Photo } from '../types'
import Screen from './Screen'
import './trial.css'

const formats = [
  ['both', '双屏', PanelsTopLeft],
  ['desk', '电脑', Monitor],
  ['phone', '手机', Smartphone],
] as const
type Mode = (typeof formats)[number][0]

function Pair({
  photo,
  visible,
  accept,
  fail,
}: {
  photo: Photo
  visible: boolean
  accept?: () => void
  fail: () => void
}) {
  // Going back during a crossfade can reuse a decoded Pair. In that case
  // neither img fires another load event when we ask to see it again.
  const [ready, mark] = useState(0)
  const expose = (tall: boolean) => mark((bits) => bits | (tall ? 1 : 2))
  useLayoutEffect(() => {
    if (ready === 3) accept?.()
  }, [ready, accept])
  return (
    <div className="trial-pair" data-show={visible || undefined} aria-hidden>
      <Screen photo={photo} tall={false} ready={expose} fail={fail} />
      <Screen photo={photo} tall ready={expose} fail={fail} />
    </div>
  )
}

type Props = {
  covers: string[]
  photos: Map<string, Photo>
  start: string
  close: (index?: number) => void
  remember: (id: string) => void
}

export default function Trial({ covers, photos, start, close, remember }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const hand = useRef<{ id: number; x: number; y: number } | null>(null)
  const [mode, change] = useState<Mode>('both')
  const [selection, pick] = useState(start)
  const chosen = Math.max(0, covers.indexOf(selection))
  const [light, show] = useState({ now: '', last: '' })
  const [retry, again] = useState(0)
  const [problem, warn] = useState('')
  const id = covers[chosen]
  const photo = photos.get(id)
  const key = photo ? id + '-' + retry : ''
  const visible = !!photo && key === light.now
  const failed = !!key && key === problem
  function select(index: number) {
    if (index === chosen || !covers[index]) return
    pick(covers[index])
    remember(covers[index])
    warn('')
  }
  const turn = (step: number) => select((chosen + step + covers.length) % covers.length)
  function accept() {
    show((old) => (old.now === key ? old : { now: key, last: old.now }))
    warn('')
  }

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (!photo || visible || failed) return
    const timer = window.setTimeout(() => warn(key), 12000)
    return () => clearTimeout(timer)
  }, [visible, photo, key, failed])
  useLayoutEffect(() => {
    if (!light.last) return
    const t = window.setTimeout(() => show((prev) => ({ ...prev, last: '' })), 640)
    return () => clearTimeout(t)
  }, [light])
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) {
      hand.current = null
      return
    }
    hand.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const a = hand.current
    hand.current = null
    if (!a || a.id !== e.pointerId) return
    const dx = e.clientX - a.x,
      dy = e.clientY - a.y
    if (Math.abs(dx) > Math.max(26, Math.abs(dy) * 1.45)) turn(-Math.sign(dx))
  }
  const count = covers.length
  // Some browsers leave focus on the document after clicking a preview or
  // removing the retry button. Keep the modal's shortcuts usable there too.
  useLayoutEffect(() => {
    function navigate(e: KeyboardEvent) {
      if (!dialog.current?.open || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey)
        return
      if (e.key === 'ArrowRight') turn(1)
      else if (e.key === 'ArrowLeft') turn(-1)
      else if (e.key === 'Home') select(0)
      else if (e.key === 'End') select(count - 1)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  })
  return (
    <dialog
      className="cover-trial"
      ref={dialog}
      aria-label="封面试映"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <header>
        <h2>封面试映</h2>
        <div className="trial-size" role="group" aria-label="试映屏幕">
          {formats.map(([value, word, Icon]) => (
            <button type="button" aria-pressed={mode === value} key={value} onClick={() => change(value)}>
              <Icon aria-hidden />
              {word}
            </button>
          ))}
        </div>
        <button type="button" aria-label="关闭试映" onClick={() => close()}>
          <X />
        </button>
      </header>
      <div
        className="trial-stage"
        aria-busy={!!photo && !visible && !failed}
        data-mode={mode}
        onPointerDown={begin}
        onPointerUp={end}
        onPointerCancel={() => {
          hand.current = null
        }}
      >
        <div
          className="trial-fit"
          role="img"
          aria-label={
            visible ? photo.title + '，' + formats.find(([m]) => m === mode)?.[1] + '取景示意' : '预览'
          }
        >
          {/* Hang the incoming prints only after both are ready. Never
          retain a photo outside the editor's current permissions. */}
          {Array.from(new Set([visible ? light.last : '', light.now, key]))
            .filter(Boolean)
            .map((token) => {
              const item = token === key ? photo : photos.get(token.slice(0, token.lastIndexOf('-')))
              return (
                item && (
                  <Pair
                    key={token}
                    photo={item}
                    visible={token === light.now}
                    accept={token === key && !visible ? accept : undefined}
                    fail={() => {
                      if (token === key) warn(key)
                    }}
                  />
                )
              )
            })}
        </div>
        {!photo || failed ? (
          <div className="trial-error" role="alert">
            {photo ? (
              <>
                <span>预览暂时打不开</span>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    dialog.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
                    again((x) => x + 1)
                    warn('')
                  }}
                >
                  重试
                </button>
              </>
            ) : (
              '照片已不可用'
            )}
          </div>
        ) : (
          !visible && (
            <div className="trial-busy" role="status">
              <LoaderCircle aria-hidden className="adm-spinner" />
              正在准备预览
            </div>
          )
        )}
      </div>
      <div className="trial-bar">
        <button type="button" aria-label="上一张封面" disabled={count < 2} onClick={() => turn(-1)}>
          <ChevronLeft />
        </button>
        <div aria-live="polite" aria-atomic="true">
          <span>
            {String(chosen + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
          </span>
          <strong>{photo?.title || '空白封面'}</strong>
          {photo?.cloud && (
            <small>{!photo.published ? '私密草稿' : photo.pending ? '修改待发布' : '已公开'}</small>
          )}
        </div>
        <button type="button" aria-label="下一张封面" disabled={count < 2} onClick={() => turn(1)}>
          <ChevronRight />
        </button>
      </div>
      <footer>
        <p>
          按缩略图模拟取景，实际画面随屏幕变化。<span>调整顺序后回到编辑页保存。</span>
        </p>
        <button type="button" className="adm-btn" onClick={() => close()}>
          返回编辑
        </button>
        <button
          type="button"
          className="adm-btn adm-primary"
          disabled={chosen === 0 || !visible || failed}
          onClick={() => close(chosen)}
        >
          {chosen === 0 ? '已是首张' : '设为首张'}
        </button>
      </footer>
    </dialog>
  )
}
