import type { VideoSample } from 'mediabunny'
import type { placement } from './framing'

type Area = ReturnType<typeof placement>
const rgba: VideoFrameCopyToOptions = { format: 'RGBA', colorSpace: 'srgb' }

// Some canvas implementations cache hundreds of different decoded video
// surfaces, even after each VideoFrame is closed. Copy the visible pixels
// into one reusable buffer. A scaled or rotated clip also needs one canvas.
export function makeSurface(signal: AbortSignal) {
  let pixels: ImageData | undefined
  let stage: CanvasRenderingContext2D | null = null
  let supported = true
  function release() {
    pixels = undefined
    if (stage) stage.canvas.width = stage.canvas.height = 0
    stage = null
  }
  async function copy(sample: VideoSample, target: CanvasRenderingContext2D) {
    const video = sample.toVideoFrame()
    try {
      const rect = video.visibleRect
      if (!rect || rect.width * rect.height > 4096 * 2160) throw Error()
      const { width, height } = rect
      // Older engines may silently ignore the requested pixel format.
      if (video.allocationSize(rgba) !== width * height * 4) throw Error()
      pixels ??= target.createImageData(width, height)
      if (width !== pixels.width || height !== pixels.height) throw Error()
      const planes = await video.copyTo(pixels.data, rgba)
      signal.throwIfAborted()
      if (planes.length !== 1 || planes[0].offset !== 0 || planes[0].stride !== width * 4) throw Error()
      return pixels
    } finally {
      video.close()
    }
  }
  async function draw(frame: VideoSample, target: CanvasRenderingContext2D, area: Area) {
    if (supported) {
      try {
        const data = await copy(frame, target)
        const [x, y, w, h] = area
        if (!frame.rotation && !frame.flip && x === 0 && y === 0 && w === data.width && h === data.height) {
          target.putImageData(data, 0, 0)
          return
        }
        if (!stage) {
          const canvas = document.createElement('canvas')
          canvas.width = data.width
          canvas.height = data.height
          stage = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
          if (!stage) throw Error()
        }
        stage.putImageData(data, 0, 0)
        // copyTo returns sensor pixels. Match the displayed frame, including
        // the phone rotation, non-square pixels and any subsequent mirror.
        const [dw, dh] = frame.rotation % 180 ? [h, w] : [w, h]
        target.save()
        try {
          target.translate(x + w / 2, y + h / 2)
          if (frame.flip) target.scale(-1, 1)
          target.rotate((frame.rotation * Math.PI) / 180)
          target.drawImage(stage.canvas, -dw / 2, -dh / 2, dw, dh)
        } finally {
          target.restore()
        }
        return
      } catch {
        release()
        signal.throwIfAborted()
        // Keep reading the exact same timestamps with the native path.
        supported = false
      }
    }
    frame.draw(target, ...area)
  }
  return { draw, release }
}
