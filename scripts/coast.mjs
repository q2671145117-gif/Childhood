// Original painted scenery for the moving train window. Bake only the
// decorative parallax planes, so scrolling a view needs no canvas or GPU API.
// A fixed palette and seed make the coastline tile at any frame rate.
import { chromium } from 'playwright'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const root = new URL('../src/railway/art/', import.meta.url)
mkdirSync(root, { recursive: true })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  const page = await browser.newPage()
  const files = await page.evaluate(paint)
  for (const [name, data] of Object.entries(files)) {
    const bytes = Buffer.from(data.split(',')[1], 'base64')
    writeFileSync(new URL(name + '.webp', root), bytes)
    console.log(name, Math.round(bytes.byteLength / 1024), 'KiB')
  }
} finally {
  await browser.close()
}

function paint() {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d', { willReadFrequently: true })
  const layers = {}
  const turn = Math.PI * 2
  let seed
  const rnd = (max = 1) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * max
  const pick = (a) => a[Math.floor(rnd(a.length))]
  const make = (w, h, s) => {
    c.width = w
    c.height = h
    seed = s
    ctx.lineJoin = ctx.lineCap = 'round'
  }
  function save(name, q = 0.88, scale = 1) {
    if (scale === 1) layers[name] = c.toDataURL('image/webp', q)
    else {
      const sheet = document.createElement('canvas')
      sheet.width = Math.round(c.width * scale)
      sheet.height = Math.round(c.height * scale)
      const brush = sheet.getContext('2d')
      brush.imageSmoothingQuality = 'high'
      brush.drawImage(c, 0, 0, sheet.width, sheet.height)
      layers[name] = sheet.toDataURL('image/webp', q)
    }
  }
  function dab(x, y, w, h, color, tilt = 0) {
    ctx.beginPath()
    ctx.ellipse(x, y, w, h, tilt, 0, turn)
    ctx.fillStyle = color
    ctx.fill()
  }
  function path(points, color, width) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    if (width) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke()
    } else {
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
    }
  }
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const fade = (y, bottom, ...colors) => {
    const g = ctx.createLinearGradient(0, y, 0, bottom)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    return g
  }
  const waves = (x, freq, k = 1) =>
    freq.reduce((v, [n, strength, phase]) => v + strength * Math.sin((x / c.width) * n * turn + phase * k), 0)

  // A cloud bank with a sunlit rim. Layered lobes under value noise give
  // the interior depth while keeping long fine wisps at the lower edge.
  make(2304, 526, 8264)
  const noise = Float32Array.from({ length: 256 * 256 }, () => rnd() - 0.5)
  function value(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = x - i,
      b = y - j,
      u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b)
    const at = (x, y) => noise[(x & 255) + ((y & 255) << 8)]
    return (
      ((1 - u) * at(i, j) + u * at(i + 1, j)) * (1 - v) + ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1)) * v
    )
  }
  function billow(x, y) {
    return (
      value(x / 77, y / 82) * 0.8 +
      value(x / 35, y / 31) * 0.55 +
      value(x / 14, y / 19) * 0.27 +
      value(x / 6, y / 8) * 0.16 +
      value(x / 2, y / 3) * 0.08
    )
  }
  function cloud(x, y, w, h) {
    const shapes = []
    for (let i = 0; i < 38; i++) {
      const offset = rnd(2) - 1
      const r = h * (0.13 + rnd(0.38)) * (1 - 0.74 * Math.abs(offset))
      const dy = Math.max(0, h * (1 - Math.abs(offset)) * (0.28 + rnd(0.38)))
      shapes.push([
        x + w * 0.74 * offset,
        y - dy,
        1 / (r * (1.2 + rnd(0.55))) ** 2,
        1 / (r * (0.7 + rnd(0.35))) ** 2,
      ])
    }
    for (let i = 0; i < 22; i++) {
      const offset = rnd(2) - 1
      const r = h * (0.08 + rnd(0.19))
      shapes.push([x + w * 0.85 * offset, y + rnd(h * 0.15), 1 / (r * 2.8) ** 2, 1 / (r * 0.34) ** 2])
    }
    const area = (x, y) => {
      let d = 6
      for (const [a, b, u, v] of shapes) d = Math.min(d, (x - a) ** 2 * u + (y - b) ** 2 * v)
      return d
    }
    const clamp = (v) => Math.min(1, Math.max(0, v))
    const img = ctx.getImageData(0, 0, c.width, c.height),
      data = img.data
    for (let py = Math.max(0, Math.floor(y - h * 1.4)); py <= Math.min(y + h * 0.28, c.height - 1); py++) {
      for (let px = Math.floor(x - w * 1.25); px < x + w * 1.25; px++) {
        const n = billow(px + 2000, py)
        const dx = px + h * 0.075 * n,
          dy = py + h * 0.07 * billow(px + 1100, py)
        const d = area(dx, dy)
        const f = 1 - d + n * 0.91
        if (f < -0.52) continue
        const rim = clamp((area(dx + 5, dy - 7) - d) * 1.8 + 0.25 - f * 0.42)
        const sun = clamp(rim + 0.28 + ((y - py) / h) * 0.69 + billow(dx * 0.65, dy * 0.6) * 0.46 - 0.31)
        const alpha = clamp(0.46 + f * 0.74) * 0.88
        const k = (((px + c.width) % c.width) + py * c.width) * 4
        const rgba = [196 + sun * 72, 177 + sun * 67, 177 + sun * 45]
        const a = data[k + 3] / 255
        const next = alpha + a * (1 - alpha)
        if (next === 0) continue
        for (let offset = 0; offset < 3; offset++)
          data[k + offset] = (rgba[offset] * alpha + data[k + offset] * a * (1 - alpha)) / next
        data[k + 3] = 255 * next
      }
    }
    ctx.putImageData(img, 0, 0)
  }
  for (let i = 0; i < 175; i++) {
    const x = rnd(c.width),
      y = rnd(355) + 60
    const w = 16 + rnd(130)
    for (const pivot of [x - c.width, x, x + c.width]) dab(pivot, y, w, 1 + rnd(3), '#ffe5d116', -0.055)
  }
  cloud(208, 337, 425, 219)
  cloud(581, 356, 200, 78)
  cloud(820, 305, 140, 37)
  cloud(1080, 344, 176, 41)
  cloud(1500, 330, 370, 132)
  cloud(1892, 320, 414, 266)
  cloud(1202, 195, 168, 60)
  cloud(572, 172, 172, 51)
  save('clouds', 0.86, 0.625)
  // Stars and a dusty band of distant lights. A single small alpha map
  // keeps the whole sky in the compositor when the light changes.
  make(1500, 510, 1440)
  rect(0, 0, c.width, c.height, '#000')
  for (let j = 0; j < 36000; j++) {
    const x = rnd(c.width),
      y = 152 + Math.sin(x / 375) * 151 + (rnd() + rnd() + rnd() - 1.5) * 195
    const strength = rnd()
    dab(x, y, 0.9 + 3.4 * strength, 0.7 + 4 * strength, pick(['#e3e9ff04', '#c4e2fb02', '#ffd1b004']))
  }
  for (let i = 0; i < 1240; i++) {
    const x = rnd(c.width),
      y = rnd(c.height)
    const r = 0.3 + Math.pow(rnd(), 7) * 1.7
    const color = pick(['#fff7c1', '#e5faff', '#ffdabd', '#fff'])
    dab(x, y, r, r, color)
    if (r > 1.45) {
      dab(x, y, 6.5, 6.5, '#ffa2591a')
      dab(x, y, r + 0.9, r + 0.9, '#ffea83a1')
      if (i % 3 === 0) {
        dab(x, y, 0.94, r * 6, '#ffedcaaf')
        dab(x, y, r * 4, 0.92, '#ffedcaaf')
      }
    }
  }
  save('sky', 0.85, 0.74)

  // Distant islands recede into the sea mist.
  make(2560, 280, 855)
  const ranges = [
    [2, 25, 0.3],
    [3, 22, 1.4],
    [4, 32, 1],
    [6, 17, 1.3],
    [9, 8, 0.3],
    [16, 6, 0.1],
    [28, 3, 1.8],
    [46, 2, 1.1],
    [90, 1, 0.75],
  ]
  for (let i = 0; i < 4; i++) {
    const base = 143 + i * 37,
      level = 0.82 - i * 0.125
    const peak = (x) =>
      base - level * waves(x, ranges, i + 1) - 49 * Math.cos((x / c.width) * turn * 2 + 0.13 * i) + rnd(2)
    const color = pick([
      ['#a491a7', '#787e9d', '#5e728e', '#365d76'],
      ['#c3a2ab', '#99899d', '#657c98', '#3a627c'],
    ])[i]
    const lower = ['#f7d0bb', '#e5b7ae', '#bc9ea4', '#75919b'][i]
    const edge = []
    for (let x = 0; x <= c.width; x += 1) {
      let z = peak(x)
      if (i > 1) z -= rnd(i * 1.8)
      edge.push([x, z])
    }
    path([[0, 280], ...edge, [c.width, 280]], fade(base - 80, 277, color, lower))
    for (let x = 1; x < c.width - 5; x += 4) {
      if (rnd() > 0.67) continue
      const [, z] = edge[x]
      const w = rnd(48)
      path(
        [
          [x, z + 3],
          [x + w, z + w * 0.62 + rnd(18)],
          [x + w * 0.3, z + w * 0.46 + 12],
        ],
        '#efc6b625',
      )
    }
  }
  save('hills', 0.87, 0.68)

  // Ripple bands and tiny broken crests. Reflected sunshine is added in
  // the window itself so the glimmer follows the sun, not the coastline.
  make(1080, 225, 185)
  rect(0, 0, c.width, c.height, '#808080')
  for (let i = 0; i < 2100; i++) {
    const x = rnd(c.width),
      y = rnd(c.height)
    const w = (1 + y / 64) * (1 + rnd(6))
    const color = pick(['#fff6d47d', '#fff9df33', '#ffecd953', '#19466142', '#235a7e26'])
    const h = 0.28 + y / 420
    for (const a of [x - c.width, x, x + c.width]) dab(a, y, w, h, color)
  }
  save('water', 0.77)
  make(512, 210, 105)
  for (let i = 0; i < 1050; i++) {
    const y = rnd(c.height),
      width = 6 + Math.pow(y / c.height, 0.64) * 110
    const x = 256 + (rnd(2) - 1) * (rnd(width * 1.7) + 6)
    dab(x, y, 0.7 + rnd(4 + y / 10), 0.48 + rnd(0.54), '#fff9daaa')
  }
  save('glitter', 0.8, 0.75)

  const windows = []
  const bark = '#354955'
  function pine(x, y, h) {
    path(
      [
        [x - h * 0.02, y],
        [x, y - h],
        [x + h * 0.028, y],
      ],
      bark,
    )
    for (let i = 0; i < 24; i++) {
      const cy = y - h * (1 - i * 0.032),
        r = h * 0.19 * (0.23 + (0.9 * i) / 24)
      for (const side of [-1, 1]) {
        const w = (0.4 + rnd(0.7)) * r * side
        path(
          [
            [x, cy - h * 0.1],
            [x + w, cy + h * 0.065],
            [x - w * 0.18, cy + h * 0.024],
          ],
          pick(['#285058', '#244853', '#315765', '#2c4854']),
        )
        path(
          [
            [x, cy - h * 0.051],
            [x + w * 0.78, cy + h * 0.035],
            [x, cy],
          ],
          side === 1 ? '#88a17a' : '#487570',
        )
      }
    }
  }
  const green = ['#34586a', '#2c5262', '#2d5562', '#3f6464', '#587563', '#8b9959', '#acaf64']
  function tree(x, y, w, colors = green) {
    path(
      [
        [x, y],
        [x - w * 0.03, y - w * 0.75],
        [x - w * 0.38, y - w * 1.3],
      ],
      bark,
      w * 0.085,
    )
    for (let i = 0; i < 8; i++) {
      const u = x + w * (rnd() - 0.5),
        v = y - w * (0.77 + rnd(0.84))
      path(
        [
          [x, y - w * 0.55],
          [u, v],
        ],
        bark,
        w * 0.029,
      )
      for (let j = 0; j < 24; j++) {
        const theta = rnd(turn),
          r = rnd(w * 0.32)
        const hue =
          colors[
            Math.max(
              0,
              Math.min(
                colors.length - 1,
                Math.floor(
                  ((u - x) / w) * 0.9 +
                    Math.cos(theta) * 1.15 -
                    Math.sin(theta) * 1.28 +
                    ((y - v) / w) * 2.7 +
                    rnd(2) -
                    1.8,
                ),
              ),
            )
          ]
        dab(
          u + Math.cos(theta) * r,
          v + Math.sin(theta) * r,
          w * (0.045 + rnd(0.137)),
          w * (0.065 + rnd(0.11)),
          hue,
        )
      }
    }
  }
  function cottage(x, y, w, h, roof) {
    const end = x + w * 1.66
    rect(x, y - h, w * 1.66, h, '#ffdeb0')
    rect(x + w, y - h, w * 0.66, h, '#b49080')
    path(
      [
        [x + w, y - h],
        [x + w * 1.33, y - h - w * 0.42],
        [end, y - h],
      ],
      '#c7a383',
    )
    path(
      [
        [x - 3, y - h + 1],
        [x + w * 0.27, y - h - w * 0.43],
        [x + w * 1.35, y - h - w * 0.43],
        [x + w * 1.03, y - h + 1],
      ],
      roof,
    )
    path(
      [
        [x + w * 0.77, y - h - w * 0.25],
        [x + w * 0.77, y - h - w * 0.6],
      ],
      '#74595b',
      w * 0.07,
    )
    path(
      [
        [x - 3, y - h + 1],
        [x + w * 1.03, y - h + 1],
        [x + w * 1.34, y - h - w * 0.43],
        [end + 1, y - h],
      ],
      '#474c53',
      w * 0.052,
    )
    path(
      [
        [x + w * 1.33, y - h - w * 0.44],
        [x + w * 1.69, y - h],
      ],
      '#f8bc75',
      w * 0.031,
    )
    for (const u of [x + w * 0.1, x + w * 0.43, x + w * 0.77, x + w * 1.21, x + w * 1.46]) {
      for (let n = 0; n < 2; n++) {
        const t = y - h * 0.84 + h * 0.44 * n
        rect(u, t, w * 0.137, h * 0.29, '#414d57')
        if (rnd() > 0.4) {
          rect(u + 0.8, t + 0.5, w * 0.073, h * 0.22, '#fff6a8')
          windows.push([u + w * 0.08, t + h * 0.11, w * 0.045])
        }
        rect(u - 0.55, t + h * 0.29, w * 0.18, 0.8, '#ffebbf')
      }
    }
    rect(x + w * 1.23, y - h * 0.2, w * 0.13, h * 0.2, '#5b494c')
  }
  function beacon(x, y, w) {
    const h = 4 * w
    const grad = ctx.createLinearGradient(x - w, 0, x + w, 0)
    grad.addColorStop(0.12, '#756469')
    grad.addColorStop(0.45, '#ac8882')
    grad.addColorStop(0.48, '#ffe7bf')
    grad.addColorStop(0.93, '#fff2d1')
    ctx.save()
    path(
      [
        [x - w * 0.81, y],
        [x - w * 0.4, y - h],
        [x + w * 0.4, y - h],
        [x + w * 0.81, y],
      ],
      grad,
    )
    ctx.clip()
    for (let i = 0; i < 3; i++) {
      rect(x - w, y - h * (1 - i * 0.39), w * 2, h * 0.185, '#c7503c')
      rect(x - w, y - h * (1 - i * 0.39), w * 0.98, h * 0.185, '#8c3d3e')
      rect(x + w * 0.12, y - h * (0.74 - i * 0.27), w * 0.122, w * 0.24, '#3e4452')
    }
    ctx.restore()
    const a = y - h
    rect(x - w * 0.37, a - w * 0.8, w * 0.74, w * 0.78, '#3e4958')
    rect(x - w * 0.35, a - w * 0.66, w * 0.7, w * 0.43, '#fff1a1')
    for (let i = -3; i <= 3; i++) rect(x + w * 0.2 * i, a - w * 0.39, 1.4, w * 0.43, bark)
    rect(x - w * 0.59, a - w * 0.34, w * 1.18, 1.4, bark)
    rect(x - w * 0.66, a - w * 0.1, w * 1.32, w * 0.16, bark)
    path(
      [
        [x - w * 0.48, a - w * 0.72],
        [x, a - w * 1.15],
        [x + w * 0.48, a - w * 0.72],
      ],
      '#be4e39',
    )
    rect(x - 0.7, a - w * 1.45, 1.4, w * 0.4, bark)
  }
  function sail(x, y, w) {
    path(
      [
        [x - w, y - w * 0.23],
        [x + w, y - w * 0.23],
        [x + w * 0.74, y],
        [x - w * 0.77, y],
      ],
      '#474e60',
    )
    path(
      [
        [x - w * 0.9, y - w * 0.28],
        [x + w, y - w * 0.28],
      ],
      '#ffe4b8',
      1.5,
    )
    path(
      [
        [x, y],
        [x, y - w * 2.2],
      ],
      '#695865',
      1.6,
    )
    path(
      [
        [x + 1, y - w * 0.42],
        [x + 1, y - w * 2.08],
        [x + w * 0.84, y - w * 0.38],
      ],
      '#fff5d5',
    )
    path(
      [
        [x - 2, y - w * 0.52],
        [x - 2, y - w * 1.8],
        [x - w * 0.82, y - w * 0.42],
      ],
      '#f5b274',
    )
    for (let i = 0; i < 15; i++)
      dab(x - w * 0.45 + rnd(w), y + 1 + rnd(w * 0.65), rnd(w * 0.6), 0.7, '#b8866855')
  }

  make(3000, 360, 34852)
  const height = (x) => {
    const center = ((x + 536) % c.width) - 536
    const land = Math.max(0, 1 - (Math.abs(center) / 485) ** 1.45, 1 - (Math.abs(center - 1880) / 606) ** 2)
    return (
      269 -
      134 * land +
      (land === 0
        ? 0
        : waves(x, [
            [12, 9, 0.66],
            [21, 6, 0.82],
            [38, 2, 0.5],
          ]))
    )
  }
  const beach = []
  for (let x = 0; x <= c.width; x += 2) {
    const y = height(x)
    if (y >= 247) continue
    rect(x, y, 2.2, 258 - y, fade(162, 258, '#49716e', '#274657', '#566272'))
    beach.push([x, y])
    if (rnd() < 0.16) pine(x, y + 6, 18 + rnd(47))
    else if (rnd() < 0.29) tree(x, y + 4, rnd(21) + 6)
  }
  for (let i = 0; i < 41; i++) {
    const x = i < 16 ? 5 + rnd(351) : 1460 + rnd(862)
    const w = 17 + rnd(29)
    cottage(
      x,
      Math.min(247, height(x) + 18 + rnd(44)),
      w,
      w * (0.62 + rnd(0.45)),
      pick(['#9f4839', '#c86037', '#78404a', '#394e65', '#ab553d']),
    )
  }
  beacon(365, 222, 28)
  cottage(325, 230, 27, 24, '#b24739')
  for (const [x, y] of beach) {
    if (rnd() < 0.26) tree(x, 242, 5 + rnd((247 - y) * 0.32))
    for (let i = 0; i < 3; i++) {
      dab(
        x,
        239 + rnd(18),
        4 + rnd(11),
        2 + rnd(5),
        pick(['#334e5a', '#4d5c64', '#46596a', '#676569']),
        rnd() - 0.5,
      )
      dab(x, 244 + rnd(7), 4 + rnd(5), 0.56, '#edb58433')
      dab(x, 258 + rnd(12), 8 + rnd(17), rnd(1.4), pick(['#31607477', '#fff4d159']))
    }
  }
  sail(889, 292, 24)
  sail(1090, 271, 12)
  sail(2544, 306, 33)
  save('bay', 0.91, 0.76)
  ctx.clearRect(0, 0, c.width, c.height)
  for (const [x, y, r] of windows) {
    dab(x, y, r * 4, r * 5, '#ffbf4419')
    dab(x, y, r * 1.55, r * 2.5, '#ffb2467f')
    rect(x - 0.72 * r, y - r * 1.24, 1.44 * r, 2.48 * r, '#fff5a2')
  }
  for (let i = 0; i < 5; i++) dab(365, 95, 32 - i * 5, 32 - i * 5, '#ffbf4439')
  dab(365, 95, 7, 5, '#fffcb9')
  save('lanterns', 0.88, 0.65)

  // Closeup flowers in the slipstream. Keep the nearest leaves painterly
  // with a little horizontal softness baked in, never a live blur filter.
  // Repeat edge-crossing strokes with the exact same random choices.
  // The full brush (including long, tilted twigs) survives either edge.
  function wrap(x, draw) {
    const start = seed
    draw()
    if (x >= 161 && x <= c.width - 72) return
    const end = seed
    seed = start
    ctx.save()
    ctx.translate(x < 161 ? c.width : -c.width, 0)
    draw()
    ctx.restore()
    seed = end
  }
  function soften(amount, first) {
    const film = document.createElement('canvas')
    film.width = c.width
    film.height = c.height
    film.getContext('2d').drawImage(c, 0, 0)
    ctx.globalAlpha = amount
    for (let x = first; x < 7; x++) {
      ctx.drawImage(film, -x, 0)
      ctx.drawImage(film, c.width - x, 0)
    }
    ctx.globalAlpha = 1
  }
  make(1920, 182, 149)
  const line = (x) =>
    108 +
    waves(x, [
      [3, 19, 0.4],
      [4, 8, 0.4],
      [8, 6, 0.2],
      [27, 2, 0],
    ])
  for (let x = 0; x < c.width; x++) {
    const y = line(x)
    rect(x, y, 1, 182 - y, fade(y, 182, '#bab75e', '#637844', '#294d4d'))
  }
  for (let i = 0; i < 4900; i++) {
    const x = rnd(c.width),
      y = line(x) + 34 + rnd(80),
      h = 20 + rnd(67)
    wrap(x, () => {
      const color = pick(['#305044', '#56662e', '#7b8538', '#bca347', '#dde172', '#567540', '#3e6151'])
      const dx = -h * (0.21 + rnd(0.36))
      path(
        [
          [x, y],
          [x + dx * 0.23, y - h * 0.56],
          [x + dx, y - h],
          [x + dx * 0.13 + 1, y - h * 0.5],
        ],
        color,
      )
      if (rnd() > 0.43)
        dab(
          x + dx * 0.93,
          y - h,
          1 + rnd(2),
          3 + rnd(7),
          pick(['#bdb756', '#f2cd69', '#ffe6aa', '#dd962f']),
          -0.85,
        )
    })
  }
  for (let i = 0; i < 420; i++) {
    const x = rnd(c.width),
      y = line(x) + rnd(69) - 43
    wrap(x, () => {
      const r = rnd(5) + 1
      const color = pick(['#fff6cf', '#f8be38', '#f9a62c', '#ffd256', '#fffbdc', '#f4c83b'])
      path(
        [
          [x, y],
          [x + 13, y + 33],
          [x + 24, y + 69],
        ],
        '#4e714a',
        1.4,
      )
      for (let j = 0; j < 7; j++) {
        const a = (j * turn) / 7
        dab(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.82, r * 0.89, r * 0.44, color, a)
      }
      dab(x, y, r * 0.56, r * 0.42, '#bd6724')
    })
  }
  soften(0.32, 0)
  save('meadow', 0.84, 0.62)
  // Three more verges share the same seam as the summer daisies. A
  // separate, small plane for each avoids decoding the whole year at once.
  function verge(season) {
    const spring = season === 'spring'
    const ice = season === 'winter'
    make(1920, 192, ice ? 489 : spring ? 233 : 1886)
    const edge = (x) =>
      114 +
      waves(x, [
        [3, 22, 0.4],
        [4, 7, 0.2],
        [16, 3, 0.4],
        [8, 6, 0],
      ])
    const green = spring
      ? ['#466b54', '#748443', '#a3ab51', '#c4ca82', '#c1bb73']
      : ['#7e3a2a', '#bd652d', '#9c5f36', '#943522', '#db8a32', '#efaa3f']
    const petals = spring
      ? ['#ffdcdc', '#ffe5eb', '#ffa9ae', '#ed96a7', '#fff0da', '#f7b7c5']
      : ['#a75126', '#ee7124', '#b62715', '#9b3923', '#f9b439', '#ed8938']
    const bed = ice
      ? fade(84, 192, '#fff1d7', '#c8dfe8', '#718696')
      : spring
        ? fade(68, 192, '#e2e08e', '#afbc65', '#496f53')
        : fade(70, 192, '#fbc664', '#d17826', '#6e3929')
    for (let x = 0; x < c.width; x++) {
      const y = edge(x)
      rect(x, y, 1, c.height - y, bed)
    }
    for (let i = 0; i < 1200; i++) {
      const x = rnd(c.width),
        y = edge(x) + rnd(94)
      wrap(x, () => {
        if (ice)
          dab(
            x,
            y,
            15 + rnd(23),
            0.6 + rnd(3),
            pick(['#fff6ed6a', '#8eb1bf7a', '#acb9d348', '#fff1d56a']),
            -0.12,
          )
        else {
          const tilt = rnd(0.9) - 1
          dab(x, y, 1 + rnd(4), 12 + rnd(34), pick(green), tilt)
        }
      })
    }
    for (let i = 0; i < (ice ? 56 : 102); i++) {
      const x = rnd(c.width),
        y = edge(x) + rnd(80)
      wrap(x, () => {
        const length = Math.min(y - 17, (ice ? 12 : 18) + rnd(34) + rnd(54))
        const bend = 0.24 + rnd(0.34)
        const stem = ice ? pick(['#514344', '#705253', '#776063']) : spring ? '#674745' : '#52342b'
        const pt = (t) => [x - (t * t * 0.7 + t * 0.3) * length * bend, y - length * t]
        path([pt(0), pt(0.3), pt(0.75), pt(1)], stem, Math.max(0.72, length * 0.032))
        for (let k = 0; k < 6; k++) {
          const t = k * 0.143 + 0.18
          const [px, py] = pt(t)
          const ax = px + length * ((k % 2 ? 0.063 : -0.32) - rnd(0.13)),
            ay = py - length * (0.12 + rnd(0.06))
          path(
            [
              [px, py],
              [ax, ay],
            ],
            stem,
            1.34,
          )
          if (ice) {
            if (rnd(1) > 0.72) {
              dab(ax, ay, 5, 4, '#b3382d')
              dab(ax - 1, ay - 2, 4.7, 1.8, '#ffeecf')
            }
            if (rnd(1) < 0.6) dab(ax, ay - 2, 3 + rnd(7), 1 + rnd(3.3), '#eff5f9', rnd(0.65) - 0.06)
          } else {
            for (let j = 0; j < 9; j++) {
              const a = rnd(turn)
              const r = 2 + rnd(spring ? 5 : 7)
              const ex = ax + Math.cos(a) * rnd(24),
                ey = ay + Math.sin(a) * rnd(15)
              if (spring) {
                dab(ex, ey, r * 1.27, r, pick(petals), a)
                if (j % 2) dab(ex - 2, ey - 2, r * 0.73, r * 0.56, '#fff7e4b8', a)
                dab(ex, ey, r * 0.24, r * 0.21, '#d9817a')
              } else {
                dab(ex, ey, r * 1.7, r * 0.76, pick(petals), a)
                if (j % 4 === 1) dab(ex, ey, r * 1.61, r * 0.16, '#ffdb8eab', a)
              }
            }
          }
        }
        if (ice) dab(x + 3, y, 21 + rnd(34), 4 + rnd(5), '#e9f2f4a1', -0.12)
      })
    }
    soften(0.19, 1)
    save(season, 0.83, ice ? 0.55 : 0.61)
  }
  for (const season of ['spring', 'fall', 'winter']) verge(season)
  // A smaller fixed composition for the ticket on the home page.
  // Leaving a clear stretch on the bridge lets the train travel visibly.
  make(1440, 540, 2543)
  rect(0, 0, 1440, 540, fade(0, 380, '#86b8cc', '#c8dbcf', '#ffe1a3'))
  const light = ctx.createRadialGradient(822, 206, 0, 822, 206, 508)
  light.addColorStop(0, '#ffe19c')
  light.addColorStop(0.52, '#ffce846d')
  light.addColorStop(1, '#f3b46e00')
  rect(0, 0, 1440, 446, light)
  for (let i = 0; i < 90; i++) {
    const x = rnd(c.width),
      y = 58 + rnd(143)
    dab(x, y, rnd(91) + 20, 2 + rnd(5), '#fff9dd1f', -0.07)
  }
  for (const [x, y, w] of [
    [363, 133, 105],
    [1046, 92, 68],
    [1320, 155, 108],
    [610, 228, 46],
  ]) {
    for (let i = 0; i < 144; i++) {
      const t = rnd(2) - 1
      const r = w * (0.3 + rnd(0.68))
      dab(x + t * w * 1.9, y - r * (0.81 - Math.abs(t)) * 0.9, r * 0.84, r * 0.32, '#fff6dc1f')
    }
  }
  dab(822, 205, 61, 61, '#fff9cd')
  for (let i = 0; i < 3; i++) {
    const edge = []
    for (let x = 0; x < c.width; x++)
      edge.push([
        x,
        182 + i * 42 + 91 * Math.sin(-1.15 + x / 300) - waves(x, ranges, 0.66 + i) * 0.4 + rnd(3),
      ])
    path(
      [[0, 455], ...edge, [1440, 445]],
      fade(142, 375, ['#9f9da0', '#849a99', '#506e6c'][i], ['#ebc399', '#bdaf91', '#8ba597'][i]),
    )
  }
  rect(0, 359, c.width, 181, fade(359, 540, '#aec8b8', '#538697'))
  for (let i = 0; i < 720; i++) dab(rnd(c.width), 359 + rnd(180), rnd(42), 0.36 + rnd(0.75), '#fffadb75')
  for (let x = 0; x < 1440; x += 5) {
    if (x < 590 || x > 1078) {
      const y = 355 - Math.pow(Math.abs(854 - x) * 0.0018, 3) * 162 - rnd(19)
      rect(x, y, 6, 366 - y, '#466664')
      pine(x, y + 13, 15 + rnd(68))
    }
  }
  for (let i = 0; i < 13; i++) {
    const x = 1260 - rnd(161)
    cottage(x, 328 + rnd(39), 20 + rnd(40), 36, pick(['#995336', '#9a412e', '#554a3d']))
  }
  beacon(1118, 359, 27)
  for (let x = 1080; x < 1440; x += 12) tree(x, 375, 15 + rnd(12))
  for (let x = 400; x < 595; x += 7) tree(x, 368, rnd(22) + 8)
  for (let i = 0; i < 5; i++) {
    const x = 898 + rnd(155),
      y = 72 + rnd(65)
    path(
      [
        [x - 12, y - 6],
        [x, y],
        [x + 14, y - 4],
      ],
      '#5e5a48',
      1.7,
    )
  }
  const base = 540 * 0.715
  for (let x = -40; x < 1440; x += 180) {
    ctx.beginPath()
    ctx.moveTo(x, base)
    ctx.lineTo(x, 540)
    ctx.lineTo(x + 18, 540)
    ctx.lineTo(x + 18, 500)
    ctx.bezierCurveTo(x + 18, 382, x + 162, 382, x + 162, 500)
    ctx.lineTo(x + 162, 540)
    ctx.lineTo(x + 180, 540)
    ctx.lineTo(x + 180, base)
    ctx.fillStyle = fade(base, 540, '#5a5851', '#a77e5c', '#786347')
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + 90, 491, 80, Math.PI, 2 * Math.PI)
    ctx.strokeStyle = '#dec197'
    ctx.lineWidth = 9
    ctx.stroke()
    rect(x + 1, base, 4, 540 - base, '#d4a274')
  }
  for (let x = 0; x < 1440; x += 11) rect(x, base - 6, 8, 8, '#403d30')
  rect(0, base - 8, 1440, 3, '#272b27')
  rect(0, base, 1440, 6, '#514136')
  rect(0, base + 8, 1440, 9, '#d4a47c')
  for (let x = 0; x < 1440; x += 5) {
    if (x < 398 || x > 1185) {
      const h = (Math.abs(x - 796) / 650) ** 4 * 163 + rnd(68)
      pine(x, 560, h * 0.86)
      if (x % 25 === 0) tree(x, 582, 18 + h * 0.4)
    }
  }
  const wash = ctx.createLinearGradient(0, 0, 590, 0)
  wash.addColorStop(0, '#fff1cc')
  wash.addColorStop(0.42, '#fff1cce3')
  wash.addColorStop(1, '#fff1cc00')
  rect(0, 0, 1440, 540, wash)
  save('line', 0.89)
  return layers
}
