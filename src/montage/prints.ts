import { abortable, deadline } from '../network'
import { centre, type Print } from './sequence'

export const formats =
  'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif'

export function surface(width: number, height: number, opaque = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: !opaque })
  if (!ctx) throw Error('设备没有足够的绘图空间，请减少照片再试。')
  return ctx
}

export function dispose(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0
}

export function release(print: Print) {
  dispose(print.light)
  dispose(print.image)
}

// Only ask the decoder to open local raster formats. In particular,
// neither an SVG nor any file name ever enters the DOM as markup.
export function raster(data: Uint8Array) {
  const tag = (i: number, n = 4) => String.fromCharCode(...data.subarray(i, i + n))
  if (data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg'
  if (data[0] === 137 && tag(1, 3) === 'PNG') return 'image/png'
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') return 'image/webp'
  if (tag(4) === 'ftyp') {
    const brand = tag(8)
    if (['avif', 'avis'].includes(brand)) return 'image/avif'
    if (['heic', 'heix', 'mif1', 'msf1'].includes(brand)) return 'image/heic'
  }
}

// Freeze one decoded frame per print. Cap all eight working surfaces
// together at 12 megapixels. The full-sized input is released before
// starting the next decode. No EXIF or file reference is retained.
let serial = 0
export async function develop(file: File, stop: AbortSignal): Promise<Print> {
  if (file.size > 64 * 1024 * 1024) throw Error('超过 64 MB')
  const signal = deadline(24000, stop)
  const mime = raster(new Uint8Array(await abortable(file.slice(0, 16).arrayBuffer(), signal)))
  if (!mime) throw Error('请选择 JPG、PNG 或 WebP 照片')
  const source = new Image()
  const url = URL.createObjectURL(file.slice(0, file.size, mime))
  let photo: HTMLCanvasElement | undefined, light: HTMLCanvasElement | undefined
  try {
    source.decoding = 'async'
    source.src = url
    await abortable(source.decode(), signal)
    signal.throwIfAborted()
    const { naturalWidth: w, naturalHeight: h } = source
    if (!w || !h) throw Error('无法识别尺寸')
    const ratio = Math.min(1, 1920 / Math.max(w, h), Math.sqrt(1500000 / (w * h)))
    const ctx = surface(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)), true)
    photo = ctx.canvas
    ctx.fillStyle = '#faf9f5'
    ctx.fillRect(0, 0, photo.width, photo.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, photo.width, photo.height)
    if (ctx.isContextLost?.()) throw Error('绘图空间不足')
    const blur = surface(
      Math.max(2, Math.round((12 * w) / Math.max(w, h))),
      Math.max(2, Math.round((12 * h) / Math.max(w, h))),
      true,
    )
    light = blur.canvas
    blur.imageSmoothingQuality = 'high'
    blur.drawImage(photo, 0, 0, light.width, light.height)
    return { id: ++serial, image: photo, light, focus: centre() }
  } catch (error) {
    if (photo) dispose(photo)
    if (light) dispose(light)
    stop.throwIfAborted()
    throw Error(mime === 'image/heic' ? '此设备读不了这张照片，请转为 JPG 后再试' : '无法解码，请换一张照片')
  } finally {
    source.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
