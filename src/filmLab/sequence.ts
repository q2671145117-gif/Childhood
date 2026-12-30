// For local MP4 / MOV export and recovery of inaccurate native previews.
// Let the file feed a bounded decoder, independent of display
// cadence. No URLs, audio tracks, source metadata or original samples are
// passed to the output encoder.
import { BlobSource, Input, MP4, QTFF, VideoSampleSink, type VideoSample } from 'mediabunny'
import { blendSteps, overlap, type Clip, type Source } from './clip'
import { placement, type Camera } from './framing'
import { makeSurface } from './surface'

export async function localTrack(
  input: Input,
  source: Pick<Source, 'width' | 'height'>,
  player: HTMLVideoElement | undefined,
  clip: Clip,
) {
  const tracks = await input.getVideoTracks()
  if (tracks.length !== 1) return null
  const [track] = tracks
  if (
    (await track.getCodec()) !== 'avc' ||
    (await track.getDisplayWidth()) !== source.width ||
    (await track.getDisplayHeight()) !== source.height ||
    (await track.hasHighDynamicRange()) ||
    (await track.canBeTransparent()) ||
    !(await track.canDecode())
  )
    return null

  // Untagged SD recordings may use BT.601 in the native preview but
  // BT.709 in a standalone decoder. Fill only the missing colour tags
  // from that preview. This track belongs exclusively to this local cut.
  const config = await track.getDecoderConfig()
  if (!config) return null
  if (player) {
    const reference = new VideoFrame(player)
    try {
      const space = reference.colorSpace
      if (space.matrix && space.primaries && space.transfer && space.fullRange !== null) {
        const colorSpace = {
          matrix: config.colorSpace?.matrix ?? space.matrix,
          primaries: config.colorSpace?.primaries ?? space.primaries,
          transfer: config.colorSpace?.transfer ?? space.transfer,
          fullRange: config.colorSpace?.fullRange ?? space.fullRange,
        }
        track.getDecoderConfig = async () => ({ ...config, colorSpace })
      }
    } finally {
      reference.close()
    }
  }

  const first = await track.getFirstTimestampOrNull()
  const last = await track.getDurationFromMetadata()
  // A recording with an audio lead, a discontinuous edit list or a
  // different timeline must use the same native reader as its preview.
  if (first === null || Math.abs(first) > 0.001 || last === null || last < clip.end - 0.001) return null

  return track
}

export async function sequence(
  source: Source,
  player: HTMLVideoElement,
  clip: Clip,
  smooth: boolean,
  crop: Camera | undefined,
  ctx: CanvasRenderingContext2D,
  signal: AbortSignal,
  submit: (ms: number) => Promise<void>,
) {
  signal.throwIfAborted()
  const input = new Input({
    formats: [MP4, QTFF],
    source: new BlobSource(source.file, { maxCacheSize: 4 * 1024 * 1024 }),
  })
  const close = () => input.dispose()
  signal.addEventListener('abort', close, { once: true })
  try {
    const track = await localTrack(input, source, player, clip)
    if (!track) return false
    const lead = smooth ? overlap : 0
    const start = Math.round(clip.start * 1000) + lead
    const duration = Math.round(clip.end * 1000) - lead - start
    const times: number[] = []
    const offsets: number[] = []
    // Sample inside each source frame. Keep the original millisecond
    // container clock and the exclusive trim boundary on both paths.
    for (let n = 0; ; n++) {
      const ms = (n * 1000) / 24
      const offset = Math.round(ms)
      if (offset >= duration || (smooth && duration - offset < 21)) break
      times.push((start + ms + 0.01) / 1000)
      offsets.push(offset)
    }
    const body = times.length
    const seam = smooth ? blendSteps(clip) : []
    const intro: number[] = []
    for (const [i, { head, tail, offset }] of seam.entries()) {
      const fraction = (i * 1000) / 24 - offset + 0.01
      times.push((tail + fraction) / 1000)
      intro.push((head + fraction) / 1000)
      offsets.push(duration + offset)
    }

    let buffer: HTMLCanvasElement | undefined
    const surface = makeSurface(signal)
    const paint = async (frame: VideoSample | null, time: number, position: number, alpha: number) => {
      if (!frame) throw Error()
      try {
        signal.throwIfAborted()
        if (
          frame.displayWidth !== source.width ||
          frame.displayHeight !== source.height ||
          !(
            frame.timestamp <= time + 0.001 && frame.timestamp >= time - Math.max(0.1, frame.duration + 0.003)
          )
        )
          throw Error()
        const area = placement(ctx.canvas, source, crop, clip, position / 1000)
        if (alpha === 1) {
          await surface.draw(frame, ctx, area)
          return
        }
        if (!alpha) return
        // Some WebKit versions replace a canvas when drawing a video
        // frame with partial alpha. Composite the two canvases instead.
        if (!buffer) {
          buffer = document.createElement('canvas')
          buffer.width = ctx.canvas.width
          buffer.height = ctx.canvas.height
        }
        const head = buffer.getContext('2d', { alpha: false })
        if (!head) throw Error()
        await surface.draw(frame, head, area)
        ctx.save()
        try {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = alpha
          ctx.drawImage(buffer, 0, 0)
        } finally {
          ctx.restore()
        }
      } finally {
        frame.close()
      }
    }

    // The second decoder starts only at the seam. Keep a single head
    // sample at a time rather than buffering half a second of full frames.
    const sink = new VideoSampleSink(track)
    const opening = smooth ? new VideoSampleSink(track).samplesAtTimestamps(intro) : null
    let i = 0
    try {
      for await (const frame of sink.samplesAtTimestamps(times)) {
        await paint(frame, times[i], start + offsets[i], 1)
        if (i >= body && opening) {
          const j = i - body
          const next = await opening.next()
          if (next.done) return false
          await paint(next.value, intro[j], seam[j].head, seam[j].alpha)
        }
        await submit(offsets[i++])
      }
      return i === times.length
    } finally {
      surface.release()
      if (buffer) buffer.width = buffer.height = 0
      await opening?.return()
    }
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}
