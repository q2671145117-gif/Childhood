import { deadline } from '../network'
import { filmProfile, type Profile } from './clip'
import { silentTrack } from './track'

type Progress = (percent: number) => void
type Image = (ms: number, fraction: number) => void | Promise<void>
type Studio = (c: CanvasRenderingContext2D, onDispose: (fn: () => void) => void) => Image

// Illustrated films and photo montages advance by frame number, never by wall time.
// Yield to touch and paint every two frames. The watchdog covers the worker,
// encoder and compositor, including a tab that disappears mid-export.
export async function animate(
  sizes: [number, number][],
  period: number,
  signal: AbortSignal,
  progress: Progress,
  prepare: Studio,
) {
  const probe = deadline(12000, signal)
  let profile: Profile | null = null
  for (const [w, h] of sizes) {
    profile = await filmProfile(w, h, probe)
    if (profile) break
  }
  if (!profile) return null
  signal.throwIfAborted()
  if (document.hidden) throw Error('hidden')
  const surface = document.createElement('canvas')
  const cleanup: (() => void)[] = []
  let reject!: (e: Error) => void
  const failed = new Promise<never>((_, no) => {
    reject = no
  })
  let timer = 0,
    raf = 0
  const stop = () => reject(Error('stopped'))
  const interrupted = () => {
    if (document.hidden) stop()
  }
  let track: ReturnType<typeof silentTrack> | undefined
  const count = Math.round((period * (profile.config.framerate ?? 24)) / 1000)
  try {
    const { width, height } = profile.config
    surface.width = width
    surface.height = height
    const frame = surface.getContext('2d', { alpha: false })
    if (!frame) throw Error('canvas')
    const draw = prepare(frame, (fn) => cleanup.push(fn))
    track = silentTrack(profile, reject)
    signal.addEventListener('abort', stop, { once: true })
    document.addEventListener('visibilitychange', interrupted)
    for (let i = 0; i < count; i++) {
      if (i % 2 === 0 || track.codec.encodeQueueSize > 3) {
        window.clearTimeout(timer)
        timer = window.setTimeout(stop, 12000)
        progress(Math.floor((99 * i) / count))
        do {
          await Promise.race([
            failed,
            new Promise<void>((paint) => {
              raf = requestAnimationFrame(() => paint())
            }),
          ])
        } while (track.codec.encodeQueueSize > 3)
      }
      signal.throwIfAborted()
      const time = (i * period) / count
      const painting = draw(time, i / count)
      if (painting) await Promise.race([failed, painting])
      signal.throwIfAborted()
      if (frame.isContextLost?.()) throw Error('canvas')
      track.encode(surface, Math.round(time))
    }
    await Promise.race([failed, track.codec.flush()])
    return track.finish(period)
  } finally {
    signal.removeEventListener('abort', stop)
    document.removeEventListener('visibilitychange', interrupted)
    window.clearTimeout(timer)
    cancelAnimationFrame(raf)
    track?.dispose()
    surface.width = surface.height = 0
    for (const dispose of cleanup) dispose()
  }
}
