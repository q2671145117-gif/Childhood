import { pool, size } from './watercolorMask'

self.onmessage = () => {
  const paper = new OffscreenCanvas(size, size)
  const ctx = paper.getContext('2d', { willReadFrequently: true })
  if (!ctx) return self.postMessage(null)
  const brush = pool(ctx)
  let stroke = brush.next()
  while (!stroke.done) stroke = brush.next()
  const mask = stroke.value
  if (!mask) return self.postMessage(null)
  self.postMessage(mask, { transfer: [mask.data.buffer] })
}
