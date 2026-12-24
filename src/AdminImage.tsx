import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import type { Photo } from './types'

// Admin previews use an authenticated download, never a public or signed URL.
export default function AdminImage({
  photo,
  full,
  ...props
}: {
  photo: Photo
  full?: boolean
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const ref = useRef<HTMLImageElement>(null)
  const path =
    photo.cloud && photo.mediaKey ? photo.mediaKey + '/' + (full ? 'display' : 'thumb') + '.webp' : ''
  const [preview, setPreview] = useState<{ path: string; src?: string }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const signal = controller.signal
    let src: string | undefined
    async function load() {
      try {
        const { previewBlob } = await import('./cloud/objects')
        if (signal.aborted) return
        const data = await previewBlob(path, signal)
        if (signal.aborted) return
        src = URL.createObjectURL(data)
        setPreview({ path, src })
      } catch {
        if (!signal.aborted) setPreview({ path })
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect()
          void load()
        }
      },
      { rootMargin: '250px' },
    )
    observer.observe(ref.current!)
    return () => {
      controller.abort()
      observer.disconnect()
      if (src) URL.revokeObjectURL(src)
    }
  }, [path])
  const current = preview?.path === path ? preview : undefined
  const source = photo.cloud ? current?.src : full ? photo.src : photo.thumb
  return (
    <img
      {...props}
      ref={ref}
      src={source}
      alt={photo.cloud && (!path || (current && !source)) ? '预览读取失败' : props.alt}
    />
  )
}
