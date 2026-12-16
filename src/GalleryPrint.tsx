import { memo, useState } from 'react'
import './galleryPrint.css'
import type { Photo } from './types'

// Cross-fade two small, blurred prints. Retain only the last fully developed
// light if someone moves quickly through several frames in succession.
export const ReflectedLight = memo(function ReflectedLight({ photo }: { photo: Photo }) {
  const [previous, keep] = useState(photo.thumb)
  return (
    <div className="gallery-light" aria-hidden="true">
      {previous !== photo.thumb && <img key={previous} className="afterglow" src={previous} alt="" />}
      <img
        key={photo.thumb}
        src={photo.thumb}
        alt=""
        decoding="async"
        onAnimationEnd={() => keep(photo.thumb)}
      />
    </div>
  )
})

// Keep the thumbnail in place while the sharper image decodes. On the way out,
// hold on to the detail until this frame leaves the five-print window.
export const GalleryPrint = memo(function GalleryPrint({
  photo,
  sharp,
  sizes,
}: {
  photo: Photo
  sharp: boolean
  sizes: string
}) {
  const [developed, show] = useState('')
  const srcSet = photo.metadata?.srcSet
  const ready = developed === photo.src
  return (
    <>
      <img draggable={false} src={photo.thumb} decoding="async" alt={photo.title} />
      {(sharp || ready) && photo.src !== photo.thumb && (
        <img
          key={photo.src}
          className={'print-detail' + (ready ? ' ready' : '')}
          draggable={false}
          alt=""
          decoding="async"
          src={photo.src}
          srcSet={typeof srcSet === 'string' ? srcSet : undefined}
          sizes={sizes}
          onLoad={() => show(photo.src)}
        />
      )}
    </>
  )
})
