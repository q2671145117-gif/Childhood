import { useLayoutEffect, useRef } from 'react'

/** On a tall, narrow desk the two frames fit above and below the glass.
 *  Paint the complete print straight from the decoder. No extra URL,
 *  pixel readback, thumbnail request or saved bitmap. */
export function SlideMount({ image }: { image?: HTMLImageElement }) {
  const sheet = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!image) return
    const canvas = sheet.current!
    const expose = () => {
      if (!canvas.offsetWidth || !image.naturalWidth) return
      const width = Math.round(Math.min(360, canvas.offsetWidth * devicePixelRatio))
      if (canvas.width === width && canvas.hasAttribute('data-ready')) return
      const height = Math.round((width * 2) / 3)
      canvas.width = width
      canvas.height = height
      const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
      const w = image.naturalWidth * scale,
        h = image.naturalHeight * scale
      try {
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
        canvas.setAttribute('data-ready', '')
      } catch {
        /* A legible title is also enough to operate either roll. */
      }
    }
    const observer = new ResizeObserver(expose)
    observer.observe(canvas)
    expose()
    return () => {
      observer.disconnect()
      canvas.removeAttribute('data-ready')
      canvas.width = 0
    }
  }, [image])
  return (
    <span className="compare-mount" aria-hidden>
      <canvas ref={sheet} />
    </span>
  )
}
