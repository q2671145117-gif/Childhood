import { glass, type Shape } from './glass'

// The saved picture is drawn from five colours only. No part of a source
// photograph, page URL, storage key or archive metadata is copied here.
export async function wallpaper(colors: string[], shape: Shape, at: number) {
  const ratio = Math.min(2.25, Math.max(0.45, innerWidth / innerHeight))
  const w = Math.round(2560 * Math.min(ratio, 1))
  const h = Math.round(2560 / Math.max(ratio, 1))
  const canvas = document.createElement('canvas')
  const lens = document.createElement('canvas')
  try {
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw Error()
    // Room for the twelve brass markers, including the two at the very
    // top and bottom. On phones leave the upper field clear for a clock.
    const r = Math.round(Math.min(w, h) * (h > w * 1.4 ? 0.4 : 0.373))
    const y = Math.round(h * (h > w * 1.4 ? 0.55 : 0.5))
    lens.width = lens.height = 2 * r
    glass(lens, colors, shape)(at)
    ctx.translate(w / 2, y)
    ctx.fillStyle = '#0d151e'
    ctx.fillRect(-w / 2, -y, w, h)
    const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * 0.88)
    haze.addColorStop(0, colors[0] + 'CC')
    haze.addColorStop(0.35, colors[0] + '4C')
    haze.addColorStop(1, '#11151c00')
    ctx.fillStyle = haze
    ctx.fillRect(-w / 2, -y, w, h)
    ctx.fillStyle = '#fce6b2a8'
    for (let i = 0; i < 160; i++) {
      const x = w * 0.49 * Math.sin(125.67 * i)
      const v = h * (0.48 * Math.cos(177.288 * i) + 0.5) - y
      ctx.beginPath()
      ctx.arc(x, v, 1.8 + 0.93 * Math.cos(i * 7.39), 0, 2 * Math.PI)
      ctx.fill()
    }
    for (const ring of [1.022, 1.07, 1.09, 1.38, 1.6, 1.69, 2.1]) {
      ctx.strokeStyle = ring < 1.2 ? '#ffda9bcf' : '#ffda9b3c'
      ctx.lineWidth = ring === 1.022 ? 2.5 : 1.3
      ctx.beginPath()
      ctx.arc(0, 0, ring * r, 0, 2 * Math.PI)
      ctx.stroke()
    }
    ctx.save()
    for (let i = 0; i < 180; i++) {
      ctx.rotate((2 * Math.PI) / 180)
      const len = i % 5 ? 0.009 : 0.02
      ctx.fillRect(-0.8, r * 1.056, 1.6, -len * r)
      if (i % 15 === 0) {
        const height = i % 45 ? 0.088 : 0.122
        ctx.save()
        ctx.translate(0, 1.16 * r)
        ctx.scale(r * height, r * height)
        ctx.beginPath()
        ctx.moveTo(0, -0.63)
        ctx.quadraticCurveTo(0.047, -0.08, 0.42, 0)
        ctx.quadraticCurveTo(0.047, 0.08, 0, 0.63)
        ctx.quadraticCurveTo(-0.047, 0.08, -0.42, 0)
        ctx.quadraticCurveTo(-0.047, -0.08, 0, -0.63)
        ctx.fill()
        ctx.restore()
      }
    }
    ctx.restore()
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 2 * Math.PI)
    ctx.clip()
    ctx.drawImage(lens, -r, -r)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw Error()
    return png
  } finally {
    canvas.width = canvas.height = lens.width = lens.height = 0
  }
}
