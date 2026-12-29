import type { Plate } from './inks'
import { sky, bird, meadow, branch, flower, cypress } from './land'

export function butterfly(p: Plate, x: number, y: number, s: number, angle: number) {
  const { group, shape, line, dot } = p
  group(
    x,
    y,
    s,
    () => {
      for (const sign of [-1, 1])
        group(
          0,
          0,
          1,
          () => {
            shape('M0 3C14-26 51-41 44-22Q42-9 25 2C42 29 9 32 1 7Z', 'ink', 'ink', 2.7)
            shape('M4 0Q17-22 37-25L31-12 20-2Z', 'sun')
            shape('M5 4L23 3Q31 14 20 19Q10 17 5 4', 'coral')
            line('M6 4L20-2 29-17M6 3L23-8M9 4L19 11', 'ink')
            line('M2-7Q3-17 10-17', 'ink', 1.8)
            for (const [a, b] of [
              [39, -21],
              [34, -13],
              [31, -8],
              [26, 10],
              [16, 21],
            ])
              dot(a, b, 1.5, 'paper')
          },
          0,
          sign,
        )
      p.oval(0, 3, 3, 13, 'ink')
    },
    angle,
  )
}

function panes(p: Plate, x: number, y: number, w: number, h: number, n: number) {
  const { group, shape, line, box } = p
  const unit = w / n
  group(x, y, 1, () => {
    box(0, 0, w, h, 'paper', 'ink', 2.1)
    for (let i = 0; i < n; i++) {
      group(i * unit + 2, 3, 1, () => {
        const a = unit - 4,
          b = h - 6
        const d =
          'M0 ' +
          b +
          'V' +
          a * 0.5 +
          'Q0 0 ' +
          a * 0.5 +
          ' 0Q' +
          a +
          ' 0 ' +
          a +
          ' ' +
          a * 0.5 +
          'V' +
          b +
          'Z'
        shape(d, i % 3 ? 'teal' : 'water', 'ink', 1.6)
        p.crop(d, () => {
          shape('M-3 7L27-10 28-1 -4 33M-4 37L30 6 31 11-4 47', 'mist')
          line('M0 26h' + a + 'M' + a * 0.5 + ' 0V' + b, 'ink', 1.2)
          if (i % 3 !== 1) {
            branch(p, 8, h + 0.5, 0.24, i % 2 ? 21 : -6, 'leaf')
            flower(p, 8, h - 18, 6, i % 2 ? 'red' : 'sun')
          }
        })
      })
    }
  })
}
function dome(p: Plate) {
  const { box, shape, line, group, oval, dot } = p
  // Far galleries behind the walk-through conservatory.
  for (const flip of [-1, 1]) {
    group(
      200,
      219,
      1,
      () => {
        shape('M76-6L129-42 177-6Z', 'teal', 'ink', 3)
        line('M133-40L145-4M129-39V-3M125-39L92-5', 'pale', 3)
        box(86, -7, 93, 11, 'red', 'ink', 2)
        panes(p, 82, 4, 92, 77, 4)
      },
      0,
      flip,
    )
  }
  group(200, 207, 1, () => {
    line('M0-158V-105', 'ink', 2.8)
    dot(0, -154, 5, 'sun', 'ink')
    shape('M0-148Q11-155 23-147L41-149 32-141 39-136Q20-129 0-136Z', 'red', 'ink', 1.55)
    shape('M-104 8Q-95-84-18-98L0-126 18-98Q95-84 104 8Z', 'teal', 'ink', 3.3)
    shape('M-92-3Q-85-68-18-96Q-51-73-53-3Z', 'sky')
    shape('M-43-3Q-37-81-9-98Q-22-66-11-3Z', 'mist')
    shape('M24-4Q32-76 11-98Q49-77 61-5Z', 'water')
    for (const dir of [1, -1])
      group(
        0,
        0,
        1,
        () => {
          for (let i = 0; i < 4; i++) {
            const rib = 'M' + (9 + i * 25) + ' 0Q' + (14 + i * 18) + '-79 4-103'
            line(rib, 'ink', 5.8)
            line(rib, 'paper', 2.5)
          }
          line('M1-66Q50-62 79-52M1-30Q66-28 100-15', 'ink', 5.3)
          line('M0-66Q50-62 79-52M0-30Q66-28 100-15', 'pale', 2.5)
        },
        0,
        dir,
      )
    box(-20, -105, 40, 8, 'sun', 'ink', 2, 4)
    oval(0, -118, 10, 6, 'teal', 'ink', 2.3)
    line('M-5-121L-7-118', 'paper', 2)
    box(-112, -4, 224, 11, 'pale', 'ink', 2.4, 1)
    box(-108, 6, 216, 9, 'teal', 'ink', 2.2)
    for (let i = -8; i <= 8; i++) dot(i * 12, 10, 1.8, 'paper')
    panes(p, -105, 16, 210, 71, 10)
    box(-112, 86, 224, 11, 'red', 'ink', 2.2, 1)
    // The doors open onto a little patch of gold.
    shape('M-48 97V23Q-48-13 0-31Q48-13 48 23V97Z', 'paper', 'ink', 3)
    shape('M-38 95V26Q-38-8 0-21Q38-8 38 26V95Z', 'sky', 'ink', 2.2)
    for (let i = -2; i <= 2; i++) line('M0 26L' + 15 * i + ' ' + (-21 + 10 * Math.abs(i)), 'ink', 1.8)
    box(-38, 24, 76, 71, 'blue', 'ink', 2)
    box(-36, 25, 72, 9, 'leaf', 'ink')
    box(-22, 35, 44, 60, 'pale', 'ink')
    dot(0, 6, 11, 'red', 'ink', 2)
    dot(0, 6, 5, 'pale')
    for (const dir of [1, -1])
      group(
        0,
        0,
        1,
        () => {
          shape('M34 35L13 43V93L34 99Z', 'teal', 'ink', 2)
          box(18, 45, 10, 25, 'sky', 'ink', 1.7)
          box(18, 75, 10, 14, 'water', 'ink', 1.7)
          line('M18 63L28 50', 'paper', 2)
          line('M24 98L23 113', 'ink', 2)
        },
        0,
        dir,
      )
    box(-41, 96, 82, 6, 'wheat', 'ink')
    box(-48, 102, 96, 6, 'paper', 'ink')
  })
}

