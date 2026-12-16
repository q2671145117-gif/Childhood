import { memo, useEffect, useRef, useState } from 'react'
import './galleryPrint.css'
import { useAdjacent } from './useAdjacent'
import { savesData } from './network'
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
  const thumbnail = useRef<HTMLImageElement>(null)
  const [late, wait] = useState('')
  const [printed, mark] = useState('')
  const [missing, lost] = useState('')
  const [failed, fail] = useState('')
  const srcSet = photo.metadata?.srcSet
  const ready = developed === photo.src
  const warm = useAdjacent(anticipate && !sharp && !ready, photo.id)
  const bothFailed = missing === photo.thumb && (photo.src === photo.thumb || failed === photo.src)
  const fading = ready || printed === photo.thumb
  const waiting = late === photo.thumb
  // Avoid another request in the normal case. When even the contact print
  // is late, a tiny out-of-focus exposure can develop in the same frame.
  useEffect(() => {
    if (waiting && fading) {
      const timer = window.setTimeout(() => wait(''), 740)
      return () => window.clearTimeout(timer)
    }
    if (!sharp || waiting || fading || bothFailed) return
    const timer = window.setTimeout(() => {
      const img = thumbnail.current
      if (!document.hidden && img && !(img.complete && img.naturalWidth)) wait(photo.thumb)
    }, 240)
    return () => window.clearTimeout(timer)
  }, [sharp, photo.thumb, waiting, fading, bothFailed])
  const ambient = photo.cloud && photo.metadata?.ambientSrc
  return (
    <>
      <img
        ref={thumbnail}
        key={photo.thumb}
        data-print-source={photo.id}
        draggable={false}
        src={photo.thumb}
        decoding="async"
        alt={photo.title}
        fetchPriority={sharp ? 'high' : 'auto'}
        data-missing={missing === photo.thumb || undefined}
        onError={() => lost(photo.thumb)}
        onLoad={async ({ currentTarget: img }) => {
          if (missing === photo.thumb) lost('')
          if (!waiting) return mark(photo.thumb)
          try {
            await img.decode()
          } catch {
            if (!img.naturalWidth) return
          }
          if (img.isConnected) mark(photo.thumb)
        }}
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
          onError={() => fail(photo.src)}
          onLoad={async ({ currentTarget: img }) => {
            const requested = img.currentSrc
            try {
              await img.decode()
            } catch {
              if (!img.naturalWidth) return
            }
            if (img.isConnected && requested === img.currentSrc) {
              show(photo.src)
              if (failed === photo.src) fail('')
            }
          }}
        />
      )}
      {(waiting || (sharp && bothFailed)) && (
        <b
          aria-hidden
          className="latent-print"
          data-fading={fading || undefined}
          data-lost={bothFailed || undefined}
          style={
            typeof ambient === 'string' && !savesData()
              ? { backgroundImage: 'url(' + JSON.stringify(ambient) + ')' }
              : undefined
          }
        >
          {bothFailed ? '暂时无法显影' : ''}
        </b>
      )}
    </>
  )
})
