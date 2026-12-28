import { useMemo, useState, type ComponentProps } from 'react'
import type { Photo } from './types'

// A cross-origin print metered by the cover and a plain <img> have separate
// browser entries, even at the same URL. Share only the mode of a successful
// read in this public snapshot. Keep neither a URL cache nor any image data.
const metered = new WeakSet<Photo>()
const fullSize = new WeakSet<Photo>()
export function noteProof(photo: Photo) {
  metered.add(photo)
}

export function hasMeteredProof(photo: Photo) {
  return metered.has(photo)
}

export function noteDetail(photo: Photo, image: HTMLImageElement) {
  if (image.crossOrigin !== 'anonymous' || !image.naturalWidth) return
  fullSize.add(photo)
  if (photo.thumb === image.currentSrc) noteProof(photo)
}

type Props = ComponentProps<'img'> & { photo: Photo }
export function Proof({ photo, ...props }: Props) {
  const [opaque, retry] = useState<Photo>()
  const matching = photo !== opaque && !props.srcSet && props.src === photo.thumb && hasMeteredProof(photo)
  return (
    <img
      {...props}
      crossOrigin={matching ? 'anonymous' : undefined}
      onError={
        matching
          ? () => {
              metered.delete(photo)
              retry(photo)
            }
          : props.onError
      }
    />
  )
}

// The cover already has a decoded, CORS-enabled print for metering. Match
// its request mode and retain any larger candidate still on the wall. A
// narrower viewer must not fetch a smaller copy of that same photograph.
function coverPrint(photo: Photo) {
  if (!photo.cloud) return
  const images = document.querySelectorAll<HTMLImageElement>('.hero .frames picture img[crossorigin]')
  for (const image of images) {
    if (image.src === photo.src && image.crossOrigin === 'anonymous' && image.naturalWidth)
      return image.currentSrc
  }
}

function suitableSources(variants: unknown, current: string | undefined, fallback: string) {
  if (typeof variants !== 'string' || !current) return typeof variants === 'string' ? variants : undefined
  const candidates = variants.split(', ')
  const width = (entry: string) => parseInt(entry.split(' ')[1], 10)
  const match = candidates.find((entry) => entry.startsWith(current + ' '))
  if (!match) return variants
  const remaining = candidates.filter((entry) => width(entry) >= width(match))
  return remaining.length === 1 && current === fallback ? undefined : remaining.join(', ')
}

export function useExposure(photo: Photo, variants: unknown = photo.metadata?.srcSet) {
  // Only retain a larger candidate while the print is physically mounted.
  // Across rooms continue to use the browser's normal responsive selection.
  const [mounted] = useState(() => coverPrint(photo))
  const [opaque, setOpaque] = useState(false)
  const anonymous = !opaque && (!!mounted || fullSize.has(photo))
  const srcSet = useMemo(
    () => suitableSources(variants, anonymous ? mounted : undefined, photo.src),
    [variants, mounted, anonymous, photo.src],
  )
  return {
    anonymous,
    srcSet,
    retry() {
      fullSize.delete(photo)
      setOpaque(true)
    },
  }
}

// This detail is mounted only when the spread is approached, keyed by URL.
// Keep its proof visible while developing a larger candidate or retrying.
export function PrintDetail({ photo, onError, srcSet: variants, ...props }: Props) {
  const { anonymous, srcSet, retry } = useExposure(photo, variants)
  return (
    <img
      {...props}
      crossOrigin={anonymous ? 'anonymous' : undefined}
      srcSet={srcSet}
      src={photo.src}
      onError={anonymous ? retry : onError}
    />
  )
}