export function garden(p: Plate) {
  const { shape, line, group } = p
  sky(p, 102, 113, 54)
  bird(p, 88, 120, 0.8, 4)
  bird(p, 122, 104, 0.4, -15)
  bird(p, 146, 84, 0.5, 12)
  shape('M0 204Q100 103 208 196Q357 132 400 174V410H0Z', 'leaf')
  for (let i = 0; i < 7; i++)
    cypress(p, 371 - i * 8, 224, i % 3 === 2 ? 108 : 82 + i * 1.5, i % 2 ? 'teal' : 'pine')
  cypress(p, 74, 228, 67)
  cypress(p, 59, 225, 86, 'teal')
  dome(p)
  shape(
    'M158 316L242 316Q232 328 285 348Q308 363 286 397L106 404Q61 375 138 353Q186 336 158 316',
    'paper',
    'ink',
    2,
  )
  for (let i = 0; i < 6; i++) {
    const x = 153 - 12 * i
    const y = 327 + i * 12
    line('M' + x + ' ' + y + 'h' + (81 + i * 24), 'wheat', 2.4 + i * 0.63)
    line('M' + (x + 19) + ' ' + (y + 3) + 'h' + (26 + i * 14), 'coral', 1.2)
  }
  meadow(p, 0, 363, 1.2)
  meadow(p, 400, 374, 1.32, true)
  meadow(p, 14, 414, 0.86)
  meadow(p, 376, 410, 0.91, true)
  group(
    63,
    238,
    1,
    () => {
      line('M2 4Q-6 34 12 121', 'ink', 5)
      branch(p, 4, 80, 0.64, 57)
      branch(p, 7, 95, 0.46, -62, 'leaf')
      flower(p, 0, 0, 58, 'sun', 15)
    },
    -8,
  )
  flower(p, 344, 290, 42, 'coral', 11)
  flower(p, 292, 359, 31, 'sun', 12)
  branch(p, 286, 415, 0.6, -46)
  butterfly(p, 298, 99, 0.86, -18)
  butterfly(p, 122, 309, 0.44, 22)
}
