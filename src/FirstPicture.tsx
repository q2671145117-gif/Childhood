import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { coverSizes, firstPrint } from './cloud/firstCover'
import type { Photo } from './types'

// Keep the prepared element only for the lifetime of its own frame. Even a
// detached responsive image will otherwise request new files on rotation.
export function FirstPicture({
  photo,
  target,
  alt = '',
  preview,
  failed,
  children,
  source,
}: {
  photo: Photo
  target?: RefObject<HTMLImageElement | null>
  alt?: string
  preview?: (value: boolean) => void
  failed?: (value: boolean) => void
  children: ReactNode
  source?: string
}) {
  const [initial] = useState(() => {
    const image = firstPrint(photo)?.[preview ? 'proof' : 'detail']
    // Do not append a failed CORS request. The normal opaque fallback
    // starts directly, including on engines which retry on insertion.
    return image?.complete && image.currentSrc && !image.naturalWidth ? undefined : image
  })
  const anchor = useRef<HTMLTemplateElement>(null)
  // A later publication can edit a title without replacing its image.
  const variants = typeof photo.metadata?.srcSet === 'string' ? photo.metadata.srcSet : ''
  const image =
    initial &&
    (preview
      ? initial.src === photo.thumb
      : initial.src === photo.src && initial.srcset === variants && initial.sizes === coverSizes(photo))
      ? initial
      : undefined
  useLayoutEffect(() => {
    if (!image) return
    const picture = image.parentElement!
    anchor.current!.before(picture)
    const show = () => preview?.(true)
    const retry = () => failed?.(true)
    if (preview) {
      image.addEventListener('load', show)
      image.addEventListener('error', retry)
      if (image.complete && image.currentSrc) image.naturalWidth ? show() : retry()
    }
    return () => {
      image.removeEventListener('load', show)
      image.removeEventListener('error', retry)
      picture.remove()
      // A suspended room can synchronously reattach the print.
      queueMicrotask(() => {
        if (image.isConnected) return
        if (!image.complete) {
          image.removeAttribute('src')
          image.removeAttribute('srcset')
        } else if (image.naturalWidth && image.srcset && image.currentSrc) {
          // Stop this detached picture reacting to rotation. Clearing a
          // *finished* src evicts Chromium's in-document image too, so a
          // trip back to the same cover costs another full download.
          // Freeze the actual choice and release the element. Retain no
          // reference, blob, URL registry or pixels in application state.
          if (image.src !== image.currentSrc) image.src = image.currentSrc
          image.removeAttribute('srcset')
        }
      })
    }
  }, [image, preview, failed])
  useLayoutEffect(() => {
    if (!image) return
    image.alt = alt
    if (source) image.dataset.printSource = source
    else delete image.dataset.printSource
    if (!target) return
    target.current = image
    return () => {
      if (target.current === image) target.current = null
    }
  }, [image, target, alt, source])
  // In WebKit a detached img can request its landscape file before React
  // adds the portrait <source>. Supply the demo URL inside the picture.
  const frame = useRef<HTMLPictureElement>(null)
  useLayoutEffect(() => {
    if (photo.cloud) return
    const img = frame.current?.querySelector('img')
    if (img && img.getAttribute('src') !== photo.src) img.src = photo.src
  }, [photo.cloud, photo.src])
  return image ? <template ref={anchor} /> : <picture ref={frame}>{children}</picture>
}
