import { videoFile } from '../filmLab/clip'
import { createReader, readLocal, releaseReader, timestamp } from '../filmLab/reader'
import { centre } from '../montage/sequence'
import { develop, dispose, raster } from '../montage/prints'
import { abortable, deadline } from '../network'
import { firstCut, type Shot } from './timeline'

export const unreadable = '无法读出视频。请选本机能播放的 MP4、MOV 或 WebM。'
const inaccurate = '无法定位到选定的画面。请换用其他浏览器或重新选择片段。'

function waitFor(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function end(e: Event) {
      video.removeEventListener(event, end)
      video.removeEventListener('error', end)
      signal.removeEventListener('abort', end)
      if (e.type === event) resolve()
      else reject(Error(event === 'seeked' ? inaccurate : unreadable))
    }
    signal.throwIfAborted()
    signal.addEventListener('abort', end, { once: true })
    video.addEventListener('error', end, { once: true })
    video.addEventListener(event, end, { once: true })
  })
}

// Keep a blob URL only while its decoder is in use. Never save the source
// to the page, an undo snapshot of pixels, or a backend.
export const local = async (file: File, stop: AbortSignal) => {
  stop.throwIfAborted()
  const video = createReader()
  const url = URL.createObjectURL(file)
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    stop.removeEventListener('abort', close)
    releaseReader(video)
    URL.revokeObjectURL(url)
  }
  stop.addEventListener('abort', close, { once: true })
  try {
    const ready = waitFor(video, 'loadeddata', deadline(10000, stop))
    readLocal(video, url)
    await ready
    stop.throwIfAborted()
    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration)) throw Error(unreadable)
    return { video, close }
  } catch (error) {
    close()
    throw error
  }
}
export type Reader = Awaited<ReturnType<typeof local>>

const repaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

export async function seek(video: HTMLVideoElement, ms: number, stop: AbortSignal) {
  stop.throwIfAborted()
  video.pause()
  const jump = Math.abs(video.currentTime * 1000 - ms)
  if (video.seeking || jump >= 0.5) {
    const reached = waitFor(video, 'seeked', deadline(6500, stop))
    video.currentTime = ms / 1000
    await reached
    stop.throwIfAborted()
    if (jump > 80) {
      await repaint()
      await repaint()
    }
  }
  for (let i = 0; i < 5; i++) {
    stop.throwIfAborted()
    if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime * 1000 - ms) <= 80) {
      if (typeof VideoFrame !== 'function') return
      const time = timestamp(video)
      if (time <= ms + 85 && (time <= 0 || time >= ms - 250)) return
    }
    await repaint()
  }
  throw Error(inaccurate)
}

export const eligible = (file: File) =>
  typeof VideoDecoder === 'function' && ['video/mp4', 'video/quicktime'].includes(file.type)
export const accurate = (signal: AbortSignal) => abortable(import('./accurate'), deadline(5000, signal))

export const posterTime = (duration: number) => Math.min(720, firstCut(duration).end * 300)

export function poster(width: number, height: number) {
  const scale = Math.min(1, 320 / Math.max(width, height))
  const image = document.createElement('canvas')
  image.width = Math.max(1, Math.round(scale * width))
  image.height = Math.max(1, Math.round(scale * height))
  const ctx = image.getContext('2d', { alpha: false })
  if (!ctx) throw Error(unreadable)
  return ctx
}

async function proof(file: File, id: number, stop: AbortSignal): Promise<Shot> {
  const reader = await local(file, stop)
  try {
    const { video } = reader
    const { videoWidth: width, videoHeight: height, duration } = video
    const clip = firstCut(duration)
    // Pick a real moment, even when the recording opens with a black fade.
    await seek(video, posterTime(duration), stop)
    const ctx = poster(width, height)
    ctx.drawImage(video, 0, 0, ctx.canvas.width, ctx.canvas.height)
    return { id, image: ctx.canvas, file, width, height, duration, clip, fill: false, focus: centre() }
  } finally {
    reader.close()
  }
}

export function release(shot: Shot) {
  shot.image.width = shot.image.height = 0
}

export async function importFiles(
  files: File[],
  first: number,
  stop: AbortSignal,
  progress: (position: number) => void,
) {
  const added: Shot[] = []
  try {
    for (const [i, source] of files.entries()) {
      stop.throwIfAborted()
      progress(i + 1)
      // Detect a local raster by its signature, never by a pasted URL,
      // MIME type or extension alone. The editor only keeps its scaled
      // working canvas. No second decoder, source file or metadata.
      const prefix = await abortable(source.slice(0, 16).arrayBuffer(), deadline(12000, stop))
      if (raster(new Uint8Array(prefix))) {
        const { image, light, focus } = await develop(source, stop)
        dispose(light)
        added.push({
          id: first + i,
          image,
          width: image.width,
          height: image.height,
          duration: 30,
          clip: firstCut(30),
          fill: false,
          focus,
          still: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'steady' : 'push',
        })
        continue
      }
      const file = videoFile(source)
      if (!file) throw Error(unreadable)
      try {
        added.push(await proof(file, first + i, stop))
      } catch (error) {
        stop.throwIfAborted()
        if (!eligible(file)) throw error
        const signal = deadline(12000, stop)
        const reader = await accurate(signal).catch(() => null)
        stop.throwIfAborted()
        if (!reader) throw error
        const recovered = await abortable(reader.recover(file, first + i, signal), signal).catch(() => null)
        if (!recovered) throw error
        added.push(recovered)
      }
    }
    stop.throwIfAborted()
    return added
  } catch (error) {
    added.forEach(release)
    throw error
  }
}
