import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { quiet } from '../../useTrack'
import { cue } from '../../cue'
import { full } from './inks'
import { ticket, ticketW, ticketH } from './ticket'

type Props = {
  index: number
  name: string
  inks: number
  next: string
  turn: (direction: number) => void
  press: () => void
}

type Touch = { id: number; x: number; y: number }
const rest = { transform: 'translateX(0) rotate(0deg)' }

// Keep only two preview surfaces. Changing a plate peels back the old
// impression. Changing the destination deals the next slip from the pile.
export function Impression({ index, name, inks, next, turn, press }: Props) {
  const visible = useRef<HTMLCanvasElement>(null)
  const old = useRef<HTMLCanvasElement>(null)
  const die = useRef<HTMLSpanElement>(null)
  const last = useRef<{ index: number; inks: number }>(undefined)
  const hand = useRef<Touch>(undefined)
  const ignoreClick = useRef(false)
  const [problem, fail] = useState(false)
  const [version, retry] = useState(0)
  useLayoutEffect(() => {
    const img = visible.current!,
      before = old.current!,
      block = die.current!
    const acts: Animation[] = []
    const previous = last.current
    const moved = previous && previous.index !== index
    const adding = previous && !moved && inks > previous.inks
    const active = previous && !quiet() && !document.hidden && !!img.animate
    let sound = 0
    function lost() {
      fail(true)
      last.current = undefined
    }
    try {
      if (active) {
        before.width = img.width
        before.height = img.height
        before.getContext('2d')?.drawImage(img, 0, 0)
      }
      ticket(img, index, name, inks)
      if (active) {
        if (moved) {
          const diff = (index - previous.index + 6) % 6
          const sign = diff <= 3 ? 1 : -1
          acts.push(
            before.animate(
              [
                { ...rest, opacity: 1 },
                { transform: 'translateX(' + -sign * 52 + '%) rotate(' + -sign * 12 + 'deg)', opacity: 0 },
              ],
              { duration: 370, easing: 'cubic-bezier(.2,.63,.29,1)' },
            ),
          )
          acts.push(
            img.animate(
              [
                { transform: 'translateX(' + sign * 39 + '%) rotate(' + sign * 9 + 'deg)', opacity: 0 },
                { ...rest, opacity: 1 },
              ],
              { duration: 465, easing: 'cubic-bezier(.12,.73,.21,1)' },
            ),
          )
        } else if (adding) {
          const color = Math.log2(inks ^ previous.inks)
          block.dataset.ink = String(color)
          acts.push(
            block.animate(
              [
                { transform: 'translate(45%,-70%) scale(1.23) rotate(15deg)', opacity: 0 },
                { offset: 0.19, opacity: 1 },
                { offset: 0.33, transform: 'translate(-1%,1%) scale(.97) rotate(-6deg)' },
                { offset: 0.48, transform: 'translate(-1%,1%) scale(1) rotate(-6deg)', opacity: 1 },
                { transform: 'translate(22%,-96%) scale(1.36) rotate(2deg)', opacity: 0 },
              ],
              { duration: 480, easing: 'ease-in-out' },
            ),
          )
          acts.push(
            img.animate(
              [
                { clipPath: 'circle(0% at 50% 47%)', transform: 'scale(.986)' },
                { clipPath: 'circle(80% at 50% 47%)', transform: 'scale(1)' },
              ],
              { duration: 445, delay: 157, fill: 'backwards', easing: 'cubic-bezier(.28,.67,.09,1)' },
            ),
          )
          acts.push(before.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 603 }))
          sound = window.setTimeout(() => cue('seal', 0.38 + color * 0.12), 138)
        } else {
          acts.push(img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320 }))
          acts.push(before.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 321 }))
        }
      } else if (adding) cue('seal', 0.45)
      last.current = { index, inks }
      fail(false)
    } catch {
      lost()
    }
    img.addEventListener('contextlost', lost)
    return () => {
      clearTimeout(sound)
      acts.forEach((animation) => animation.cancel())
      img.removeEventListener('contextlost', lost)
    }
  }, [index, inks, version])

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button) return
    hand.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    ignoreClick.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function lift(e: PointerEvent<HTMLButtonElement>) {
    const p = hand.current
    if (!p || p.id !== e.pointerId) return
    hand.current = undefined
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    ignoreClick.current = e.type !== 'pointerup' || Math.hypot(dx, dy) > 12
    if (e.type === 'pointerup' && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2)
      turn(dx < 0 ? 1 : -1)
  }
  useLayoutEffect(() => {
    const img = visible.current!,
      before = old.current!
    return () => {
      img.width = before.width = 0
      img.height = before.height = 0
    }
  }, [])
  return (
    <div className="ink-desk">
      <div className="ink-paper">
        <button
          className="ink-slip"
          type="button"
          aria-label={
            problem
              ? '重新绘制纪念票'
              : name + '，' + (inks === full ? '四色齐全，轻触看票面光泽' : '印上' + next)
          }
          aria-keyshortcuts="ArrowLeft ArrowRight"
          onPointerDown={start}
          onPointerUp={lift}
          onPointerCancel={lift}
          onLostPointerCapture={lift}
          onClick={(e) => {
            if (ignoreClick.current && e.detail) return
            if (problem) retry((v) => v + 1)
            else if (inks === full) {
              const tail = e.currentTarget.querySelector('.ink-sheen')!
              if (!quiet())
                tail.animate?.(
                  [
                    { backgroundPosition: '100% center', opacity: 0.06 },
                    { offset: 0.47, opacity: 0.65 },
                    { backgroundPosition: '0% center', opacity: 0 },
                  ],
                  { duration: 1260, easing: 'ease-out' },
                )
            } else press()
          }}
        >
          <canvas ref={old} aria-hidden />
          <canvas
            ref={visible}
            data-print={index}
            data-mask={inks}
            width={ticketW}
            height={ticketH}
            role="img"
            aria-label={name + '纪念票'}
          />
          <span className="ink-sheen" aria-hidden />
          <span ref={die} className="ink-die" aria-hidden>
            <i />
          </span>
          {problem && (
            <span className="ink-again">
              <RotateCcw /> 重新绘制
            </span>
          )}
        </button>
      </div>
    </div>
  )
}
