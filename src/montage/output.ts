import { animate } from '../filmLab/animation'
import { inspect, unsupported, interrupted } from '../filmLab/inspect'
export { unsupported, interrupted } from '../filmLab/inspect'
import { dimensions, type Settings, type Print } from './sequence'
import { painter } from './paint'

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
