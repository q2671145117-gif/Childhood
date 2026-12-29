import { abortable, deadline } from '../../network'
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useMovie } from '../../filmLab/useMovie'
import type { Picture, Point } from './paper'
import { fps, period, tide } from './tide'

type Canvas = RefObject<HTMLCanvasElement | null>

// The visitor switches between the actual paper negative and its moving
// version without losing their composition, postmark or full-resolution PNG.
export function useCardFilm(
  picture: Picture | undefined,
  spot: Point | undefined,
  print: Canvas,
  mark: Canvas,
) {
  const [active, animate] = useState(false)
  const [previewFailed, warn] = useState(false)
  const movie = useMovie(picture, spot)
  const { result, busy, progress, file, supported, stop } = movie
  useLayoutEffect(() => {
    if (!picture) {
      animate(false)
      warn(false)
    }
  }, [picture])
  const still = useCallback(() => {
    stop()
    animate(false)
    warn(true)
  }, [stop])
  async function create() {
    const page = print.current
    const postmark = mark.current
    const root = page?.closest('dialog')
    if (!picture || !active || !root || !page || !postmark) return
    await movie.create('小小的镜头·十秒海风', root, async (signal, report) => {
      const { makeFilm } = await abortable(import('./animate'), deadline(15000, signal))
      signal.throwIfAborted()
      return makeFilm(picture, page, postmark, spot, signal, report)
    })
  }
  const note = !supported
    ? '本机可预览动态，保存为图片'
    : file
      ? '已生成 · 10 秒 · ' + file.size
      : result === 'failed'
        ? '短片生成失败，可重试或保存图片'
        : result === 'stopped'
          ? '已停止生成，明信片已保留'
          : '10 秒无声循环，点画面可盖邮戳'
  return {
    active,
    busy,
    progress,
    still,
    previewFailed,
    ready: !!file,
    create,
    note,
    supported,
    toggle: () => {
      if (!busy) {
        warn(false)
        animate((v) => !v)
      }
    },
    label: movie.label,
  }
}

export function LivingCard({
  picture,
  paused,
  unavailable,
}: {
  picture: Picture
  paused: boolean
  unavailable: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef(0)
  const onError = useRef(unavailable)
  useLayoutEffect(() => {
    onError.current = unavailable
  })
  useLayoutEffect(() => {
    const el = ref.current!
    if (paused) return
    const ctx = el.getContext('2d')
    if (!ctx) {
      onError.current()
      return
    }
    const { portrait } = picture.view
    let animation = 0,
      prior = 0,
      deadline = 0
    const fit = () => {
      const factor = portrait ? 32 : 47
      const n = Math.min(
        portrait ? 22 : 24,
        Math.max(10, Math.ceil((el.clientWidth * Math.min(Math.max(1.4, devicePixelRatio), 2)) / factor)),
      )
      el.width = factor * n
      el.height = (portrait ? 49 : 34) * n
      tide(ctx, picture, elapsed.current / period)
    }
    const draw = (now: number) => {
      if (!prior) {
        prior = now
        deadline = now + 1000 / fps
      }
      if (now + 0.5 >= deadline) {
        deadline = Math.max(deadline + 1000 / fps, now + 1)
        elapsed.current = (elapsed.current + Math.min(now - prior, 100)) % period
        prior = now
        try {
          tide(ctx, picture, elapsed.current / period)
        } catch {
          onError.current()
          return
        }
      }
      animation = requestAnimationFrame(draw)
    }
    const sync = () => {
      cancelAnimationFrame(animation)
      if (!document.hidden) {
        prior = 0
        animation = requestAnimationFrame(draw)
      }
    }
    const observer = new ResizeObserver(() => {
      try {
        fit()
      } catch {
        onError.current()
      }
    })
    observer.observe(el)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      cancelAnimationFrame(animation)
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [picture, paused])
  return <canvas className="card-moving" aria-hidden ref={ref} />
}
