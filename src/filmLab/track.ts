import { maxBytes, type Profile } from './clip'
import { packClip, type Sample } from './container'

export const tooBig = '副本仍超过 15 MB，请缩短片段。'
export const failed = '这台设备无法完成剪辑，请换用其他浏览器或在本机剪好后选片。'

// Both local tools encode a freshly drawn canvas. Match samples to submitted
// frames before sealing a file. A track cannot change AVC configuration mid-cut.
export function silentTrack({ format, config }: Profile, stop: (reason: Error) => void) {
  let bytes = 0
  let avcC: Uint8Array<ArrayBuffer> | undefined
  const samples: Sample[] = []
  const codec = new VideoEncoder({
    error: () => stop(Error(failed)),
    output(chunk, metadata) {
      bytes += chunk.byteLength
      if (bytes > maxBytes) return stop(Error(tooBig))
      const description = metadata?.decoderConfig?.description
      if (description && format === 'MP4') {
        const data = ArrayBuffer.isView(description)
          ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
          : new Uint8Array(description)
        if (avcC && (avcC.length !== data.length || avcC.some((v, i) => v !== data[i])))
          return stop(Error(failed))
        avcC = data.slice()
      }
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ time: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key', data })
    },
  })
  try {
    codec.configure(config)
  } catch (error) {
    if (codec.state !== 'closed') codec.close()
    throw error
  }
  let frames = 0
  let nextKey = 0,
    lastFrame = 0
  return {
    codec,
    get frames() {
      return frames
    },
    get lastFrame() {
      return lastFrame
    },
    encode(canvas: HTMLCanvasElement, time: number) {
      const frame = new VideoFrame(canvas, { timestamp: time * 1000 })
      try {
        const keyFrame = time >= nextKey
        codec.encode(frame, { keyFrame })
        if (keyFrame) nextKey = time + 1500
        frames++
        lastFrame = time
      } finally {
        frame.close()
      }
    },
    finish(duration: number) {
      codec.close()
      if (
        frames !== samples.length ||
        (duration > 1000 && frames < 2) ||
        (format === 'MP4' && avcC?.[0] !== 1)
      )
        throw Error(failed)
      const result = packClip(config.width, config.height, duration, samples, avcC)
      if (result.size > maxBytes) throw Error(tooBig)
      samples.length = 0
      return result
    },
    dispose() {
      if (codec.state !== 'closed') codec.close()
      samples.length = 0
    },
  }
}
