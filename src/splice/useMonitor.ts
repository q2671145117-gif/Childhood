import { useLayoutEffect, useRef, useState } from 'react'
import { dimensions, hold, type Shape } from '../montage/sequence'
import { monitor, type Monitor } from './preview'
import type { Cue, Shot, Timeline } from './timeline'

export function useMonitor(
  shots: Shot[],
  board: Timeline,
  shape: Shape,
  busy: boolean,
  resume?: { at: number; index: number; solo?: number },
) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const digits = useRef<HTMLSpanElement>(null)
  const at = useRef(resume?.at ?? 0)
  const [active, select] = useState(resume?.index ?? 0)
  const [playing, play] = useState(false)
  const [single, focus] = useState<Cue | undefined>(() =>
    resume?.solo === undefined ? undefined : { index: resume.index, ms: resume.solo },
  )
  const [tick, touch] = useState(0)
  const [retry, reload] = useState(0)
  const [lost, hide] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)
  const device = useRef<Monitor | undefined>(undefined)
  const ready = !!shots.length
  const index = hold(active, 0, Math.max(0, shots.length - 1))

  function run(next: boolean) {
    if (next) focus(undefined)
    play(next)
  }
  function seek(time: number, i?: number, solo?: number) {
    run(false)
    at.current = Math.max(time, 0)
    if (i !== undefined) select(i)
    focus(i !== undefined && solo !== undefined ? { index: i, ms: solo } : undefined)
    touch((n) => n + 1)
  }
  const show = (i: number) => seek(board.parts[i].start / 1000, i)

  useLayoutEffect(() => {
    const check = () => {
      if (document.hidden) play(false)
      setVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
  useLayoutEffect(() => {
    const node = canvas.current
    if (!node || !ready || !visible || busy) return
    const [w, h] = dimensions(shape, 540)
    if (node.width !== w || node.height !== h) {
      node.width = w
      node.height = h
    }
    function fail() {
      play(false)
      hide(true)
    }
    const restore = () => reload((n) => n + 1)
    const ctx = node.getContext('2d', { alpha: false })
    if (!ctx) {
      fail()
      return
    }
    let previous = -1
    device.current = monitor(
      ctx,
      (ms, i) => {
        if (i !== previous) {
          select(i)
          previous = i
        }
        const seconds = ms / 1000
        at.current = seconds
        if (slider.current) {
          slider.current.value = String(seconds)
          slider.current.style.setProperty('--at', (seconds / Number(slider.current.max)) * 100 + '%')
          slider.current.setAttribute('aria-valuetext', seconds.toFixed(1) + ' 秒，第 ' + (i + 1) + ' 段')
        }
        if (digits.current) digits.current.textContent = seconds.toFixed(1).padStart(4, '0')
      },
      fail,
    )
    hide(false)
    node.addEventListener('contextlost', fail)
    node.addEventListener('contextrestored', restore)
    return () => {
      node.removeEventListener('contextlost', fail)
      node.removeEventListener('contextrestored', restore)
      device.current?.destroy()
      device.current = undefined
    }
  }, [shape, ready, visible, busy, retry])
  useLayoutEffect(() => {
    if (!board.duration) return
    const ms = hold(at.current * 1000, 0, board.duration - 1)
    device.current?.show({ shots, board, ms, playing, single })
  }, [shots, board, tick, shape, visible, busy, retry, playing, single])
  return {
    canvas,
    slider,
    digits,
    at,
    playing,
    run,
    index,
    seek,
    show,
    lost,
    single,
    retry: () => reload((n) => n + 1),
  }
}
