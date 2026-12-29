import { useState, type ComponentProps } from 'react'
import { Proof } from './Proof'
import type { Photo } from './types'

// Keep the empty image in the same layout slot. This paper sketch is a
// background only, so it can never become the source of an opening print.
const sketch = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 80">
  <style>@media(max-width:100px),(max-height:58px){
    text{display:none}
    g{transform-origin:68px 31px;transform:translateY(9px) rotate(-6deg) scale(1.5)}
  }</style>
  <g fill="none" stroke="#857053" stroke-linecap="round" stroke-linejoin="round"
     stroke-width="1.5" transform="rotate(-6 68 31)">
    <path d="M46 13Q64 11 89 13L90 46Q72 45 47 46Z M52 37Q64 18 72 34Q77 27 84 36M52 40H84"/>
    <circle cx="75" cy="23" r="4" fill="#f1c76c" stroke="none"/>
    <path stroke="#cb932d" d="M89 6L91 2M95 10L100 6M97 16L102 15"/>
  </g>
  <text x="68" y="69" text-anchor="middle" fill="#615242" font-family="serif"
        font-size="15" letter-spacing="2">暂时无法显影</text>
</svg>`)
const paper = `url("data:image/svg+xml,${sketch}") center / min(94%,136px) min(94%,80px) no-repeat,
  var(--stationery-grain), #f0ebdf`

export function TileProof({ photo, src, srcSet, onError, onLoad, ...props }: ComponentProps<typeof Proof>) {
  const [failure, fail] = useState<{ photo: Photo; lost: boolean }>()
  const fallback = failure?.photo === photo
  if (fallback && failure.lost)
    return (
      <img
        {...props}
        data-proof-lost=""
        alt=""
        title="暂时无法显影"
        style={{ ...props.style, background: paper, opacity: 1 }}
      />
    )

  // A responsive source may already have selected the thumbnail. Only
  // try a different public size of this exact photo, at most once.
  return (
    <Proof
      {...props}
      photo={photo}
      key={fallback ? 'thumb' : 'print'}
      src={fallback ? photo.thumb : src}
      srcSet={fallback ? undefined : srcSet}
      data-fallback={fallback ? '' : undefined}
      onLoad={onLoad}
      onError={(event) => {
        const img = event.currentTarget
        const lost = fallback || (img.currentSrc || img.src) === new URL(photo.thumb, img.baseURI).href
        fail({ photo, lost })
        if (lost) onError?.(event)
      }}
    />
  )
}
