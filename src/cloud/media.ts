import { chineseError, client } from './client'
import { mediaRequest, storageMode } from './objects'
import { deadline, savesData } from '../network'
import type { UploadStage } from '../types'
import { checkPrints, deliverPrint, MediaFailure, printLabel } from './uploadReceipt'

// The existing CMS checks for these exact private WebP objects. Reuse its
// EXIF normalization and rendering pipeline so retries stay compatible.
const edgeLimits = { display: 2560, medium: 1280, thumb: 384, focus: 256, ambient: 64 } as const
type Variant = keyof typeof edgeLimits
const variants = Object.keys(edgeLimits) as Variant[]

const maxFileBytes = 64 * 1024 * 1024

function ascii(bytes: Uint8Array, at: number, size: number) {
  return String.fromCharCode(...bytes.subarray(at, at + size))
}

/** Normalize EXIF orientation in a local decode copy; browser support differs for rotated WebP. */
function readExif(bytes: Uint8Array) {
  if (ascii(bytes, 0, 6) === 'Exif\0\0') bytes = bytes.subarray(6)
  if (bytes.length < 8) return { orientation: 1 }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const little = ascii(bytes, 0, 2) === 'II'
  if ((!little && ascii(bytes, 0, 2) !== 'MM') || view.getUint16(2, little) !== 42) return { orientation: 1 }
  const offset = view.getUint32(4, little)
  if (offset < 8 || offset + 2 > bytes.length) return { orientation: 1 }
  const n = view.getUint16(offset, little)
  for (let i = 0; i < n; i++) {
    const pos = offset + 2 + 12 * i
    if (pos + 12 > bytes.length) break
    if (
      view.getUint16(pos, little) !== 274 ||
      view.getUint16(pos + 2, little) !== 3 ||
      view.getUint32(pos + 4, little) !== 1
    )
      continue
    const orientation = view.getUint16(pos + 8, little)
    if (orientation >= 2 && orientation <= 8) {
      view.setUint16(pos + 8, 1, little)
      return { orientation }
    }
  }
  return { orientation: 1 }
}

function crc32(bytes: Uint8Array) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ -1) >>> 0
}

function readHeader(bytes: Uint8Array): { orientation: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jpeg = bytes[0] === 255 && bytes[1] === 216
  const png = bytes[0] === 137 && ascii(bytes, 1, 7) === 'PNG\r\n\x1a\n'
  const webp = ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP'
  if (!jpeg && !png && !webp) throw Error('仅支持 JPG、PNG 和 WebP 图片，请检查文件格式。')
  let at = jpeg ? 2 : png ? 8 : 12
  while (jpeg ? at + 4 <= bytes.length : at + 8 <= bytes.length) {
    if (jpeg) {
      if (bytes[at] !== 255) break
      while (at + 1 < bytes.length && bytes[at + 1] === 255) at++
      if (at + 4 > bytes.length || bytes[at + 1] === 0xda || bytes[at + 1] === 0xd9) break
      const size = view.getUint16(at + 2)
      if (size < 2 || at + 2 + size > bytes.length) break
      if (bytes[at + 1] === 0xe1 && ascii(bytes, at + 4, 6) === 'Exif\0\0') {
        return readExif(bytes.subarray(at + 4, at + 2 + size))
      }
      at += size + 2
    } else {
      const tag = ascii(bytes, at + (png ? 4 : 0), 4)
      const size = view.getUint32(at + (png ? 0 : 4), webp)
      if (size > bytes.length - at - 8) break
      if (tag === (png ? 'eXIf' : 'EXIF')) {
        const chunkEnd = at + 8 + size
        if (png && chunkEnd + 4 > bytes.length) break
        const info = readExif(bytes.subarray(at + 8, chunkEnd))
        if (png && info.orientation !== 1) {
          view.setUint32(chunkEnd, crc32(bytes.subarray(at + 4, chunkEnd)))
        }
        return info
      }
      at += 8 + size + (png ? 4 : size % 2)
    }
  }
  return { orientation: 1 }
}

export async function inspectFile(file: File) {
  if (file.size > maxFileBytes) throw Error('单张图片超过 64 MB，请先缩小副本再导入。')
  const raw = await file.arrayBuffer().catch(() => {
    throw Error('无法读取原文件，请确认它仍在设备上或重新选择文件。')
  })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  const { orientation } = readHeader(new Uint8Array(raw))
  const source = orientation === 1 ? file : new Blob([raw], { type: file.type })
  return {
    orientation,
    source,
    checksum: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
  }
}

function sampleColor(ctx: CanvasRenderingContext2D) {
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const bins = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const group = bins.get(key) ?? [0, 0, 0, 0]
    group[0]++
    group[1] += r
    group[2] += g
    group[3] += b
    bins.set(key, group)
  }
  const winner = Array.from(bins.values()).sort((a, b) => b[0] - a[0])[0]
  return winner
    ? `#${winner
        .slice(1)
        .map((sum) =>
          Math.round(sum / winner[0])
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')}`
    : '#fcfcfa'
}

const orientationMatrices: Record<
  number,
  (w: number, h: number) => [number, number, number, number, number, number]
> = {
  2: (w) => [-1, 0, 0, 1, w, 0],
  3: (w, h) => [-1, 0, 0, -1, w, h],
  4: (_, h) => [1, 0, 0, -1, 0, h],
  5: () => [0, 1, 1, 0, 0, 0],
  6: (_, h) => [0, 1, -1, 0, h, 0],
  7: (w, h) => [0, -1, -1, 0, h, w],
  8: (w) => [0, -1, 1, 0, 0, w],
}

