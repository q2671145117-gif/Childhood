import { BlobSource, Input, MP4, QTFF, VideoSampleSink, type VideoSample } from 'mediabunny'
import { localTrack } from '../filmLab/sequence'
import { firstCut, type Shot } from './timeline'
import type { Layer } from './canvas'
import { centre } from '../montage/sequence'
import { poster, posterTime } from './media'

// Only used if the local player rejects a readable MP4 or reports a frame
// far from its own playhead. Never assume a "seeked" event shows the cut.
async function open(file: File, signal: AbortSignal) {
  signal.throwIfAborted()
  const input = new Input({
    formats: [MP4, QTFF],
    source: new BlobSource(file, { maxCacheSize: 4 * 1024 * 1024 }),
  })
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    input.dispose()
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error()
    const width = await track.getDisplayWidth()
    const height = await track.getDisplayHeight()
    const duration = await track.getDurationFromMetadata()
    if (!duration || !Number.isFinite(duration) || width * height > 4096 * 2160 || width <= 0 || height <= 0)
      throw Error()
    const clip = firstCut(duration)
    const valid = await localTrack(input, { width, height }, undefined, clip)
    signal.throwIfAborted()
    if (!valid) throw Error()
    return { width, height, duration, clip, sink: new VideoSampleSink(valid), close }
  } catch (error) {
    close()
    throw error
  }
}

export async function recover(file: File, id: number, signal: AbortSignal): Promise<Shot> {
  const { width, height, duration, clip, sink, close } = await open(file, signal)
  try {
    const sample = await sink.getSample(posterTime(duration) / 1000)
    if (!sample) throw Error()
    try {
      signal.throwIfAborted()
      const ctx = poster(width, height)
      sample.draw(ctx, 0, 0, ctx.canvas.width, ctx.canvas.height)
      return {
        id,
        file,
        image: ctx.canvas,
        width,
        height,
        duration,
        clip,
        focus: centre(),
        fill: false,
        precise: true,
      }
    } finally {
      sample.close()
    }
  } finally {
    close()
  }
}

export async function stills(file: File, tiles: NodeListOf<HTMLCanvasElement>, signal: AbortSignal) {
  const { sink, duration, width, height, close } = await open(file, signal)
  try {
    const remaining = [...tiles]
      .map((cell, i) => ({ cell, at: ((i + 0.5) * duration) / tiles.length }))
      .filter(({ cell }) => !cell.dataset.ready)
    let i = 0
    const scale = Math.min(1, 160 / width, 96 / height)
    for await (const sample of sink.samplesAtTimestamps(remaining.map(({ at }) => at))) {
      const tile = remaining[i++].cell
      if (!sample) continue
      try {
        signal.throwIfAborted()
        tile.width = Math.round(width * scale)
        tile.height = Math.round(height * scale)
        const ctx = tile.getContext('2d')
        if (!ctx) return
        sample.draw(ctx, 0, 0, tile.width, tile.height)
        tile.dataset.ready = 'true'
      } finally {
        sample.close()
      }
    }
  } finally {
    close()
  }
}

export async function preciseMonitor(file: File, signal: AbortSignal) {
  const { sink, close: dispose, duration } = await open(file, signal)
  let sample: VideoSample | undefined
  let frames: ReturnType<VideoSampleSink['samplesAtTimestamps']> | undefined
  let next = 0
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    sample?.close()
    sample = undefined
    void frames?.return().catch(() => {})
    dispose()
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', close, { once: true })
  const reset = async () => {
    await frames?.return()
    frames = undefined
    signal.throwIfAborted()
  }
  function* times(start: number) {
    for (let i = 0; start + i / 24 < Math.min(duration, start + 30.1); i++) yield start + i / 24
  }
  async function read(ms: number, moving: boolean) {
    const time = Math.min((ms + 0.01) / 1000, duration - 0.00001)
    const fresh = sample && sample.timestamp <= time && sample.timestamp + sample.duration > time
    if (!moving && frames) await reset()
    if (!fresh) {
      sample?.close()
      sample = undefined
      if (!moving) {
        sample = (await sink.getSample(time)) ?? undefined
      } else {
        if (!frames || time < next - 0.055 || time > next + 0.15) {
          await reset()
          frames = sink.samplesAtTimestamps(times(time))
          next = time
        }
        do {
          sample?.close()
          sample = (await frames.next()).value || undefined
          next += 1 / 24
        } while (!signal.aborted && sample && next < time - 0.005)
        // An off-grid final timestamp may fall just past the last 24 Hz tick.
        if (!sample && !closed && !signal.aborted) sample = (await sink.getSample(time)) ?? undefined
      }
    }
    if (signal.aborted || closed) {
      sample?.close()
      sample = undefined
      throw Error()
    }
    const frame = sample
    if (!frame || frame.timestamp > time + 0.05 || frame.timestamp + frame.duration < time - 0.1)
      throw Error()
    return (layer: Layer) => frame.draw(layer.ctx, ...layer.area)
  }
  return { read, close }
}
