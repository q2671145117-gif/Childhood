import { animate } from '../filmLab/animation'
import { inspect, interrupted, unsupported } from '../filmLab/inspect'
import { dimensions, limit } from '../montage/sequence'
import { abortable, deadline } from '../network'
import { drawPhoto, projection, type Layer } from './canvas'
import { eligible, local, seek, type Reader } from './media'
import { timeline, travel, totalLimit, type Mix, type Shot, type Options, type Cue } from './timeline'

type Decoder = Awaited<ReturnType<(typeof import('./decoder'))['decoder']>>
type Channel = { draw: (layer: Layer, ms: number) => Promise<void>; close: () => void }

function run(clock: Mix[], start: number, index: number) {
  const times: number[] = []
  for (let i = start; i < clock.length; i++) {
    const { front, back } = clock[i]
    const cue = front.index === index ? front : back?.index === index ? back : undefined
    if (!cue) break
    times.push((cue.ms + 0.01) / 1000)
  }
  return times
}

async function channel(
  shot: Shot,
  clock: Mix[],
  start: number,
  index: number,
  signal: AbortSignal,
): Promise<Channel> {
  if (shot.still)
    return {
      async draw(layer) {
        drawPhoto(shot.image, layer)
      },
      close() {},
    }
  const file = shot.file
  let native: Reader | undefined = shot.precise ? undefined : await local(file, signal).catch(() => undefined)
  signal.throwIfAborted()
  let frames: Decoder
  if (eligible(file) && shot.width * shot.height <= 4096 * 2160) {
    const module = await abortable(import('./decoder'), deadline(3500, signal)).catch(() => null)
    signal.throwIfAborted()
    frames = await module
      ?.decoder(shot, native?.video, run(clock, start, index), signal)
      .catch(() => undefined)
    signal.throwIfAborted()
    if (frames) {
      native?.close()
      native = undefined
    }
  }
  function close() {
    frames?.close()
    native?.close()
  }
  async function draw(layer: Layer, ms: number) {
    signal.throwIfAborted()
    if (frames) {
      try {
        await frames.draw(layer, ms)
        return
      } catch {
        frames.close()
        frames = undefined
        signal.throwIfAborted()
        // A decode error or time discontinuity should cost at most this
        // run its fast path. Repaint this exact frame with the native reader.
        layer.ctx.fillStyle = '#252425'
        layer.ctx.fillRect(0, 0, layer.ctx.canvas.width, layer.ctx.canvas.height)
      }
    }
    if (shot.precise) throw Error('未能准确读取所选画面。请重试或换用其他浏览器。')
    native ??= await local(file, signal)
    const { video } = native
    await seek(video, ms, signal)
    signal.throwIfAborted()
    if (shot.width !== video.videoWidth || shot.height !== video.videoHeight)
      throw Error('原片画幅有变化，请换一段视频。')
    layer.ctx.drawImage(video, ...layer.area)
  }
  return { draw, close }
}

export async function splice(
  shots: readonly Shot[],
  settings: Options,
  stop: AbortSignal,
  progress: (n: number) => void,
) {
  const board = timeline(shots, settings.blend)
  if (!shots.length || shots.length > limit || board.duration < 1000 || board.duration > totalLimit)
    throw Error('请把成片控制在 1 到 30 秒内。')
  const box = dimensions(settings.shape, settings.compact ? 540 : 720)
  const movie = await animate(
    [box],
    board.duration,
    stop,
    (n) => progress(Math.min(98, n)),
    (ctx, dispose, frames) => {
      const { begin, finish, close } = projection(ctx)
      const active = new Map<number, Channel>()
      const controller = new AbortController()
      const { signal } = controller
      dispose(() => {
        controller.abort()
        for (const reader of active.values()) reader.close()
        active.clear()
        close()
      })
      const clock = Array.from({ length: frames }, (_, i) => board.at((i * board.duration) / frames))
      let frame = 0
      const paint = async ({ index, ms }: Cue, alpha?: number) => {
        let source = active.get(index)
        const shot = shots[index]
        if (!source) {
          source = await channel(shot, clock, frame, index, signal)
          signal.throwIfAborted()
          active.set(index, source)
        }
        const layer = begin(shot, alpha !== undefined, travel(shot, ms, shots.length === 1))
        await source.draw(layer, ms)
        signal.throwIfAborted()
        finish(layer, alpha)
      }
      return async () => {
        const { front, back, alpha } = clock[frame]
        for (const [index, reader] of active) {
          if (index === front.index || index === back?.index) continue
          reader.close()
          active.delete(index)
        }
        await paint(front)
        if (back) await paint(back, alpha)
        frame++
      }
    },
  )
  if (!movie) throw Error(unsupported)
  stop.throwIfAborted()
  progress(99)
  await inspect(movie, box, board.duration / 1000, stop)
  stop.throwIfAborted()
  if (document.hidden) throw Error(interrupted)
  return new File(
    [movie],
    '童年片段-' +
      box.join('×') +
      '-' +
      board.duration / 1000 +
      's.' +
      (movie.type === 'video/mp4' ? 'mp4' : 'webm'),
    { type: movie.type },
  )
}
