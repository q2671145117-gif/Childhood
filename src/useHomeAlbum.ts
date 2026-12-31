import { useEffect, useReducer, useState } from 'react'

type Album = typeof import('./HomeAlbum')
let loaded: Album | undefined
let request: Promise<Album> | undefined

export function prepareHomeAlbum() {
  return (request ??= import('./HomeAlbum')
    .then((album) => (loaded = album))
    .catch((error) => {
      request = undefined
      throw error
    }))
}

// A cold cover and its first scroll stay usable if the rest of the album
// cannot be fetched. Going back to a loaded chapter is synchronous.
export function useHomeAlbum(staged: boolean) {
  const [album, set] = useState(() => loaded)
  const [notice, setNotice] = useState<'slow' | 'failed' | 'retrying'>()
  const [attempt, retry] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!staged || album) return
    let active = true
    let timer: number
    const load = () => {
      clearTimeout(timer)
      // Keep the same paper and scroll position under the retry button.
      // A transient network failure should not restart the score or opening.
      setNotice((old) => (old ? 'retrying' : undefined))
      timer = window.setTimeout(() => setNotice('slow'), 3800)
      void prepareHomeAlbum().then(
        (pages) => {
          clearTimeout(timer)
          if (active) set(pages)
        },
        () => {
          clearTimeout(timer)
          if (active) setNotice('failed')
        },
      )
    }
    load()
    window.addEventListener('online', load)
    return () => {
      active = false
      clearTimeout(timer)
      window.removeEventListener('online', load)
    }
  }, [staged, album, attempt])
  return { album, notice, retry, tried: attempt > 0 }
}
