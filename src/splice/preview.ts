import { drawPhoto, projection, type Layer } from './canvas'
import { accurate, eligible, local, posterTime, seek, type Reader } from './media'
import { travel, type Cue, type Mix, type Shot, type Timeline } from './timeline'

type Request = {
  shots: Shot[]
  board: Timeline
  playing: boolean
  ms: number
  single?: Cue
}
type Slot = {
  reader?: Reader
  stream?: Awaited<ReturnType<(typeof import('./accurate'))['preciseMonitor']>>
  file: File
  manual: boolean
}
export type Monitor = ReturnType<typeof monitor>

// Treat a poster as a view of this cut. When the old still falls outside
// the selection, borrow a frame already decoded by the monitor. No extra
// player or seek, no bitmap for each undo entry, no flashing on playback.
const posters = new WeakMap<HTMLCanvasElement, number>()
function proof(shot: Shot, ms: number, draw: (layer: Layer) => void) {
  if (shot.still) return
  const { image, clip } = shot
  const from = clip.start * 1000,
    until = clip.end * 1000
  const previous = posters.get(image)
  if (previous !== undefined && previous >= from && previous < until) return
  if (previous === undefined && !from) {
    posters.set(image, posterTime(shot.duration))
    return
  }
  if (ms < from || ms >= until || !image.width || !image.height) return
  const ctx = image.getContext('2d')
  if (!ctx || ctx.isContextLost?.()) return
  draw({ ctx, area: [0, 0, image.width, image.height] })
  posters.set(image, ms)
  image.dispatchEvent(new Event('change'))
}

// The monitor may be repainted hundreds of times during a scrub. Coalesce
// rapid edits, retaining only the visible cut and the cut dissolving into it.
export function monitor(
  ctx: CanvasRenderingContext2D,
  update: (ms: number, index: number) => void,
  lost: () => void,
) {
  const { begin, finish, close } = projection(ctx)
  const stop = new AbortController()
  const { signal } = stop
  const readers = new Map<number, Slot>()
  let raf = 0
  let pending: Request | undefined
  let drawing = false
  let request = 0
  let previous = 0

  async function source(cue: Cue, shot: Shot, playing: boolean, version: number) {
    if (shot.still) return (layer: Layer) => drawPhoto(shot.image, layer)
    const slot: Slot = readers.get(shot.id) ?? { file: shot.file, manual: false }
    if (!readers.has(shot.id)) readers.set(shot.id, slot)
    if (!slot.stream && !shot.precise) {
      try {
        slot.reader ??= await local(shot.file, signal)
        const { video } = slot.reader
        if (video.error) throw Error()
        if (
          !playing ||
          video.paused ||
          video.readyState < 2 ||
          Math.abs(video.currentTime * 1000 - cue.ms) > 112
        )
          await seek(video, cue.ms, signal)
        signal.throwIfAborted()
        if (version === request && playing && video.paused && !slot.manual) {
          void video.play().catch(() => {
            slot.manual = true
          })
        }
        return (layer: Layer) => layer.ctx.drawImage(video, ...layer.area)
      } catch (error) {
        slot.reader?.close()
        slot.reader = undefined
        signal.throwIfAborted()
        if (!eligible(shot.file)) throw error
      }
    }
    if (!slot.stream) {
      const module = await accurate(signal)
      slot.stream = await module.preciseMonitor(shot.file, signal)
    }
    return slot.stream.read(cue.ms, playing)
  }

  async function draw({ shots, board, single, ms, playing }: Request, version: number) {
    const mix: Mix = single ? { front: single, alpha: 0 } : board.at(ms)
    const { front, back, alpha } = mix
    const a = shots[front.index],
      b = back && shots[back.index]
    for (const [id, slot] of readers) {
      if ((slot.file === a.file && id === a.id) || (slot.file === b?.file && id === b?.id)) continue
      slot.reader?.close()
      slot.stream?.close()
      readers.delete(id)
    }
    const [first, next] = await Promise.all([
      source(front, a, playing, version),
      back && b ? source(back, b, playing, version) : undefined,
    ])
    if (signal.aborted || version !== request) return
    if (ctx.isContextLost?.()) throw Error()
    const base = begin(a, false, travel(a, front.ms, shots.length === 1))
    first(base)
    finish(base)
    if (back && b && next) {
      const layer = begin(b, true, travel(b, back.ms, false))
      next(layer)
      finish(layer, alpha)
    }
    proof(a, front.ms, first)
    if (back && b && next) proof(b, back.ms, next)
    update(ms, back && alpha >= 0.5 ? back.index : front.index)
  }
  function tick(now: number) {
    if (signal.aborted || drawing || !pending) return
    const task = pending
    const version = request
    pending = undefined
    if (task.playing && previous) {
      task.ms = (task.ms + Math.max(0, Math.min(120, now - previous))) % task.board.duration
    }
    previous = task.playing ? now : 0
    drawing = true
    draw(task, version)
      .then(() => {
        if (version === request && task.playing) pending = task
      })
      .catch(() => {
        if (!signal.aborted && version === request) {
          destroy()
          lost()
        }
      })
      .finally(() => {
        drawing = false
        if (!signal.aborted && pending) raf = requestAnimationFrame(tick)
      })
  }
  function show(task: Request) {
    pending = task
    previous = 0
    request++
    if (!task.playing) for (const { reader } of readers.values()) reader?.video.pause()
    if (!drawing) {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(tick)
    }
  }
  function destroy() {
    stop.abort()
    cancelAnimationFrame(raf)
    readers.clear()
    close()
  }
  return { show, destroy }
}
