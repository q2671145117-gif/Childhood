import { TileProof } from './ProofLoss'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { dateCover, monthText, weekdays } from './days'
import type { Photo } from './types'
import './calendarSheet.css'

type Props = {
  month: string
  months: string[]
  groups: Map<string, Photo[]>
  marker?: string
  expanded?: boolean
  select: (month: string) => void
}

function Glimpse({ photos, column }: { photos: Photo[]; column: number }) {
  const cover = dateCover(photos)
  return (
    <span aria-hidden className="calendar-print" style={{ left: (3 - column) * 16 }}>
      <TileProof photo={cover} src={cover.thumb} alt="" decoding="async" />
      <time dateTime={cover.date}>{cover.date.slice(5).replace('-', ' . ')}</time>
      <small>{photos.length} 张</small>
    </span>
  )
}

export function CalendarSheet({ month, months, groups, marker, expanded, select }: Props) {
  const [year, number] = month.split('-').map(Number)
  const start = new Date(year, number - 1, 1).getDay()
  const length = new Date(year, number, 0).getDate()
  const index = months.indexOf(month)
  const sheet = useRef<HTMLDivElement>(null)
  const pending = useRef<'first' | 'last' | null>(null)
  const finger = useRef<{ id: number; x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const [peek, show] = useState('')
  const previous = useRef(month)

  useLayoutEffect(() => {
    const el = sheet.current!
    if (previous.current !== month && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const direction = previous.current < month ? 1 : -1
      el.animate(
        [
          {
            transform:
              'perspective(750px) translateX(' + direction * 11 + 'px) rotateY(' + direction * 7 + 'deg)',
            opacity: 0.35,
          },
          { transform: 'perspective(750px) translateX(0) rotateY(0deg)', opacity: 1 },
        ],
        { duration: 420, easing: 'cubic-bezier(.16,.72,.22,1)' },
      )
    }
    previous.current = month
    show('')
    if (pending.current) {
      const days = el.querySelectorAll('a')
      days[pending.current === 'first' ? 0 : days.length - 1]?.focus({ preventScroll: true })
      pending.current = null
    }
  }, [month, expanded])

  function turn(direction: number, focus = false) {
    const to = months[index - direction]
    if (!to) return
    if (focus) pending.current = direction > 0 ? 'first' : 'last'
    select(to)
  }

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    const days = [...e.currentTarget.querySelectorAll('a')]
    const here = days.indexOf(e.target as HTMLAnchorElement)
    if (here < 0) return
    if (e.key === 'Escape') return show('')
    const step = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) ? -1 : 1
    let next = here + step
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = days.length - 1
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Search in the requested direction, skipping empty days and weeks.
      while (days[next] && Math.abs(Number(days[next].dataset.day) - Number(days[here].dataset.day)) < 7)
        next += step
    } else if (e.key === 'PageUp' || e.key === 'PageDown') next = -1
    else if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    if (days[next]) days[next].focus()
    else turn(step, true)
  }

  return (
    <div
      ref={sheet}
      className={'ar-days' + (expanded ? ' ar-expanded' : '')}
      role="group"
      aria-label="拍摄日，方向键浏览，翻页键切换月份"
      onKeyDown={keys}
      onPointerDown={(e) => {
        swiped.current = false
        finger.current =
          e.pointerType === 'touch' && e.isPrimary && months.length > 1
            ? { id: e.pointerId, x: e.clientX, y: e.clientY }
            : null
      }}
      onPointerCancel={() => {
        finger.current = null
      }}
      onPointerUp={(e) => {
        const from = finger.current
        if (from?.id !== e.pointerId) return
        finger.current = null
        const dx = e.clientX - from.x
        const dy = e.clientY - from.y
        swiped.current = Math.hypot(dx, dy) > 10
        if (Math.abs(dx) > Math.max(38, Math.abs(dy) * 1.5)) turn(dx < 0 ? 1 : -1)
      }}
      onClickCapture={(e) => {
        if (swiped.current && e.detail) e.preventDefault()
      }}
    >
      {weekdays.map((day) => (
        <small key={day}>{day}</small>
      ))}
      {Array.from({ length: start }, (_, i) => (
        <span key={'blank' + i} />
      ))}
      {Array.from({ length }, (_, i) => {
        const date = month + '-' + String(i + 1).padStart(2, '0')
        const photos = groups.get(date)
        if (!photos?.length) return <span key={date}>{i + 1}</span>
        return (
          <a
            key={date}
            data-day={i + 1}
            aria-current={marker === date || undefined}
            href={'#/dates/' + date}
            aria-label={monthText(month) + ' ' + (i + 1) + ' 日，' + photos.length + ' 张照片'}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') show(date)
            }}
            onPointerLeave={() => show('')}
            onFocus={(e) => {
              if (e.currentTarget.matches(':focus-visible')) show(date)
            }}
            onBlur={() => show('')}
          >
            {i + 1}
            {peek === date && <Glimpse photos={photos} column={(start + i) % 7} />}
          </a>
        )
      })}
    </div>
  )
}
