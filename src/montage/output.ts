import { animate } from '../filmLab/animation'
import { createReader, readLocal, releaseReader } from '../filmLab/reader'
import { deadline } from '../network'
import { dimensions, type Settings, type Print } from './sequence'
import { painter } from './paint'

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

async function inspect(movie: Blob, box: [number, number], seconds: number, stop: AbortSignal) {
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

export async function compose(
  prints: readonly Print[],
  options: Settings,
  stop: AbortSignal,
  progress: (n: number) => void,
) {
  const { shape, seconds, compact } = options
  const box = dimensions(shape, compact ? 540 : 720)
  const movie = await animate(
    [box],
    seconds * 1000,
    stop,
    (n) => progress(Math.min(98, n)),
    (ctx, dispose) => {
      const film = painter(ctx)
      dispose(film.close)
      return (at) => film.draw(prints, options, at / 1000)
    },
  )
  if (!movie) throw Error(unsupported)
  stop.throwIfAborted()
  progress(99)
  await inspect(movie, box, seconds, stop)
  stop.throwIfAborted()
  if (document.hidden) throw Error(interrupted)
  return new File(
    [movie],
    '童年剪影-' + box.join('×') + '-' + seconds + 's.' + (movie.type === 'video/mp4' ? 'mp4' : 'webm'),
    { type: movie.type },
  )
}
