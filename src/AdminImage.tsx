import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ImgHTMLAttributes,
  type ReactNode,
} from 'react'
import type { Photo } from './types'

type Show = (src?: string) => void
type Preview = { controller: AbortController; users: Set<Show>; src?: string }

// The grid and a dialog may show the same private file. Share only live views
// inside this mounted studio. The last view releases the URL or pending read.
function privatePreviews() {
  const live = new Map<string, Preview>()
  async function load(path: string, entry: Preview) {
    const { signal } = entry.controller
    try {
      const { previewBlob } = await import('./cloud/objects')
      if (signal.aborted) return
      const data = await previewBlob(path, signal)
      if (signal.aborted) return
      entry.src = URL.createObjectURL(data)
    } catch {
      if (signal.aborted) return
      live.delete(path) // A newly opened view may retry a failed download.
    }
    entry.users.forEach((show) => show(entry.src))
  }
  return (path: string, show: Show) => {
    let entry = live.get(path)
    if (!entry) {
      entry = { controller: new AbortController(), users: new Set() }
      live.set(path, entry)
      void load(path, entry)
    }
    entry.users.add(show)
    if (entry.src) show(entry.src)
    return () => {
      entry.users.delete(show)
      if (entry.users.size) return
      if (live.get(path) === entry) live.delete(path)
      entry.controller.abort()
      if (entry.src) URL.revokeObjectURL(entry.src)
    }
  }
}

const Previews = createContext<ReturnType<typeof privatePreviews> | null>(null)

export function AdminPreviews({ children }: { children: ReactNode }) {
  const [subscribe] = useState(privatePreviews)
  return <Previews value={subscribe}>{children}</Previews>
}

// Admin previews use an authenticated download, never a public or signed URL.
export default function AdminImage({
  photo,
  full,
  unavailable,
  ...props
}: {
  photo: Photo
  full?: boolean
  unavailable?: () => void
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const subscribe = useContext(Previews)
  const ref = useRef<HTMLImageElement>(null)
  const path =
    photo.cloud && photo.mediaKey ? photo.mediaKey + '/' + (full ? 'display' : 'thumb') + '.webp' : ''
  const [preview, setPreview] = useState<{ path: string; src?: string }>()
  useEffect(() => {
    if (!path || !subscribe) return
    let active = true
    let unsubscribe: (() => void) | undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (active && !unsubscribe && entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          unsubscribe = subscribe(path, (src) => setPreview({ path, src }))
        }
      },
      { rootMargin: '250px' },
    )
    observer.observe(ref.current!)
    return () => {
      active = false
      observer.disconnect()
      unsubscribe?.()
    }
  }, [path, subscribe])
  const current = preview?.path === path ? preview : undefined
  const source = photo.cloud ? current?.src : full ? photo.src : photo.thumb
  const failed = !!(photo.cloud && (!path || (current && !source)))
  useEffect(() => {
    if (failed) unavailable?.()
  }, [failed, unavailable])
  return <img {...props} ref={ref} src={source} alt={failed ? '预览读取失败' : props.alt} />
}
