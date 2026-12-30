import { useLayoutEffect, useRef, useState } from 'react'
import { painter } from './paint'
import { cutAt, dimensions, project, type Print, type Settings } from './sequence'

export function usePlayhead(prints: Print[], settings: Settings, resume?: { at: number; index: number }) {
  const { shape, seconds } = settings
  const n = prints.length
  const canvas = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const digits = useRef<HTMLSpanElement>(null)
  const at = useRef(resume?.at ?? 0)
  const [tick, touch] = useState(0)
  const [playing, run] = useState(false)
  const [active, set] = useState(resume?.index ?? 0)
  const [lost, hide] = useState(false)
  const renderer = useRef<ReturnType<typeof painter> | null>(null)
  const index = Math.min(active, Math.max(0, n - 1))
  const ready = n > 0

  useLayoutEffect(() => {
    const frame = canvas.current
    if (!frame || !ready) return
    const [w, h] = dimensions(shape, 540)
    frame.width = w
    frame.height = h
    function fail() {
      hide(true)
      run(false)
    }
    function restore() {
      hide(false)
      touch((n) => n + 1)
    }
    const pen = frame.getContext('2d', { alpha: false })
    if (!pen) {
      fail()
      return
    }
    renderer.current = painter(pen)
    frame.addEventListener('contextlost', fail)
    frame.addEventListener('contextrestored', restore)
    hide(false)
    return () => {
      frame.removeEventListener('contextlost', fail)
      frame.removeEventListener('contextrestored', restore)
      renderer.current?.close()
      renderer.current = null
      frame.width = frame.height = 0
    }
  }, [shape, ready])
  useLayoutEffect(() => {
    const tool = renderer.current
    if (!ready || lost || !tool) return
    let timer = 0,
      last = Math.floor(at.current * 24)
    let shown = index
    const start = performance.now() - at.current * 1000
    function present(time: number) {
      at.current = time
      const shot = project(n, seconds, time).current
      if (shot !== shown) {
        shown = shot
        set(shot)
      }
      try {
        tool!.draw(prints, settings, time)
      } catch {
        run(false)
        hide(true)
        return
      }
      if (slider.current) {
        slider.current.value = String(time)
        slider.current.style.setProperty('--at', (time / seconds) * 100 + '%')
        slider.current.setAttribute('aria-valuetext', time.toFixed(1) + ' 秒，第 ' + (shot + 1) + ' 张')
      }
      if (digits.current) digits.current.textContent = time.toFixed(1).padStart(4, '0')
    }
    const draw = (now: number) => {
      if (document.hidden) {
        run(false)
        return
      }
      timer = requestAnimationFrame(draw)
      // Sample the same 24 fps timeline as export. A minimum interval
      // of 1/24s per paint would drop this to 20 fps on a 60 Hz screen.
      const frame = Math.floor(((now - start) * 24) / 1000)
      if (frame <= last) return
      last = frame
      present((frame % (seconds * 24)) / 24)
    }
    const pause = () => {
      if (document.hidden) run(false)
    }
    present(at.current)
    if (playing) timer = requestAnimationFrame(draw)
    document.addEventListener('visibilitychange', pause)
    return () => {
      cancelAnimationFrame(timer)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [prints, settings, tick, lost, playing])

  function seek(time: number, shot?: number) {
    if (shot !== undefined) set(shot)
    run(false)
    at.current = time
    touch((n) => n + 1)
  }
  function show(i: number, count = n, duration = seconds) {
    seek(count ? cutAt(count, duration, i) : 0, i)
  }
  return { canvas, slider, digits, at, playing, run, index, seek, show, lost }
}
