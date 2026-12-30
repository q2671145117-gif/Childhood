import { centre, ease, hold, type Shape, type Focus } from '../montage/sequence.ts'
import type { Clip } from '../filmLab/clip.ts'

export type Options = { shape: Shape; blend: boolean; compact: boolean }
export type Shot = {
  id: number
  image: HTMLCanvasElement
  file: File
  precise?: boolean
  duration: number
  width: number
  height: number
  clip: Clip
  fill: boolean
  focus: Focus
}
export type Cue = { index: number; ms: number }
export type Mix = { front: Cue; back?: Cue; alpha: number }

export const defaults = (): Options => ({ shape: 'wide', blend: true, compact: false })
export const durationMs = (clip: Clip) => Math.round(clip.end * 1000) - Math.round(clip.start * 1000)
export const totalLimit = 30000
export const firstCut = (seconds: number): Clip => {
  if (!Number.isFinite(seconds) || seconds < 1) throw Error('请选用至少 1 秒的本机视频。')
  return { start: 0, end: Math.min(3.5, Math.floor(seconds * 10) / 10) }
}

// Marks are in tenths of a second. The right mark is strictly outside the cut.
// Sliding the whole window is useful for finding a moment in a long recording.
export function crop(
  shot: Pick<Shot, 'clip' | 'duration'>,
  edge: 'start' | 'end' | 'move',
  seconds: number,
  typed = false,
): Clip {
  const { clip, duration } = shot
  if (!Number.isFinite(seconds)) return clip
  const limit = Math.floor(duration * 10)
  const head = Math.round(clip.start * 10),
    tail = Math.round(clip.end * 10)
  const at = Math.round(seconds * 10)
  // A typed time can jump to a distant part of a long recording. Move
  // the other mark along with it if the old interval is out of reach.
  // Dragging a handle always leaves its opposite number pinned.
  if (typed && edge === 'start' && (at >= tail || at < tail - 300)) {
    const start = hold(at, 0, limit - 10)
    return { start: start / 10, end: Math.min(limit, start + tail - head) / 10 }
  }
  if (typed && edge === 'end' && (at <= head || at > head + 300)) {
    const end = hold(at, 10, limit)
    return { start: Math.max(0, end - (tail - head)) / 10, end: end / 10 }
  }
  if (edge === 'end') return { start: clip.start, end: hold(at, head + 10, Math.min(limit, head + 300)) / 10 }
  if (edge === 'start') return { start: hold(at, Math.max(0, tail - 300), tail - 10) / 10, end: clip.end }
  const first = hold(at, 0, limit - (tail - head))
  return { start: first / 10, end: (first + tail - head) / 10 }
}

// Each dissolve consumes the start of the incoming clip only once, including
// the last-to-first join. Anchor both the monitor and the file at the first
// unobscured frame. A short shot always keeps a clean centre.
export function timeline(shots: readonly Pick<Shot, 'clip'>[], blend: boolean) {
  const lengths = shots.map(({ clip }) => durationMs(clip))
  const overlap = blend && shots.length > 1 ? Math.min(500, Math.floor(Math.min(...lengths) / 300) * 100) : 0
  let duration = 0
  const parts = lengths.map((length, i) => {
    const start = duration
    duration += length - overlap
    return { start, end: duration, offset: Math.round(shots[i].clip.start * 1000) }
  })
  function at(ms: number): Mix {
    if (!parts.length || duration <= 0 || !Number.isFinite(ms)) throw Error('请添加片段。')
    const t = ms >= 0 && ms < duration ? ms : ((ms % duration) + duration) % duration
    const index = parts.findIndex((part) => part.end > t)
    const part = parts[index]
    const front = { index, ms: part.offset + overlap + (t - part.start) }
    const into = t - part.end + overlap
    if (into < 0 || !overlap) return { front, alpha: 0 }
    const next = (index + 1) % parts.length
    const back = { index: next, ms: parts[next].offset + into }
    return { front, back, alpha: ease(into / overlap) }
  }
  return { parts, duration, overlap, at }
}
export type Timeline = ReturnType<typeof timeline>

// Coordinates are in the displayed orientation of the phone recording.
type Size = { width: number; height: number }
type Position = [number, number, number, number]
export function place(shot: Size & { fill: boolean; focus: Focus }, out: Size): Position {
  const { width, height } = out
  const focus = shot.fill ? shot.focus : centre()
  const scale = (shot.fill ? Math.max : Math.min)(width / shot.width, height / shot.height) * focus.zoom
  const w = shot.width * scale,
    h = shot.height * scale
  return [(width - w) * focus.x, (height - h) * focus.y, w, h]
}
