import { createReader, readLocal, releaseReader } from './reader'
import { deadline } from '../network'

export const unsupported = '此浏览器无法生成短片，请换用支持本机编码的新版浏览器。'
export const interrupted = '画面已暂停。请让页面留在前台，再次生成。'

function once(video: HTMLVideoElement, name: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function done(e: Event) {
      signal.removeEventListener('abort', done)
      video.removeEventListener(name, done)
      video.removeEventListener('error', done)
      if (e.type === name) resolve()
      else reject(Error('成片无法在本机播放，请尝试小尺寸。'))
    }
    signal.throwIfAborted()
    signal.addEventListener('abort', done, { once: true })
    video.addEventListener(name, done, { once: true })
    video.addEventListener('error', done, { once: true })
  })
}

export async function inspect(movie: Blob, box: [number, number], seconds: number, stop: AbortSignal) {
  // Verify the muxed result in the device's real player before exposing
  // any download or handing the file to the separate draft editor.
  const signal = deadline(16000, stop)
  const video = createReader()
  const url = URL.createObjectURL(movie)
  try {
    const ready = once(video, 'loadeddata', signal)
    readLocal(video, url)
    await ready
    if (
      video.videoWidth !== box[0] ||
      video.videoHeight !== box[1] ||
      !Number.isFinite(video.duration) ||
      Math.abs(video.duration - seconds) > 0.05 ||
      video.duration > 30
    )
      throw Error('未能核对成片的画幅或时长，请尝试小尺寸。')
    const seeked = once(video, 'seeked', signal)
    video.currentTime = seconds - 0.26
    await seeked
    if (Math.abs(video.currentTime - seconds + 0.26) > 0.12) throw Error('成片无法定位，请换个尺寸再试。')
  } finally {
    releaseReader(video)
    URL.revokeObjectURL(url)
  }
}
