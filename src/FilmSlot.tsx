import { useEffect, useLayoutEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { usePublicFilm } from './film'
import './filmKey.css'

type Projector = typeof import('./AmbientFilm').default

// Ask once for the published selection. Keep the projector, decoder and
// stage styles off the photo's critical path. Deep links without a matching
// publication can spend the whole visit without loading any of them.
export default function FilmSlot({ path, covered }: { path: string; covered: boolean }) {
  const release = usePublicFilm()
  const home = path === '#/'
  const needed = home || (!!release && release.mode !== 'home')
  const [Film, mount] = useState<Projector>()
  const [failed, fail] = useState(false)
  const [photos, showPhotos] = useState(false)

  // The reader can already turn the cover while the module is in flight.
  // Respect that choice before the first frame and across slow metadata.
  useLayoutEffect(() => {
    if (!home) return
    const covers = () => showPhotos(true)
    function dial(event: Event) {
      if (event.target instanceof Element && event.target.closest('.hero .switch')) covers()
    }
    window.addEventListener('cover-photos', covers)
    document.addEventListener('click', dial, true)
    return () => {
      window.removeEventListener('cover-photos', covers)
      document.removeEventListener('click', dial, true)
      showPhotos(false)
    }
  }, [home])

  useEffect(() => {
    if (Film || !needed || failed) return
    let current = true
    const prepare = async () => {
      // Catch the outer preload as well as the JS import. In production
      // a missed stylesheet can reject before the module starts.
      try {
        const module = await import('./AmbientFilm')
        if (current) mount(() => module.default)
      } catch {
        if (current) {
          fail(true)
          if (home) window.dispatchEvent(new Event('cover-stills'))
        }
      }
    }
    if (!home || document.querySelector('.hero[data-phase="ready"]')) prepare()
    else window.addEventListener('cover-developed', prepare, { once: true })
    return () => {
      current = false
      window.removeEventListener('cover-developed', prepare)
    }
  }, [needed, home, Film, failed])

  if (failed && needed)
    return (
      <button
        type="button"
        className="film-key"
        aria-label="重试加载视频工具"
        title="重试加载视频工具"
        onClick={() => fail(false)}
      >
        <RotateCw size={19} aria-hidden />
      </button>
    )
  // Keep the same instance after first use. It owns the pause preference,
  // pending transfers and already verified responses shared between rooms.
  return Film ? (
    <Film path={path} covered={covered} release={release} photos={photos} showPhotos={showPhotos} />
  ) : null
}
