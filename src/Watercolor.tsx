import { memo, useLayoutEffect, useRef } from 'react'

// Build one reusable watercolour mask. A pool spreads unevenly along the
// paper fibres and leaves more pigment just inside its drying edge.
type Vertex = [number, number]
function pool() {
  const canvas = document.createElement('canvas')
  const size = 512
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return canvas
  let state = 8043
  const rnd = () => (state = (1664525 * state + 1013904223) >>> 0) / 4294967296
  const stain = () => rnd() + rnd() - 1
  function spread(points: Vertex[], roughness: number) {
    const more: Vertex[] = []
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length]
      more.push([x, y], [(x + u) / 2 + stain() * roughness, (y + v) / 2 + stain() * roughness])
    })
    return more
  }
  function blot(cx: number, cy: number, r: number, alpha: number) {
    const core = Array.from({ length: 18 }, (_, i): Vertex => {
      const speed = 1 + stain() * 0.09
      return [
        cx + speed * r * Math.cos((i * Math.PI) / 9),
        cy + speed * r * 0.92 * Math.sin((i * Math.PI) / 9),
      ]
    })
    const shape = spread(spread(core, r * 0.22), r * 0.125)
    ctx!.fillStyle = 'black'
    for (let i = 0; i < 20; i++) {
      let outer = shape
      for (const depth of [0.075, 0.044, 0.023, 0.013, 0.007]) outer = spread(outer, r * depth)
      ctx!.beginPath()
      outer.forEach(([x, y]) => ctx!.lineTo(x, y))
      ctx!.closePath()
      ctx!.globalAlpha = alpha
      ctx!.fill()
    }
  }
  blot(255, 257, 179, 0.048)
  blot(288, 239, 142, 0.087)
  blot(197, 222, 123, 0.049)
  blot(259, 314, 129, 0.036)
  blot(349, 168, 86, 0.031)
  blot(145, 323, 75, 0.028)
  for (const [x, y, r] of [
    [48, 185, 10],
    [53, 154, 5],
    [105, 93, 3],
    [432, 383, 8],
    [447, 359, 3],
    [148, 448, 6],
  ]) {
    blot(x, y, r, 0.11)
  }
  const print = ctx.getImageData(0, 0, size, size)
  const alpha = new Uint8Array(size * size)
  for (let i = 0; i < alpha.length; i++) alpha[i] = print.data[i * 4 + 3]
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i]
    if (!a) continue
    const ridge = Math.max(
      0,
      a - (alpha[i - 3] + alpha[i + 3] + alpha[i - 3 * size] + alpha[i + 3 * size]) / 4,
    )
    print.data[i * 4 + 3] = a * (0.97 + stain() * 0.13) + ridge * 2.2
  }
  ctx.putImageData(print, 0, 0)
  return canvas
}
let pigment: HTMLCanvasElement | undefined
export const Watercolor = memo(function Watercolor({
  color,
  small = false,
}: {
  color: string
  small?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const n = small ? 104 : 512
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')
    if (!ctx) return
    pigment ??= pool()
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(pigment, 0, 0, n, n)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, n, n)
  }, [n, color])
  return <canvas ref={canvas} width={n} height={n} aria-hidden />
})
