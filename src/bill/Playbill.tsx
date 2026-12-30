import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Play } from 'lucide-react'
import { cue } from '../cue'
import { interrupted, mod } from '../useTrack'
import type { Reel } from './lineup'
import { Horizon } from './Horizon'
import './playbill.css'

const number = (i: number) => String(i).padStart(2, '0')

type Props = {
  list: Reel[]
  initial?: Reel['scene']
  run: (film: Reel) => void
  children: ReactNode
}

export function Playbill({ list, initial, run, children }: Props) {
  const [scene, choose] = useState(initial)
  const index = Math.max(
    0,
    list.findIndex((f) => f.scene === scene),
  )
  const reel = list[index]
  const touch = useRef<{ x: number; y: number; id: number } | null>(null)
  const last = useRef(1)
  const many = list.length > 1
  const roll = (step: number) => {
    if (!many || interrupted()) return
    last.current = step
    choose(list[mod(index + step, list.length)].scene)
    cue('paper')
  }
  useEffect(() => {
    if (!many) return
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.isComposing ||
        interrupted() ||
        (event.target as Element)?.closest?.('.top, input, select, textarea, [contenteditable]')
      )
        return
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      roll(event.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const dates =
    reel.from === reel.until
      ? reel.from.replaceAll('-', '.')
      : [reel.from, reel.until].map((d) => d.replaceAll('-', '.')).join('  —  ')
  return (
    <div
      className="screen-leader bill"
      role="group"
      aria-label="放映单"
      data-theme={reel.scene}
      onPointerDown={(e) => {
        if (!many || !e.isPrimary || e.button || interrupted() || (e.target as Element).closest('a,button'))
          return
        e.currentTarget.setPointerCapture(e.pointerId)
        touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
      }}
      onPointerUp={(e) => {
        const start = touch.current
        if (!start || start.id !== e.pointerId) return
        touch.current = null
        const dx = e.clientX - start.x
        if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(e.clientY - start.y) * 1.15) roll(dx < 0 ? 1 : -1)
      }}
      onLostPointerCapture={() => (touch.current = null)}
      onPointerCancel={() => (touch.current = null)}
    >
      <div className="bill-image" key={scene} data-left={last.current < 0 || undefined}>
        <Horizon scene={reel.scene} />
      </div>
      <div className="bill-meta" aria-hidden>
        <i>Star Cinema</i>
        <span>✦　放映单　✦</span>
        <em>
          {number(index + 1)} {many ? ' / ' + number(list.length) : ''}
        </em>
      </div>
      <div className="bill-poster" aria-live="polite" aria-atomic>
        <div key={reel.scene}>
          <h2>{reel.title}</h2>
          <p>
            {reel.note} <b>·</b> {reel.ids.length} 张
          </p>
          <span>{dates}</span>
        </div>
      </div>
      {many && (
        <>
          <button className="bill-prev" aria-label="上一场" onClick={() => roll(-1)}>
            <ArrowLeft />
          </button>
          <button className="bill-next" aria-label="下一场" onClick={() => roll(1)}>
            <ArrowRight />
          </button>
        </>
      )}
      <div className="bill-actions">
        <button className="bill-project" onClick={() => run(reel)}>
          <Play size={14} fill="currentColor" />
          一键放映
        </button>
        {children}
      </div>
    </div>
  )
}
