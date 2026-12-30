// A local export or an inaccurate native preview can use the file's
// timestamps. Keep only one sequential run and one presented sample.
import { BlobSource, Input, MP4, QTFF, VideoSampleSink } from 'mediabunny'
import { localTrack } from '../filmLab/sequence'
import { makeSurface } from '../filmLab/surface'
import type { Layer } from './canvas'
import type { Recording } from './timeline'

export async function decoder(
  shot: Recording,
  player: HTMLVideoElement | undefined,
  times: number[],
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const input = new Input({
    formats: [MP4, QTFF],
    source: new BlobSource(shot.file, { maxCacheSize: 4 * 1024 * 1024 }),
  })
  const surface = makeSurface(signal)
  let frames: ReturnType<VideoSampleSink['samplesAtTimestamps']> | undefined
  let done = false
  const close = () => {
    if (done) return
    done = true
    signal.removeEventListener('abort', close)
    void frames?.return().catch(() => {})
    surface.release()
    input.dispose()
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    const track = await localTrack(input, shot, player, shot.clip)
    signal.throwIfAborted()
    if (!track) {
      close()
      return
    }
    frames = new VideoSampleSink(track).samplesAtTimestamps(times)
    let position = 0
    async function draw(layer: Layer, ms: number) {
      const time = times[position++]
      if (!Number.isFinite(time) || Math.abs(time * 1000 - ms) > 0.1) throw Error()
      const sample = (await frames!.next()).value
      if (!sample) throw Error()
      try {
        signal.throwIfAborted()
        if (
          sample.displayWidth !== shot.width ||
          sample.displayHeight !== shot.height ||
          !(
            sample.timestamp <= time + 0.001 &&
            sample.timestamp >= time - Math.max(0.1, sample.duration + 0.003)
          )
        )
          throw Error()
        await surface.draw(sample, layer.ctx, layer.area)
      } finally {
        sample.close()
      }
    }
    return { close, draw }
  } catch (error) {
    close()
    throw error
  }
}
