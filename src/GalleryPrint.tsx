import { memo, useState } from 'react'
import './galleryPrint.css'
import { useAdjacent } from './useAdjacent'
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
  anticipate = false,
  sizes,
}: {
  photo: Photo
  sharp: boolean
  anticipate?: boolean
  sizes: string
}) {
  const [developed, show] = useState('')
  const srcSet = photo.metadata?.srcSet
  const ready = developed === photo.src
  const warm = useAdjacent(anticipate && !sharp && !ready, photo.id)
  return (
    <>
      <img
        data-print-source={photo.id}
        draggable={false}
        src={photo.thumb}
        decoding="async"
        alt={photo.title}
      />
      {(sharp || warm || ready) && photo.src !== photo.thumb && (
        <img
          key={photo.src}
          fetchPriority={sharp ? 'auto' : 'low'}
          className={'print-detail' + (ready ? ' ready' : '')}
          draggable={false}
          alt=""
          decoding="async"
          src={photo.src}
          srcSet={typeof srcSet === 'string' ? srcSet : undefined}
          sizes={sizes}
          onLoad={async ({ currentTarget: img }) => {
            const requested = img.currentSrc
            try {
              await img.decode()
            } catch {
              if (!img.naturalWidth) return
            }
            if (img.isConnected && requested === img.currentSrc) show(photo.src)
          }}
        />
      )}
    </>
  )
})
