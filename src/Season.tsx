import { memo, useEffect, useRef } from 'react'

// A narrow watercolour in the margin of a diary. The season and the light
// come from the page date. It depicts no real place, person or weather record.
const inks = [
  ['#9bb1bb', '#7395a3', '#aec1c6', '#c6d6d8', '#edf0e8', '#9b694c', '#c3543d', '#e9e5cd'],
  ['#92bfbb', '#65928d', '#87aa80', '#baca7c', '#efe5af', '#b36665', '#ed9888', '#ffe5d8'],
  ['#76adbd', '#588f89', '#639473', '#a6be68', '#dbcf76', '#316857', '#709947', '#c1c64c'],
  ['#88acb5', '#8c9972', '#b49356', '#d7ac5a', '#efd49c', '#a24b31', '#de7138', '#fdbb43'],
]

function illustrate(canvas: HTMLCanvasElement, date: string) {
  const c = canvas.getContext('2d')
  if (!c) return
  let state = Number(date.replaceAll('-', ''))
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
  const scatter = () => random() + random() - 1
  const month = Number(date.slice(5, 7))
  const season = Math.floor((month % 12) / 3)
  const [mist, far, low, hill, straw, dark, leaf, tip] = inks[season]
  const winter = !season
  const width = 640,
    height = 172
  canvas.width = 2 * width
  canvas.height = 2 * height
  c.scale(2, 2)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const ink = (color: string, opacity: number) => {
    c.globalAlpha = opacity
    c.fillStyle = color
    c.strokeStyle = color
  }
  function wash(x: number, y: number, rx: number, ry: number, d = 0) {
    c!.beginPath()
    c!.ellipse(x, y, rx, ry, d, 0, Math.PI * 2)
    c!.fill()
  }
  function line(x: number, y: number, x1: number, y1: number, w = 1) {
    c!.beginPath()
    c!.lineWidth = w
    c!.moveTo(x, y)
    c!.lineTo(x1, y1)
    c!.stroke()
  }
  function path(points: number[][]) {
    c!.beginPath()
    for (const [x, y] of points) c!.lineTo(x, y)
    c!.fill()
  }
  // Broken edges and separate glazes let the paper show through the wash.
  for (let i = 0; i < 150; i++) {
    ink(i % 3 ? '#9ec5d8' : mist, 0.014 + random() * 0.024)
    wash(369 + scatter() * 222, 90 + scatter() * 46, random() * 138 + 18, random() * 27 + 2, scatter() * 0.12)
  }
  const sun = 310 + scatter() * 45
  ink('#f5be60', 0.17)
  wash(sun, 60, 21, 21)
  ink('#f7b752', 0.83)
  wash(sun, 60, 16.4, 16.4)
  for (let i = 0; i < 16; i++) {
    ink('#fffefa', 0.07 + random() * 0.22)
    wash(sun + scatter() * 68, 63 + scatter() * 12, random() * 53, random() * 2.2, -0.06)
  }
  // Three ridgelines. Each is built from slightly displaced transparent passes.
  for (let row = 0; row < 3; row++) {
    const y0 = 88 + row * 16,
      phase = random() * Math.PI * 2
    const ridge = (x: number) => y0 + Math.sin(x / 63 + phase) * 9 + Math.sin(x / 28 + row) * 4
    for (let j = 0; j < 6; j++) {
      ink([mist, far, low][row], row === 0 ? 0.065 : 0.085)
      const points = [
        [0, 140],
        [635, 140],
      ]
      for (let x = 635; x >= 0; x -= 2) points.push([x, ridge(x) + scatter() * 3 + random() * 6])
      path(points)
    }
    for (let i = 0; i < 164; i++) {
      const x = random() * width
      ink(row > 1 ? hill : '#faf9f5', random() * 0.1)
      wash(x, ridge(x) + random() * 18, random() * 35, random() * 4.5, scatter() * 0.22)
    }
  }
  ink(straw, 0.75)
  path([
    [0, 154],
    [0, 137],
    [113, 132],
    [240, 122],
    [359, 126],
    [527, 111],
    [640, 129],
    [640, 159],
  ])
  for (let i = 0; i < 1200; i++) {
    const x = random() * 640
    const y = 127 + (x < 340 ? Math.sin(x / 51) * 7 : Math.cos(x / 52) * 6) + scatter() * 12
    ink([low, straw, hill, '#fcf8ee'][i % 4], 0.05 + random() * 0.34)
    wash(x, y, random() * 21 + 1, random() * 3.3, scatter() * 0.2)
  }
  // A pale footpath bends down from the schoolhouse.
  c.beginPath()
  c.moveTo(402, 115)
  c.bezierCurveTo(380, 128, 318, 128, 260, 157)
  c.lineTo(344, 157)
  c.bezierCurveTo(312, 146, 402, 131, 408, 115)
  ink('#ffefd2', 0.86)
  c.fill()
  function tree(x: number, y: number, scale: number, back = false) {
    c!.save()
    c!.translate(x, y)
    c!.scale(scale, scale)
    ink('#555a38', 0.17)
    wash(-18, 1, 35, 3, -0.06)
    const leaves: number[][] = []
    // Keep the boughs visible through the stippled canopy.
    function bough(x: number, y: number, len: number, tilt: number, n: number) {
      const a = x + Math.sin(tilt) * len,
        b = y - Math.cos(tilt) * len
      ink(back ? '#656b55' : '#604431', 0.59 + n * 0.042)
      line(x, y, a, b, 0.48 + n * n * 0.15)
      if (n < 2) leaves.push([a, b])
      if (!n) return
      bough(a, b, len * (0.6 + 0.2 * random()), tilt - 0.62 + random() * 0.61, n - 1)
      bough(a, b, len * (0.6 + 0.2 * random()), tilt + 0.21 + random() * 0.74, n - 1)
      if (n === 3) bough(a, b, len * 0.82, -0.7 * tilt - 0.2, n - 1)
    }
    bough(0, 0, 31, -0.16, 5)
    for (const [a, b] of leaves) {
      if (winter) {
        if (random() < 0.3) {
          ink(leaf, 0.75)
          wash(a, b, 0.85, 1.32, 0.3)
        }
        continue
      }
      for (let s = 0; s < 10; s++) {
        const top = b < -57
        const color = back ? (s % 2 ? hill : low) : s % 3 === 1 ? leaf : s % 3 === 2 || top ? tip : dark
        ink(color, 0.1 + random() * 0.3)
        const r = 1 + random() ** 2 * 8
        wash(a + scatter() * 10, b + scatter() * 11 - (s % 3 === 2 ? 3 : 0), r, 0.7 * r, random() * Math.PI)
      }
    }
    for (let i = 0; i < (winter ? 42 : 330); i++) {
      const [a, b] = leaves[Math.floor(random() * leaves.length)]
      ink(winter ? '#fffef9' : i % 3 === 0 ? dark : i % 3 === 1 ? tip : '#ffe9bc', 0.3 + random() * 0.55)
      wash(a + scatter() * 22, b + scatter() * 24, random() * 2 + 0.2, random() + 0.45, random() * 4)
    }
    c!.restore()
  }
  tree(332, 116, 0.38, true)
  tree(363, 116, 0.53, true)
  tree(476, 118, 0.73, true)
  // The roof, doorway and little panes are drawn at a different scale from
  // the brush texture so they remain legible in the phone margin.
  ink('#fffae9', 0.96)
  path([
    [365, 116],
    [365, 95],
    [390, 79],
    [412, 96],
    [412, 116],
  ])
  ink('#e5ceaa', 0.94)
  path([
    [410, 116],
    [410, 98],
    [455, 96],
    [455, 115],
  ])
  ink('#745136', 0.85)
  path([
    [435, 87],
    [435, 70],
    [441, 70],
    [441, 89],
  ])
  ink(winter ? '#dce6e9' : '#c26140', 0.98)
  path([
    [389, 76],
    [433, 76],
    [460, 98],
    [409, 100],
  ])
  ink('#97462e', 0.9)
  line(360, 98, 389, 77, 3)
  line(389, 77, 410, 99, 3)
  line(410, 99, 460, 97, 2)
  ink('#42545a', 0.88)
  c.fillRect(386, 102, 8, 14)
  wash(390, 91, 3.5, 3.5)
  for (const x of [371, 400, 416, 428, 440]) {
    c.fillRect(x, 103, 5, 6)
    ink('#fffdeb', 0.77)
    line(x + 2.5, 102, x + 2.5, 109, 0.7)
    ink('#42545a', 0.86)
  }
  tree(515, 122, 1.14 + 0.06 * scatter())
  tree(570, 125, 0.62, true)
  for (let i = 0; i < 260; i++) {
    const x = 70 + random() * 530
    if (x >= 307 && x < 387) continue
    const y = 133 + Math.sin(x * 0.04) * 6 + scatter() * 15
    ink(i % 3 ? low : dark, 0.25 + random() * 0.38)
    line(x, y, x + scatter() * 5, y - 1 - random() * 8, 0.5 + random() * 0.75)
    if (i % 4 === 0) {
      ink(i % 8 ? '#fffef9' : '#efad42', 0.91)
      wash(x, y - 9, 1.8, 1.6)
    }
  }
  // Lift paint away at both ends with a dry brush.
  c.globalCompositeOperation = 'destination-in'
  const sides = c.createLinearGradient(0, 0, width, 0)
  for (const [position, alpha] of [
    [0, 0],
    [0.14, 0.13],
    [0.44, 0.89],
    [0.63, 1],
    [0.86, 1],
    [0.985, 0],
    [1, 0],
  ])
    sides.addColorStop(position, 'rgba(0,0,0,' + alpha + ')')
  c.globalAlpha = 1
  c.fillStyle = sides
  c.fillRect(0, 0, width, height)
  const vertical = c.createLinearGradient(0, 0, 0, height)
  for (const [position, alpha] of [
    [0, 0],
    [0.26, 0.97],
    [0.71, 1],
    [0.8, 0.8],
    [0.91, 0],
    [1, 0],
  ])
    vertical.addColorStop(position, 'rgba(0,0,0,' + alpha + ')')
  c.fillStyle = vertical
  c.fillRect(0, 0, width, height)
  c.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 630; i++) {
    const x = 50 + random() * 564
    const y = i % 2 ? 142 + scatter() * 16 : 53 + scatter() * 32
    ink('#555', i % 2 ? 0.12 : 0.033)
    wash(x, y, random() * 32, random() * 2.5, scatter() * 0.22)
  }
}
export const Season = memo(function Season({ date }: { date: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) illustrate(canvas.current, date)
  }, [date])
  return (
    <div className="day-paint" aria-hidden>
      <canvas ref={canvas} />
      <svg viewBox="0 0 640 172" fill="none" stroke="#454d4d" strokeWidth="1.6" strokeLinecap="round">
        <path d="M360 41q8 0 10 6q0-6 8-9" />
        <path d="M382 31q5-1 8 4q1-5 7-6" />
        <path d="M341 31q5 0 8 4q2-4 5-5" />
      </svg>
    </div>
  )
})
