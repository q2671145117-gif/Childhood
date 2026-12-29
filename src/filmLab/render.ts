import { blendSteps, canBlend, finalFrameMs, overlap, type Clip, type Profile, type Source } from './clip'
import { abortable, deadline } from '../network'
import { drawFrame, type Camera } from './framing'
import { failed, silentTrack } from './track'
import { createReader, readLocal, releaseReader, timestamp } from './reader'

const inaccurate = '浏览器未能准确定位片段，已停止生成。请换个浏览器或先在本机剪好。'

// Both readers honour the displayed orientation of a phone movie.
// Drawing onto a new, clean canvas is the only path into the encoder.
// We never copy a source track, metadata, original name or shooting date.
export async function renderClip(
  player: HTMLVideoElement,
  clip: Clip,
  profile: Profile,
  signal: AbortSignal,
  progress: (value: number) => void,
  smooth = false,
  crop?: Camera,
  source?: Source,
) {
  const { width, height } = profile.config
  const lead = smooth ? overlap : 0
  const start = Math.round(clip.start * 1000) + lead
  const end = Math.round(clip.end * 1000) - lead
  const duration = end - start
  const total = duration + lead
  if (
    signal.aborted ||
    document.hidden ||
    !player.src.startsWith('blob:') ||
    (smooth && !canBlend(clip)) ||
    !(start >= lead && duration > 0 && total + lead <= 30000)
  )
    throw Error(failed)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error(failed)
  ctx.globalCompositeOperation = 'copy'
  // Reuse the mounted preview for the body. A second source decoder is
  // needed only during the optional overlap, with both players paused.
  const original = player.src
  const position = player.currentTime
  const rate = player.playbackRate
  const check = createReader()
  let opening: HTMLCanvasElement | undefined
  let url = ''
  let stop!: (error: Error) => void
  const interrupted = new Promise<never>((_, reject) => {
    stop = reject
  })
  const cancel = () => stop(new DOMException('取消剪辑', 'AbortError'))
  const hide = () => {
    if (document.hidden) stop(Error('切到后台已停止剪辑，请保持此页打开再试。'))
  }
  const fail = () => stop(Error(failed))
  let limit = window.setTimeout(fail, 15000)
  const listeners = new AbortController()
  signal.addEventListener('abort', cancel)
  document.addEventListener('visibilitychange', hide)
  check.onerror = fail
  function once(video: HTMLVideoElement, name: string) {
    return new Promise<void>((resolve) => {
      video.addEventListener(name, () => resolve(), { once: true, signal: listeners.signal })
    })
  }
  const paints = new Set<number>()
  function nextPaint() {
    return new Promise<void>((resolve) => {
      const id = requestAnimationFrame(() => {
        paints.delete(id)
        resolve()
      })
      paints.add(id)
    })
  }
  async function seek(video: HTMLVideoElement, ms: number, kind: 'source' | 'step' | 'copy' = 'source') {
    const jump = Math.abs(video.currentTime * 1000 - ms)
    if (video.seeking || jump >= 0.5) {
      const ready = once(video, 'seeked')
      video.currentTime = ms / 1000
      await Promise.race([interrupted, ready])
      // A newly decoded keyframe can reach the video clock before
      // drawImage. Settle large cuts without slowing verified stepping.
      if (kind === 'source' && jump > 80) {
        await Promise.race([interrupted, nextPaint()])
        await Promise.race([interrupted, nextPaint()])
      }
    }
    // Firefox can fire seeked at HAVE_METADATA. WebKit can still expose
    // the previous picture for two repaints. Keep the trim tolerances
    // fixed and never draw a frame while either clock is out of range.
    for (let attempt = 0; ; attempt++) {
      if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime * 1000 - ms) <= 80) {
        if (kind === 'copy') return ms
        const time = timestamp(video)
        // Stepping checks a stricter time window and can return to playback.
        // Firefox may supply a zero timestamp, leaving only the playhead.
        if (kind === 'step' || (time <= ms + 250 && (time <= 0 || time >= ms - 1000))) return time
      }
      if (attempt === 4) {
        if (kind === 'step') return NaN
        throw Error(kind === 'copy' ? failed : inaccurate)
      }
      await Promise.race([interrupted, nextPaint()])
    }
  }

  let callback = 0
  let timer = 0
  let encoder: ReturnType<typeof silentTrack> | undefined
  try {
    if (!(end + lead <= player.duration * 1000 + 0.01)) throw Error('请重新选择片段。')
    player.pause()
    player.muted = true
    // This is an explicit export of a local clip, never a prefetch. Load
    // only decoder code, even on a metered connection. If the small module
    // cannot arrive promptly we can still finish with the native reader.
    async function tryFile() {
      if (
        !source ||
        source.url !== original ||
        source.width !== player.videoWidth ||
        source.height !== player.videoHeight ||
        source.width * source.height > 4096 * 2160 ||
        !['video/mp4', 'video/quicktime'].includes(source.file.type) ||
        total < 1000 ||
        typeof VideoDecoder !== 'function'
      )
        return false

      const tools = await Promise.race([
        interrupted,
        abortable(import('./sequence'), deadline(3500, signal)).catch(() => null),
      ])
      if (!tools) return false
      signal.throwIfAborted()
      const fast = silentTrack(profile, stop)
      encoder = fast
      const result = await Promise.race([
        interrupted,
        tools
          .sequence(source, player, clip, smooth, crop, ctx!, listeners.signal, async (time) => {
            if (fast.codec.encodeQueueSize > 3) await Promise.race([interrupted, fast.codec.flush()])
            listeners.signal.throwIfAborted()
            fast.encode(canvas, time)
            if (fast.frames % 3 === 0) {
              clearTimeout(limit)
              limit = window.setTimeout(fail, 15000)
              progress(Math.round((95 * time) / total))
            }
          })
          .catch(() => false),
      ])
      if (result) return true
      // Never mix samples from two timelines. If the shape or clock was
      // different, abandon this encoder and reread from the first cut.
      fast.dispose()
      encoder = undefined
      canvas.width = width
      ctx!.globalCompositeOperation = 'copy'
      progress(0)
      return false
    }
    const complete = await tryFile()
    const initial = complete ? 0 : await seek(player, start)
    const track = encoder ?? silentTrack(profile, stop)
    encoder = track
    const { codec } = track
    const frameMs = 1000 / 24
    const playback = 0.75
    const inBody = (ms: number) => ms < duration && (!smooth || duration - ms >= 21)
    function advance(ms: number) {
      clearTimeout(limit)
      limit = window.setTimeout(fail, 15000)
      progress(Math.max(0, Math.round(((smooth ? 80 : 95) * ms) / duration)))
    }
    let bucket = -1
    function draw(time: number) {
      const slot = Math.round((time * 24) / 1000)
      if (slot <= bucket || !inBody(time) || codec.encodeQueueSize > 4) return
      drawFrame(ctx!, player, crop, clip, (start + time) / 1000)
      track.encode(canvas, time)
      bucket = slot
    }
    if (!complete) draw(0)

    // Some native readers omit every VideoFrame timestamp. A presented
    // frame for the exact seek, validated against both clocks, can stand
    // in only while decoded timestamps are consistently absent.
    let noClock = initial === 0
    let lastPresented = -1
    async function nextSample(mark: number) {
      if (!noClock) return seek(player, mark, 'step')
      let watchdog = 0
      const notice = new Promise<VideoFrameCallbackMetadata | null>((resolve) => {
        callback = player.requestVideoFrameCallback((_, meta) => resolve(meta))
        watchdog = window.setTimeout(() => resolve(null), 240)
      })
      try {
        const pts = await seek(player, mark, 'step')
        if (pts !== 0) {
          noClock = false
          return pts
        }
        const meta = await Promise.race([notice, interrupted])
        if (
          !meta ||
          !(meta.presentedFrames > lastPresented) ||
          player.seeking ||
          player.readyState < 2 ||
          !(Math.abs(meta.mediaTime * 1000 - mark) < 3) ||
          Math.abs(player.currentTime * 1000 - mark) > 3
        )
          return NaN
        lastPresented = meta.presentedFrames
        return mark
      } finally {
        window.clearTimeout(watchdog)
        if (callback) player.cancelVideoFrameCallback(callback)
        callback = 0
      }
    }

    // A paused, frame-accurate reader can work ahead of the display. Stay
    // on this path only while each 24 fps sample has its own verified picture.
    // Older decoders, sparse keyframes and low/variable rates fall back to
    // playback from the last accepted point without restarting the encoder.
    async function step() {
      if (duration < 1000 || (!noClock && initial < start - 42) || initial > start + 1) return false
      let prior = initial
      let readTime = 0
      for (let n = 1; ; n++) {
        const time = Math.round(n * frameMs)
        if (!inBody(time)) return true
        signal.throwIfAborted()
        if (codec.encodeQueueSize > 3) await Promise.race([interrupted, codec.flush()])
        // Stay just inside the frame, accounting for integer ms rounding.
        const mark = Math.min(end - 1, start + time + 2)
        const before = performance.now()
        let actual = await nextSample(mark)
        if (actual > 0 && actual === prior) {
          await Promise.race([interrupted, nextPaint()])
          actual = await seek(player, mark, 'step')
        }
        if (!(actual > prior && actual > 0 && actual >= mark - 42 && actual <= mark + 1 && actual < end)) {
          await seek(player, start + track.lastFrame)
          return false
        }
        prior = actual
        // Include time saved by earlier reads, so a brief stall near a
        // keyframe does not permanently switch a fast reader to playback.
        readTime += performance.now() - before
        draw(time)
        if (n % 3 === 0) advance(time)
        if (readTime > time / playback + 250) return false
      }
    }

    if (!complete && !(await step())) {
      // Give mobile decoders time to present each frame. Use media timestamps,
      // not elapsed wall time, so a slow machine doesn't stretch the copy.
      player.playbackRate = playback
      let skipped = 0
      let presented = 0
      let lastMiss = -1000
      await Promise.race([
        interrupted,
        new Promise<void>((resolve, reject) => {
          function frame(_: number, { mediaTime, presentedFrames }: VideoFrameCallbackMetadata) {
            // Some decoders include a B-frame offset in mediaTime. The trim
            // points live on the same timeline as the preview's currentTime.
            const current = Math.round(player.currentTime * 1000)
            const reported = Math.round(mediaTime * 1000)
            if (!Number.isFinite(reported) || reported > current + 250 || current > reported + 1000) {
              // Firefox occasionally reports an out-of-order presentation
              // timestamp. Never draw that frame. Stop if clocks stay apart.
              if (++skipped > 2) return stop(Error(inaccurate))
              callback = player.requestVideoFrameCallback(frame)
              return
            }
            skipped = 0
            const time = (Math.abs(current - reported) > 50 ? current : reported) - start
            if (current >= end || time >= duration) return resolve()
            try {
              // Slow the reader after two gaps in a second. Natural low frame
              // rates have no missed presentations and need no slowdown.
              const missed = presented > 0 && presentedFrames > presented + 1
              presented = presentedFrames
              if (
                (missed || codec.encodeQueueSize > 4) &&
                time - track.lastFrame > 65 &&
                player.playbackRate > 0.25
              ) {
                if (time - lastMiss < 1000) {
                  player.playbackRate = Math.max(0.25, player.playbackRate * (2 / 3))
                  lastMiss = -1000
                } else lastMiss = time
              }
              draw(time)
              callback = player.requestVideoFrameCallback(frame)
            } catch {
              fail()
            }
          }
          player.addEventListener('ended', () => resolve(), { once: true, signal: listeners.signal })
          callback = player.requestVideoFrameCallback(frame)
          let lastTime = -1
          timer = window.setInterval(() => {
            const elapsed = Math.round(player.currentTime * 1000) - start
            if (elapsed >= duration) return resolve()
            if (elapsed > lastTime) {
              lastTime = elapsed
              advance(elapsed)
            }
          }, 100)
          player.play().catch(reject)
        }),
      ])
      window.clearInterval(timer)
      player.cancelVideoFrameCallback(callback)
      callback = 0
      player.pause()
      // A busy compositor may skip the last callback. Recover that last
      // picture directly, keeping the requested out point exclusive.
      if (duration - track.lastFrame > 1100 || (skipped && track.frames === 1)) throw Error(inaccurate)
      if (track.frames > 1 && duration - track.lastFrame > 90) {
        await seek(player, end - finalFrameMs)
        draw(duration - finalFrameMs)
      }
    }
    if (!complete && smooth) {
      // Keep the body in real time. At its end, step the two moving halves
      // together, independent of playback speed or callback scheduling.
      // Reuse the verification element as the head reader. Both readers
      // seek forward; no array of full-resolution frames is retained.
      progress(80)
      const loaded = once(check, 'loadeddata')
      readLocal(check, original)
      await Promise.race([interrupted, loaded])
      // WebKit may replace the destination even in source-over mode
      // when drawing a native video. Blend a single reusable canvas.
      opening = document.createElement('canvas')
      opening.width = width
      opening.height = height
      const pen = opening.getContext('2d', { alpha: false })
      if (!pen) throw Error(failed)
      pen.globalCompositeOperation = 'copy'
      const steps = blendSteps(clip)
      for (const [i, { head, tail, alpha, offset }] of steps.entries()) {
        if (signal.aborted) throw Error(failed)
        if (codec.encodeQueueSize > 3) await Promise.race([interrupted, codec.flush()])
        // Rounding 83.33 ms to 83 ms can show the preceding picture.
        // Seek inside each frame while keeping the output clock unchanged.
        const inside = Math.ceil(i * frameMs) - offset
        await Promise.all([seek(player, tail + inside), seek(check, head + inside)])
        drawFrame(ctx, player, crop, clip, tail / 1000)
        if (alpha > 0) {
          drawFrame(pen, check, crop, clip, head / 1000)
          ctx.save()
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = alpha
          ctx.drawImage(opening, 0, 0)
          ctx.restore()
        }
        track.encode(canvas, duration + offset)
        clearTimeout(limit)
        limit = window.setTimeout(fail, 15000)
        progress(80 + Math.round((15 * (i + 1)) / steps.length))
      }
      releaseReader(check)
      opening.width = opening.height = 0
    }
    progress(96)
    await Promise.race([interrupted, codec.flush()])
    const result = track.finish(total)
    progress(98)
    const loaded = once(check, 'loadeddata')
    // Mobile WebKit can stall before metadata for a detached WebM reader.
    // Verify with the same mounted, muted reader as a local source.
    url = URL.createObjectURL(result)
    readLocal(check, url)
    await Promise.race([interrupted, loaded])
    if (
      check.videoWidth !== width ||
      check.videoHeight !== height ||
      check.duration > 30 ||
      !(Math.abs(check.duration * 1000 - total) < 50)
    )
      throw Error(failed)
    await seek(check, total * 0.7, 'copy')
    return result
  } finally {
    window.clearTimeout(limit)
    window.clearInterval(timer)
    signal.removeEventListener('abort', cancel)
    document.removeEventListener('visibilitychange', hide)
    for (const id of paints) cancelAnimationFrame(id)
    if (callback) player.cancelVideoFrameCallback(callback)
    encoder?.dispose()
    listeners.abort()
    if (player.src === original && player.isConnected) {
      player.pause()
      if (player.playbackRate !== rate) player.playbackRate = rate
      if (Math.abs(player.currentTime - position) > 0.0005) player.currentTime = position
    }
    check.onerror = null
    releaseReader(check)
    if (opening) opening.width = opening.height = 0
    if (url) URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}