async function decodePhoto(file: Blob, orientation: number) {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw Error('无法解码此图片，请检查文件是否完整。')
  }
  const width = orientation >= 5 ? bitmap.height : bitmap.width
  const height = orientation >= 5 ? bitmap.width : bitmap.height
  const transform = orientationMatrices[orientation]?.(bitmap.width, bitmap.height)
  function paint(context: CanvasRenderingContext2D, inset = 0) {
    const { canvas } = context
    context.save()
    context.translate(-inset, -inset)
    context.scale((canvas.width + 2 * inset) / width, (canvas.height + 2 * inset) / height)
    if (transform) context.transform(...transform)
    context.drawImage(bitmap, 0, 0)
    context.restore()
  }
  return { width, height, paint, close: () => bitmap.close() }
}

async function uploaded(key: string, oss: boolean, alternate = false): Promise<Set<string>> {
  if (oss) {
    const response = await mediaRequest('/list/' + key, { signal: deadline(35000) }, alternate)
    const names: unknown = await response.json().catch(() => null)
    if (!Array.isArray(names) || !names.every((name) => typeof name === 'string'))
      throw Error('读取私密照片文件清单失败，请重试。')
    return new Set(names)
  }
  const { data, error } = await client.storage.from('cms-media').list(key, { limit: 10 })
  if (error) throw new Error(chineseError(error, '读取私密照片文件失败。'))
  return new Set(data.map((entry) => entry.name))
}

let nativeWebP: boolean | undefined

async function toWebP(context: CanvasRenderingContext2D, quality: number) {
  const { canvas } = context
  if (nativeWebP === undefined) {
    // Safari may silently return PNG. Probe on a single pixel, not a full photo.
    const pixel = document.createElement('canvas')
    pixel.width = pixel.height = 1
    nativeWebP = pixel.toDataURL('image/webp').startsWith('data:image/webp')
  }
  if (nativeWebP) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality / 100),
    )
    if (blob?.type === 'image/webp') return blob
    nativeWebP = false
  }
  // Load the locally bundled encoder only if the browser needs it. No photo
  // bytes leave this device until we submit the private, metadata-free WebP.
  try {
    const { default: encode } = await import('@jsquash/webp/encode.js')
    const bytes = await encode(context.getImageData(0, 0, canvas.width, canvas.height), { quality })
    return new Blob([bytes], { type: 'image/webp' })
  } catch {
    throw Error('无法生成 WebP，请检查网络连接或更新浏览器后重试。')
  }
}

export async function storeMedia(key: string, file: Blob, orientation: number, stage?: UploadStage) {
  let verified = 0
  const update = (label: string) => stage?.(label, verified, variants.length)
  const wait = () => new Promise<void>((resolve) => window.setTimeout(resolve, 1050))
  update('核对已保存的文件')
  const oss = (await storageMode()) === 'oss'
  const list = (alternate: boolean) => uploaded(key, oss, alternate)
  const existing = oss ? await checkPrints(list, update, wait) : await list(false)
  verified = variants.filter((v) => existing.has(v + '.webp')).length
  update('准备展示图')
  const { width, height, paint, close } = await decodePhoto(file, orientation)
  const generated = new Map<string, Blob>()
  const variantWidths = {} as Record<Variant, number>
  let ambientColor = '#fcfcfa'
  try {
    for (const name of variants) {
      const ratio = Math.min(1, edgeLimits[name] / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = variantWidths[name] = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      try {
        const filename = name + '.webp'
        // Compute dimensions for every size even when a prior upload was interrupted.
        if (name !== 'ambient' && existing.has(filename)) continue
        const context = canvas.getContext('2d', {
          colorSpace: 'srgb',
          willReadFrequently: name === 'ambient',
        })
        if (!context) throw Error('浏览器无法生成展示图片，请更新浏览器后重试。')
        context.imageSmoothingQuality = 'high'
        if (name === 'ambient' || name === 'focus') {
          // Bake depth of field once at upload. Expand the edges before filtering to avoid a translucent halo.
          const blur = Math.min(name === 'ambient' ? 5 : 8, Math.min(canvas.width, canvas.height) / 12)
          const inset = Math.ceil(blur * 2)
          paint(context)
          context.filter = `blur(${blur}px)`
          paint(context, inset)
          if (name === 'ambient') ambientColor = sampleColor(context)
        } else paint(context)
        if (existing.has(filename)) continue
        generated.set(filename, await toWebP(context, name === 'display' ? 90 : 82))
      } finally {
        canvas.width = canvas.height = 0
      }
    }
  } finally {
    close()
  }
  // Release the decoded bitmap before waiting for the network.
  for (const [filename, blob] of generated) {
    const path = key + '/' + filename
    update('保存' + printLabel(filename))
    if (oss) {
      await deliverPrint({
        file: filename,
        put: async (alternate) => {
          const response = await mediaRequest(
            '/object/cms-media/' + path,
            { method: 'PUT', body: blob, signal: deadline(175000) },
            alternate,
          )
          const receipt = await response.json().catch(() => null)
          if (receipt?.verified !== true) throw new MediaFailure('照片文件未确认。')
        },
        list,
        update,
        wait,
        canSendAgain: () => navigator.onLine !== false && !savesData(),
      })
      verified++
      continue
    }
    const { error } = await client.storage
      .from('cms-media')
      .upload(path, blob, {
        upsert: false,
        contentType: 'image/webp',
        cacheControl: '0',
      })
      .catch((error) => ({ error }))
    if (error) {
      // A lost reply or another browser may have completed this immutable upload.
      const confirmed = await uploaded(key, oss)
      if (!confirmed.has(filename)) throw new Error(chineseError(error, '图片上传失败，请重试。'))
    }
    verified++
  }
  update('保存私密草稿')
  return { width, height, variantWidths, ambientColor }
}
