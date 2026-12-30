// A single private, local file at a time. No network operations or persistent caches.
type Request = { file: File; width: number; height: number; edge: number }
self.onmessage = async ({ data: { file, width, height, edge } }: MessageEvent<Request>) => {
  let picture: ImageBitmap | undefined
  let surface: OffscreenCanvas | undefined
  let result: Blob | null = null
  try {
    const scale = Math.min(1, edge / Math.max(width, height))
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    picture = await createImageBitmap(file, {
      imageOrientation: 'from-image',
      ...(width >= height ? { resizeWidth: w } : { resizeHeight: h }),
      resizeQuality: 'high',
    })
    // Some implementations ignore the resize or EXIF direction. Never stretch the print.
    const ratio = Math.min(1, edge / Math.max(picture.width, picture.height))
    const actualWidth = Math.max(1, Math.round(picture.width * ratio))
    const actualHeight = Math.max(1, Math.round(picture.height * ratio))
    if (Math.abs(w - actualWidth) > 1 || Math.abs(h - actualHeight) > 1) throw Error()
    surface = new OffscreenCanvas(actualWidth, actualHeight)
    const context = surface.getContext('2d')
    if (!context) throw Error()
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, actualWidth, actualHeight)
    picture.close()
    picture = undefined
    result = await surface.convertToBlob({ type: 'image/webp', quality: 0.84 })
  } catch {
    // The regular image decoder can still handle this format.
  } finally {
    picture?.close()
    if (surface) surface.width = surface.height = 0
  }
  self.postMessage(result)
}
export {}
