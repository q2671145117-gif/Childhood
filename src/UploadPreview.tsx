import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { abortable, deadline } from './network'

// For a cloud selection, let the browser validate each file and read its
// dimensions. Wait to allocate a full pixel buffer until that group is visible.
// The local-only library still needs its own persistent 720px copy.
export async function readPicture(file: File, signal: AbortSignal, purpose: 'measure' | 'local' | 'preview') {
  const url = URL.createObjectURL(file)
  const img = new Image()
  let canvas: HTMLCanvasElement | undefined
  try {
    if (purpose === 'measure') {
      await abortable(
        new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(Error('无法读取图像'))
          img.src = url
        }),
        signal,
      )
    } else {
      img.src = url
      // Some engines never settle decode() after src is removed. An old
      // page must never block the preview queue in the next one.
      await abortable(img.decode(), signal)
    }
    signal.throwIfAborted()
    const width = img.naturalWidth,
      height = img.naturalHeight
    if (!width || !height) throw Error('无法读取图像尺寸')
    // The original stays a reference, never assigned to a grid image.
    // The cloud save path always creates its five versions from item.src.
    if (purpose === 'measure') return { thumb: file, width, height }

    const edge = purpose === 'local' ? 720 : previewEdge()
    const ratio = Math.min(1, edge / Math.max(width, height))
    const surface = document.createElement('canvas')
    canvas = surface
    surface.width = Math.max(1, Math.round(width * ratio))
    surface.height = Math.max(1, Math.round(height * ratio))
    const ctx = surface.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, surface.width, surface.height)
    const thumb = await abortable(
      new Promise<Blob>((resolve, reject) =>
        surface.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error('无法生成缩略图'))),
          'image/webp',
          0.84,
        ),
      ),
      signal,
    )
    return { thumb, width, height }
  } finally {
    img.onload = img.onerror = null
    img.removeAttribute('src')
    if (canvas) canvas.width = canvas.height = 0
    URL.revokeObjectURL(url)
  }
}

function previewEdge() {
  return Math.min(720, Math.ceil(68 * Math.max(4, window.devicePixelRatio || 1)))
}

// Serialize work across group changes so only one large bitmap is in flight.
// A worker is started only for large camera frames and retires when idle.
export function previewQueue() {
  let tail = Promise.resolve()
  let worker: Worker | undefined
  let active = 0
  let background = !!(window.Worker && window.OffscreenCanvas && window.createImageBitmap)
  function retire() {
    worker?.terminate()
    worker = undefined
  }
  async function shrink(file: File, width: number, height: number, signal: AbortSignal) {
    if (background && width * height >= 2_000_000) {
      try {
        const thread = (worker ??= new Worker(new URL('./preview.worker.ts', import.meta.url), {
          type: 'module',
        }))
        const reply = new Promise<Blob | null>((resolve, reject) => {
          thread.onmessage = (e) => resolve(e.data instanceof Blob ? e.data : null)
          thread.onerror = (e) => {
            e.preventDefault()
            reject(Error())
          }
          thread.onmessageerror = () => reject(Error())
          thread.postMessage({ file, width, height, edge: previewEdge() })
        })
        const small = await abortable(reply, signal)
        if (small) return small
      } catch {
        retire()
        signal.throwIfAborted()
        background = false
      }
    }
    return (await readPicture(file, signal, 'preview')).thumb
  }
  return (file: File, width: number, height: number, signal: AbortSignal) => {
    active++
    const result = tail.then(() => {
      signal.throwIfAborted()
      return shrink(file, width, height, deadline(18000, signal))
    })
    function done() {
      active--
      if (!active) retire()
    }
    tail = result.then(done, done)
    return result
  }
}

// Only mounted rows own previews. Stop unfinished work while the
// originals are being saved.
export function UploadPreview({
  source,
  queue,
  busy,
  width,
  height,
}: {
  source: Blob
  width: number
  height: number
  queue: ReturnType<typeof previewQueue>
  busy: boolean
}) {
  const image = useRef<HTMLImageElement>(null)
  const [tiny, setTiny] = useState<Blob | null>(source instanceof File ? null : source)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (tiny || failed || busy || !(source instanceof File)) return
    const controller = new AbortController()
    const { signal } = controller
    queue(source, width, height, signal).then(
      (thumb) => {
        if (!signal.aborted) setTiny(thumb)
      },
      () => {
        if (!signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [source, busy, tiny, failed, queue, width, height])
  useLayoutEffect(() => {
    if (!tiny || !image.current) return
    const url = URL.createObjectURL(tiny)
    const el = image.current
    el.src = url
    return () => {
      el.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [tiny])
  return <img ref={image} alt={failed ? '预览失败' : ''} loading="lazy" />
}
