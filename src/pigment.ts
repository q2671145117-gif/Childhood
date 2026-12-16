// Perceptual colour distance in OKLab (Björn Ottosson). We keep the sampled
// RGB and coordinates so even a mixture of light and shadow leads back to a
// colour that actually occurs in the photograph.
type Lab = { L: number; a: number; b: number }
export type Drop = Lab & { hex: string; x: number; y: number; weight: number }
export type Pigments = { pixels: ImageData; palette: Drop[] }

const linear = Float64Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})
function lab(red: number, green: number, blue: number): Lab {
  const r = linear[red],
    g = linear[green],
    b = linear[blue]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}
function distance(x: Lab, y: Lab) {
  return (x.L - y.L) ** 2 * 0.68 + (x.a - y.a) ** 2 + (x.b - y.b) ** 2
}
export function sample(pixels: ImageData, x: number, y: number): Drop {
  const { data, width, height } = pixels
  const i = Math.min(width - 1, Math.max(0, Math.floor(x * width)))
  const j = Math.min(height - 1, Math.max(0, Math.floor(y * height)))
  const p = (i + j * width) * 4
  const r = data[p],
    g = data[p + 1],
    b = data[p + 2]
  return {
    ...lab(r, g, b),
    x: (i + 0.5) / width,
    y: (j + 0.5) / height,
    hex: '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase(),
    weight: 0,
  }
}
const colors = [
  ['雪白', 0xfafafa],
  ['米白', 0xfff2cf],
  ['晨雾', 0xd0d6d7],
  ['银灰', 0xa9aaaa],
  ['石板灰', 0x717c85],
  ['砚灰', 0x565a62],
  ['墨黑', 0x252729],
  ['深夜', 0x101019],
  ['云影', 0xb4bfd2],
  ['枝灰', 0x848279],
  ['胭脂红', 0x932531],
  ['山茶红', 0xd2262c],
  ['朱红', 0xef4330],
  ['珊瑚', 0xf48171],
  ['桃花粉', 0xf7a2a3],
  ['莓果', 0xbf3561],
  ['蔷薇', 0xf583b2],
  ['藕粉', 0xd39ba2],
  ['樱花', 0xffd8dc],
  ['杏花', 0xffd4b8],
  ['柿子橙', 0xef772e],
  ['橘子糖', 0xfda641],
  ['向日葵', 0xf0c527],
  ['麦穗黄', 0xe6bb6a],
  ['鹅黄', 0xffeb87],
  ['蜂蜜', 0xd69a45],
  ['杏仁', 0xeab890],
  ['落叶', 0xa8733c],
  ['松果', 0x78523a],
  ['栗子', 0x58372c],
  ['夕照', 0xcb6351],
  ['枫红', 0xa6442b],
  ['红泥', 0xb77359],
  ['沙丘', 0xc8ae94],
  ['陶土', 0x8d7360],
  ['竹青', 0x849839],
  ['嫩芽', 0xb1d967],
  ['青草绿', 0x62a230],
  ['橄榄', 0x777136],
  ['苔绿', 0x53612c],
  ['松针', 0x203e27],
  ['春绿', 0x458641],
  ['薄荷', 0x90dab7],
  ['青瓷', 0xbad9cf],
  ['鼠尾草', 0x97aa8c],
  ['孔雀绿', 0x14857c],
  ['湖水', 0x35b6bc],
  ['海风', 0x87d6ea],
  ['天青', 0xbaddef],
  ['晴空蓝', 0x70afea],
  ['风铃蓝', 0x447ccd],
  ['海蓝', 0x1a56a0],
  ['群青', 0x243e9a],
  ['靛蓝', 0x253653],
  ['暮蓝', 0x49617b],
  ['雾蓝', 0x87a4c7],
  ['雨青', 0x567f85],
  ['葡萄', 0x632e6c],
  ['紫藤', 0x9b7bcc],
  ['丁香', 0xc9bae1],
  ['晚霞', 0xdd9fcc],
  ['紫罗兰', 0x70449b],
  ['蓝莓', 0x595395],
  ['烟紫', 0x897f96],
  ['玉兰', 0xf3e6ed],
] as const
const paints = colors.map(([name, c]) => ({ name, ...lab(c >> 16, (c >> 8) & 255, c & 255) }))
export function colorName(point: Lab) {
  return paints.reduce((p, q) => (distance(point, p) <= distance(point, q) ? p : q)).name
}
const saturation = (p: Lab) => Math.hypot(p.a, p.b)
export function similarity(target: Lab, pigment: Drop) {
  // Prefer a visible patch of nearly the right hue to a single stray pixel.
  return Math.sqrt(distance(target, pigment)) + 0.065 * (1 - Math.sqrt(pigment.weight))
}
export function nearest(target: Lab, palette: Drop[]) {
  return palette.reduce((best, p) => (similarity(target, p) < similarity(target, best) ? p : best))
}

