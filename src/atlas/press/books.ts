import { roll, type Plate, type Tint } from './inks'
import { butterfly } from './garden'
import { sky, bird, branch, flower, cypress, meadow } from './land'

function shelf(p: Plate, x: number, y: number, seed: number) {
  const { box, line, group } = p
  const rand = roll(seed)
  const jackets: Tint[] = ['red', 'teal', 'mist', 'sun', 'paper', 'coral']
  group(x, y, 1, () => {
    box(0, 0, 61, 75, 'blue', 'ink', 3)
    for (let i = 0; i < 3; i++) {
      const bottom = i * 24 + 22
      let pos = 4
      while (pos < 54) {
        const h = 12 + Math.round(rand() * 7)
        const w = Math.min(58 - pos, Math.round(rand() * 4) + 4)
        const c = jackets[Math.floor(rand() * jackets.length)]
        box(pos, bottom - h, w, h, c, 'ink', 1)
        line('M' + (pos + 1) + ' ' + (bottom - h + 4) + 'h' + (w - 2), c === 'paper' ? 'rust' : 'paper', 1.2)
        pos += w
      }
      box(0, bottom, 61, 3, 'wheat', 'ink', 1.3)
    }
  })
}
function shop(p: Plate) {
  const { shape, box, line, dot, group } = p
  group(207, 182, 1, () => {
    box(58, -102, 21, 44, 'red', 'ink', 2)
    box(54, -106, 28, 8, 'paper', 'ink', 2)
    line('M59-90H79M69-90V-97M74-90V-84', 'ink', 1.5)
    box(-120, -25, 240, 118, 'pale', 'ink', 3)
    shape('M-140-31L-98-88H93L138-31Z', 'teal', 'ink', 3)
    for (let i = 0; i < 6; i++) {
      const x = 99 + 6 * i
      line('M-' + x + ' ' + (-83 + i * 9) + 'h' + (2 * x - 7), 'sky', 2)
      for (let j = 0; j < 14; j++) {
        const u = 15 * j - 97 - (i % 2) * 7
        line('M' + u + ' ' + (-83 + i * 9) + 'v6', 'ink', 1.4)
      }
    }
    box(-139, -31, 278, 8, 'red', 'ink', 2)
    shape('M-55-22V-64L0-122 55-64V-22Z', 'paper', 'ink', 3)
    for (let i = -5; i <= 5; i++) line('M' + i * 10 + '-30v' + (-85 + Math.abs(i) * 10), 'wheat', 2.2)
    shape('M-68-58L0-131 68-58 59-52 0-114-59-52Z', 'red', 'ink', 2.6)
    dot(0, -69, 25, 'paper', 'ink', 2.5)
    dot(0, -69, 19, 'teal', 'ink', 2)
    line('M0-86V-52M-19-70H19', 'paper', 3)
    for (const x of [-106, 45]) shelf(p, x, 9, x + 200)
    // Striped canvas awning with scalloped valance.
    for (let i = 0; i < 13; i++) {
      const a = (i - 6) * 18.5,
        b = (i - 6) * 21
      const path = 'M' + (a - 9.25) + '-26h18.5L' + (b + 10.5) + ' 6Q' + b + ' 19 ' + (b - 10.5) + ' 6Z'
      shape(path, i % 2 ? 'paper' : 'red', 'ink', 1.6)
    }
    line('M-134 2H134', 'ink', 2.3)
    box(-28, 8, 56, 83, 'red', 'ink', 2.6)
    box(-19, 16, 38, 44, 'blue', 'ink', 2)
    box(-15, 19, 30, 36, 'sky')
    shape('M-15 19H7L-15 48Z', 'paper')
    line('M0 18V57M-16 36H16M-16 69H16M-16 75H16', 'ink', 2)
    dot(18, 63, 3, 'sun', 'ink', 1.3)
    for (const x of [-120, -35, 35, 120]) box(x - 3, 13, 6, 79, 'paper', 'ink', 1.5)
    box(-124, 89, 248, 10, 'teal', 'ink', 2.4)
    box(-38, 89, 76, 11, 'wheat', 'ink', 2)
  })
}
function book(p: Plate) {
  const { group, shape, line } = p
  group(
    202,
    341,
    1,
    () => {
      shape(
        'M-158-22Q-91-61 0-20Q88-57 156-23L184 43Q96 23 16 52Q0 64-16 52Q-96 22-184 43Z',
        'red',
        'ink',
        3.3,
      )
      for (const dir of [1, -1])
        group(
          0,
          0,
          1,
          () => {
            shape('M0-12Q76-59 153-27L163 34Q83 16 0 48Z', 'wheat', 'ink', 2.8)
            line('M7 43Q88 11 159 30M8 37Q83 5 158 24', 'rust', 1.5)
            shape('M0-16Q57-63 145-36L152 18Q64 3 0 40Z', 'paper', 'ink', 3)
            for (let i = 0; i < 7; i++) {
              const y = -15 + i * 5.4
              const x = i === 3 ? 117 : 136
              line(
                'M19 ' + y + 'Q69 ' + (y - 25) + ' ' + x + ' ' + (y - 13),
                i === 0 ? 'rust' : 'dusk',
                i === 0 ? 2.3 : 1.2,
              )
            }
          },
          0,
          dir,
        )
      shape('M46 26L66 21 65 61 52 49 42 63Z', 'red', 'ink', 2)
      line('M52 26L49 46', 'wheat', 2)
    },
    -5,
  )
}
export function books(p: Plate) {
  const { box, shape, line, group } = p
  sky(p, 308, 110, 49)
  bird(p, 126, 83, 0.74, -19)
  bird(p, 93, 112, 0.5, 4)
  bird(p, 295, 99, 0.43)
  box(0, 211, 400, 190, 'leaf')
  for (const dir of [1, -1])
    group(
      dir === 1 ? 0 : 400,
      0,
      1,
      () => {
        cypress(p, 72, 245, 120, 'leaf')
        cypress(p, 45, 254, 176)
        cypress(p, 26, 250, 135, 'teal')
        cypress(p, 8, 249, 181)
        shape('M0 244Q31 198 90 235L101 290H0Z', 'pine', 'ink', 2.2)
      },
      0,
      dir,
    )
  shop(p)
  box(0, 289, 400, 111, 'teal')
  meadow(p, 2, 323, 0.92)
  meadow(p, 406, 322, 0.95, true)
  book(p)
  // A stem grows out of the fold, in the direction of the two butterflies.
  line('M198 369Q169 315 156 270T96 208', 'ink', 4)
  branch(p, 177, 324, 0.87, -26, 'leaf')
  branch(p, 131, 254, 0.77, -29)
  flower(p, 86, 182, 18, 'sun')
  flower(p, 130, 236, 11, 'red')
  butterfly(p, 281, 260, 0.91, -26)
  butterfly(p, 275, 68, 0.49, 16)
  meadow(p, 0, 409, 0.55)
  meadow(p, 400, 409, 0.6, true)
}
