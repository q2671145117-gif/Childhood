import { useLayoutEffect, useRef, useState } from 'react'
import wide from './island.avif'
import tall from './vertical.avif'
import widePaper from './island.webp'
import tallPaper from './vertical.webp'
import wideNight from './harbor.avif'
import tallNight from './lights.avif'
import wideNightPaper from './harbor.webp'
import tallNightPaper from './lights.webp'

const prints = [
  [wide, widePaper],
  [wideNight, wideNightPaper],
  [tall, tallPaper],
  [tallNight, tallNightPaper],
]

function Painting({
  index,
  ready,
  finish,
}: {
  index: number
  ready: boolean
  finish: (ok: boolean) => void
}) {
  const [source, paper] = prints[index]
  const [backup, substitute] = useState(false)
  // WebKit can start the fallback as soon as React constructs the detached
  // image. Attach the URL after <source> is present so only one file travels.
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    image.current!.src = paper
  }, [paper, backup])
  // The first choice can be supported by <picture> but unavailable on the network.
  function failed(img: HTMLImageElement) {
    if (!img.isConnected) return
    if (!backup && img.currentSrc !== img.src) substitute(true)
    else finish(false)
  }
  return (
    <picture key={source + backup} data-developed={ready || undefined}>
      {!backup && <source type="image/avif" srcSet={source} />}
      <img
        ref={image}
        width={index < 2 ? 1536 : 1024}
        height={index < 2 ? 1024 : 1536}
        alt=""
        draggable={false}
        decoding="async"
        fetchPriority="high"
        onLoad={(e) => {
          const img = e.currentTarget
          img.decode().then(
            () => {
              if (img.isConnected) finish(true)
            },
            () => failed(img),
          )
        }}
        onError={(e) => failed(e.currentTarget)}
      />
    </picture>
  )
}

function sheet(night: boolean) {
  return { night, waiting: false, failed: false, printed: [] as boolean[] }
}

// Mount just the chosen print. A second plate only starts on a deliberate
// request. Keep the first one readable until the new paint is fully decoded.
export function useWatercolor(portrait: boolean) {
  const [page, set] = useState(() => sheet(history.state?.atlasNight === true))
  const { night, waiting, failed, printed } = page
  const ready = printed.includes(night)
  const retry = () => set((page) => sheet(page.night))
  // Some print dialogs advertise a new aspect ratio and then immediately
  // revert it. Clear the paint only after a different plate has mounted.
  const shape = useRef(portrait)
  useLayoutEffect(() => {
    if (portrait !== shape.current) {
      shape.current = portrait
      retry()
    }
  }, [portrait])
  function ask() {
    set((page) => {
      if (page.waiting) return { ...page, waiting: false }
      if (page.printed.includes(!page.night)) return { ...page, night: !page.night, failed: false }
      return { ...page, waiting: true, failed: false }
    })
  }
  function finish(lit: boolean, ok: boolean) {
    set((page) => {
      if (!page.waiting && page.night !== lit) return page
      if (!ok) return { ...page, waiting: false, failed: true }
      const inks = page.printed.includes(lit) ? page.printed : [...page.printed, lit]
      return { ...page, printed: inks, night: lit, waiting: false, failed: false }
    })
  }
  return {
    night,
    ready,
    waiting,
    failed,
    retry,
    ask,
    picture:
      failed && !ready
        ? null
        : [false, true].map((lit) => {
            if (lit !== night && !waiting && !printed.includes(lit)) return null
            const index = Number(portrait) * 2 + Number(lit)
            return (
              <Painting
                key={index}
                index={index}
                finish={(ok) => finish(lit, ok)}
                ready={lit === night && ready}
              />
            )
          }),
  }
}