type Mass = Lab & { n: number }
const empty = (): Mass => ({ L: 0, a: 0, b: 0, n: 0 })
function add(bucket: Mass, p: Lab) {
  bucket.n++
  bucket.L += p.L
  bucket.a += p.a
  bucket.b += p.b
}
function mean(bucket: Mass) {
  return { L: bucket.L / bucket.n, a: bucket.a / bucket.n, b: bucket.b / bucket.n }
}
function cluster(p: Lab, centers: Lab[]) {
  let best = Infinity,
    chosen = 0
  for (let i = 0; i < centers.length; i++) {
    const d = distance(p, centers[i])
    if (d < best) {
      best = d
      chosen = i
    }
  }
  return chosen
}
export function extract(pixels: ImageData): Drop[] {
  const { data, width, height } = pixels
  const mass = new Map<number, Mass>()
  const points = []
  for (let p = 0; p < data.length; p += 4) {
    const c = lab(data[p], data[p + 1], data[p + 2])
    const bin = (Math.floor(c.L * 16) << 12) + (Math.round(c.a * 32) << 6) + Math.round(c.b * 32)
    const bucket = mass.get(bin) ?? empty()
    add(bucket, c)
    mass.set(bin, bucket)
    points.push(c)
  }
  const bins = Array.from(mass.values(), (m) => ({ ...mean(m), n: m.n }))
  // Deterministic, weighted farthest-point seeds preserve small flecks of
  // colour without selecting five nearly identical shades on a plain print.
  let centers: Lab[] = []
  for (let i = 0; i < 5; i++) {
    let chosen: Lab | undefined
    let best = 0
    for (const bin of bins) {
      const spacing = i ? distance(bin, centers[cluster(bin, centers)]) : 1
      const score = spacing * Math.sqrt(bin.n) * (1 + saturation(bin) * 8)
      if (spacing > 0.004 && score > best) {
        best = score
        chosen = bin
      }
    }
    if (!chosen) break
    centers.push(chosen)
  }
  for (let pass = 0; pass < 3; pass++) {
    const sums = centers.map(empty)
    for (const point of points) add(sums[cluster(point, centers)], point)
    centers = sums.filter((s) => s.n).map(mean)
  }
  const groups = centers.map(() => ({ weight: 0, best: Infinity, x: 0, y: 0 }))
  points.forEach((point, i) => {
    const k = cluster(point, centers)
    const group = groups[k]
    group.weight++
    const x = ((i % width) + 0.5) / width,
      y = (Math.floor(i / width) + 0.5) / height
    const score = distance(point, centers[k]) + 0.003 * ((x - 0.5) ** 2 + (y - 0.5) ** 2)
    if (score < group.best) {
      group.best = score
      group.x = x
      group.y = y
    }
  })
  const interest = (c: Drop) => Math.sqrt(c.weight) * (1 + saturation(c) * 10)
  return groups
    .filter((s) => s.weight)
    .map((g) => ({
      ...sample(pixels, g.x, g.y),
      weight: g.weight / points.length,
    }))
    .sort((a, b) => interest(b) - interest(a))
}

// Interleave dates. At most one sheet of thumbnails is read, even if the
// visitor opens this room in a collection with thousands of prints.
export function sheetNumber(length: number, index: number, limit = 24) {
  return index % Math.max(1, Math.ceil(length / limit))
}

export function sheet(length: number, index: number, limit = 24) {
  const count = Math.max(1, Math.ceil(length / limit))
  const active = sheetNumber(length, index, limit)
  const items: number[] = []
  for (let i = active; i < length; i += count) items.push(i)
  return { items, count, active }
}
