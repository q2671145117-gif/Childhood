// Only a synthetic alpha mask is made here. Neither photographs nor the
// colours sampled from them are needed to draw the paper fibres.
export const size = 512
export function* pool(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
  let state = 8043
  const rnd = () => (state = (1664525 * state + 1013904223) >>> 0) / 4294967296
  const stain = () => rnd() + rnd() - 1

  // Leave space for each subdivision between the original 18 vertices.
  // Refill just the gaps, in drawing order, so all twenty washes keep the
  // same random sequence without allocating a pair for every point.
  const outline = [0.22, 0.125]
  const fibres = [0.075, 0.044, 0.023, 0.013, 0.007]
  const stride = 2 ** (outline.length + fibres.length)
  const x = new Float64Array(18 * stride)
  const y = new Float64Array(x.length)
  function spread(step: number, roughness: number) {
    for (let i = 0; i < x.length; i += step) {
      const next = (i + step) % x.length
      const mid = i + step / 2
      x[mid] = (x[i] + x[next]) / 2 + stain() * roughness
      y[mid] = (y[i] + y[next]) / 2 + stain() * roughness
    }
    return step / 2
  }
  function* blot(cx: number, cy: number, r: number, alpha: number) {
    for (let i = 0; i < 18; i++) {
      const speed = 1 + stain() * 0.09
      x[i * stride] = cx + speed * r * Math.cos((i * Math.PI) / 9)
      y[i * stride] = cy + speed * r * 0.92 * Math.sin((i * Math.PI) / 9)
    }
    let base = stride
    for (const depth of outline) base = spread(base, r * depth)
    ctx.fillStyle = 'black'
    ctx.globalAlpha = alpha
    for (let i = 0; i < 20; i++) {
      let step = base
      for (const depth of fibres) step = spread(step, r * depth)
      ctx.beginPath()
      for (let j = 0; j < x.length; j++) ctx.lineTo(x[j], y[j])
      ctx.closePath()
      ctx.fill()
      yield
    }
  }
  yield* blot(255, 257, 179, 0.048)
  yield* blot(288, 239, 142, 0.087)
  yield* blot(197, 222, 123, 0.049)
  yield* blot(259, 314, 129, 0.036)
  yield* blot(349, 168, 86, 0.031)
  yield* blot(145, 323, 75, 0.028)
  for (const [x, y, r] of [
    [48, 185, 10],
    [53, 154, 5],
    [105, 93, 3],
    [432, 383, 8],
    [447, 359, 3],
    [148, 448, 6],
  ]) {
    yield* blot(x, y, r, 0.11)
  }
  // Some privacy modes allow drawing but block all pixel reads. Keep
  // the drawn wash and let the picker report an unavailable photograph.
  let print: ImageData
  try {
    print = ctx.getImageData(0, 0, size, size)
  } catch {
    return
  }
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
  return print
}
