import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Proof, PrintDetail } from './Proof'
import './galleryPrint.css'
import { useAdjacent } from './useAdjacent'
import { savesData } from './network'
import type { Photo } from './types'

// A fast network estimate can mask a slow first exposure. Wait on the
// existing requests, including both reels on the light table. A failed
// exposure must not prevent a visitor from seeing the following one.
async function activePrints() {
  // The other reel can move during a decode. Check its *new* request too,
  // but never loop on the same failed/unsupported decode.
  const observed = new WeakMap<HTMLImageElement, string>()
  for (;;) {
    const active = document.querySelectorAll<HTMLImageElement>('main .print-detail[fetchpriority="high"]')
    const pending: Promise<void>[] = []
    for (const img of active) {
      if (img.complete && (!img.naturalWidth || img.classList.contains('ready'))) continue
      if (!img.decode || observed.get(img) === img.currentSrc) continue
      observed.set(img, img.currentSrc)
      pending.push(img.decode())
    }
    if (!pending.length) break
    await Promise.allSettled(pending)
  }
}

// Cross-fade two small, blurred prints. Retain only the last fully developed
// light if someone moves quickly through several frames in succession.
export const ReflectedLight = memo(function ReflectedLight({ photo }: { photo: Photo }) {
  const [previous, keep] = useState(photo)
  return (
    <div className="gallery-light" aria-hidden="true">
      {previous.thumb !== photo.thumb && (
        <Proof photo={previous} key={previous.thumb} className="afterglow" src={previous.thumb} alt="" />
      )}
      <Proof
        photo={photo}
        key={photo.thumb}
        src={photo.thumb}
        alt=""
        decoding="async"
        onAnimationEnd={() => keep(photo)}
      />
    </div>
  )
})

// A colour sheet has a single actual image for each print. Move it between
// the rail and the easel instead of refetching a no-store thumbnail.
export function MountedPrint({ image, photo }: { image: HTMLImageElement; photo?: Photo }) {
  const slot = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = slot.current!
    if (photo) image.dataset.printSource = photo.id
    else delete image.dataset.printSource
    image.alt = photo?.title ?? ''
    image.fetchPriority = photo ? 'high' : 'auto'
    // The inert departing room needs its other prints during the dissolve.
    // Reparent this one on the next selection and leave the rest in place.
    el.replaceChildren(image)
  }, [image, photo])
  return <span className="print-mount" ref={slot} style={{ display: 'contents' }} />
}

// Keep the thumbnail in place while the sharper image decodes. On the way out,
// hold on to the detail until this frame leaves the five-print window.
export const GalleryPrint = memo(function GalleryPrint({
  photo,
  sharp,
  anticipate = false,
  print,
  sizes,
}: {
  photo: Photo
  sharp: boolean
  anticipate?: boolean
  print?: HTMLImageElement
  sizes: string
}) {
  const [developed, show] = useState('')
  const thumbnail = useRef<HTMLImageElement>(null)
  const [late, wait] = useState('')
  const [mist, soften] = useState('')
  const [printed, mark] = useState('')
  const [missing, lost] = useState('')
  const [failed, fail] = useState('')
  const variants = photo.metadata?.srcSet
  // The responsive list may start with the same file as the colour sample.
  // Keep it as the sole image if it already fills the easel at device density.
  const entries = print && typeof variants === 'string' ? variants.split(', ') : undefined
  const sample = entries?.find((entry) => entry.startsWith(photo.thumb + ' '))
  const width = sample ? parseInt(sample.slice(photo.thumb.length + 1), 10) : 0
  const srcSet = width ? entries?.filter((entry) => entry !== sample).join(', ') : variants
  const [detail, enlarge] = useState('')
  const ready = developed === photo.src
  const warm = useAdjacent(anticipate && !sharp && !ready, photo.id, { waitFor: activePrints })
  const bothFailed = missing === photo.thumb && (photo.src === photo.thumb || failed === photo.src)
  const fading = ready || printed === photo.thumb
  const waiting = late === photo.thumb
  useLayoutEffect(() => {
    if (!print) return
    const measure = () => {
      if (print.clientWidth * window.devicePixelRatio > width) enlarge(photo.thumb)
    }
    const bounds = width ? new ResizeObserver(measure) : null
    bounds?.observe(print)
    if (bounds) measure()
    const loaded = () => {
      mark(photo.thumb)
      lost('')
    }
    const error = () => lost(photo.thumb)
    if (print.complete && print.naturalWidth) loaded()
    else if (print.complete && print.currentSrc) error()
    print.addEventListener('load', loaded)
    print.addEventListener('error', error)
    return () => {
      bounds?.disconnect()
      print.removeEventListener('load', loaded)
      print.removeEventListener('error', error)
    }
  }, [print, photo.thumb, width])
  const ambient = photo.cloud && photo.metadata?.ambientSrc
  // Avoid another request in the normal case. When even the contact print
  // is late, a tiny out-of-focus exposure can develop in the same frame.
  useEffect(() => {
    if (waiting && fading) {
      const timer = window.setTimeout(() => wait(''), 740)
      return () => window.clearTimeout(timer)
    }
    if (!sharp || fading || bothFailed) return
    if (waiting) {
      // The breathing lens responds immediately. Give both photos time to
      // arrive before paying for a third request on an ordinary mobile link.
      if (typeof ambient !== 'string' || savesData()) return
      const timer = window.setTimeout(() => {
        if (!document.hidden) soften(photo.thumb)
      }, 650)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      const img = print ?? thumbnail.current
      if (!document.hidden && img && !(img.complete && img.naturalWidth)) wait(photo.thumb)
    }, 240)
    return () => window.clearTimeout(timer)
  }, [sharp, photo.thumb, waiting, fading, bothFailed, print, ambient])
  const needsDetail = !width || detail === photo.thumb || missing === photo.thumb
  return (
    <>
      {print ? (
        <MountedPrint image={print} photo={photo} />
      ) : (
        <Proof
          photo={photo}
          ref={thumbnail}
          key={photo.thumb}
          data-print-source={photo.id}
          draggable={false}
          src={photo.thumb}
          decoding="async"
          alt={photo.title}
          fetchPriority={sharp ? 'high' : 'low'}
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
      )}
      {needsDetail && (sharp || warm || ready) && photo.src !== photo.thumb && (
        <PrintDetail
          photo={photo}
          key={photo.src}
          fetchPriority={sharp ? 'high' : 'low'}
          className={'print-detail' + (ready ? ' ready' : '')}
          draggable={false}
          alt=""
          decoding="async"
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
            (mist === photo.thumb || bothFailed) && typeof ambient === 'string' && !savesData()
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
