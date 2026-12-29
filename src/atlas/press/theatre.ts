import { roll, type Plate } from './inks'
import { star, hills, water, boat } from './land'

function wheel(p: Plate, x: number, y: number, r: number, a: number) {
  const { dot, group, line } = p
  group(
    x,
    y,
    r / 60,
    () => {
      dot(0, 0, 60, 'blue', 'ink', 3.7)
      dot(-3, -2, 57, 'wheat', 'ink', 2.6)
      dot(-3, -2, 50, 'pale', 'red', 2)
      for (let i = 0; i < 6; i++) {
        group(
          -3,
          -2,
          1,
          () => {
            dot(0, -32, 12, 'ink', 'rust', 2)
            dot(2, -31, 9, 'teal')
            line('M-7-23Q3-16 10-26', 'paper', 2.5)
            line('M-15-38L-9-21', 'rust')
          },
          i * 60,
        )
      }
      dot(-3, -2, 14, 'rust', 'ink', 2.8)
      dot(-3, -2, 8, 'paper', 'ink', 1.8)
      dot(-3, -2, 4, 'ink')
      line('M18-51Q45-40 49-15M-51-12Q-46-32-32-42', 'cloud', 3.6)
    },
    a,
  )
}
function projector(p: Plate) {
  const { shape, line, box, group, oval, dot } = p
  group(0, 0, 1, () => {
    // Walnut cabinet and lens barrel.
    shape('M-99-55L-65-82 69-82 97-58V44L73 56H-97Z', 'red', 'ink', 4)
    shape('M64 46V-56L88-67 97-57V44L75 53Z', 'rust', 'ink', 2.4)
    box(-104, -61, 176, 112, 'coral', 'ink', 3.4, 12)
    box(-97, -52, 161, 94, 'red', 'ink', 2.3, 9)
    box(-89, -45, 54, 80, 'teal', 'ink', 2.2, 5)
    for (let i = 0; i < 7; i++) line('M-81 ' + (12 - i * 7) + 'h39', 'ink', 3.7)
    line('M-85-40v68H-41', 'sky', 2.5)
    for (const x of [-75, -50]) dot(x, 23, 4.5, 'sun', 'ink', 1.7)
    box(-26, -41, 82, 68, 'wheat', 'ink', 3.1, 6)
    box(-22, -36, 74, 59, 'paper', 'ink', 1, 4)
    line('M-2-22L32 6M-2 6L32-22', 'rust', 2.5)
    for (const [x, y] of [
      [-2, -21],
      [32, 6],
    ]) {
      dot(x, y, 11, 'sun', 'ink', 2.4)
      dot(x, y, 5.4, 'dusk', 'ink', 2)
      dot(x - 1, y - 1, 2, 'cloud')
    }
    box(79, -26, 46, 48, 'ink', 'ink', 2, 5)
    for (let i = 0; i < 5; i++) line('M' + (85 + i * 6) + '-22V17', 'teal', 2.9)
    box(116, -34, 21, 62, 'wheat', 'ink', 3, 7)
    oval(137, -3, 14, 31, 'teal', 'ink', 2.8)
    oval(140, -4, 8, 24, 'pale', 'ink', 2)
    line('M142-19Q146-4 142 9', 'cloud', 3)
    for (const x of [-90, 41]) box(x, 52, 27, 13, 'ink', 'ink', 2, 2)
    line('M-41-53L-74-109M28-55L54-110', 'ink', 14)
    line('M-43-56L-70-105M28-58L50-104', 'teal', 6)
    wheel(p, -72, -119, 65, 12)
    wheel(p, 52, -114, 54, 28)
    for (const [x, y] of [
      [-96, -52],
      [-96, 42],
      [64, 41],
      [63, -52],
    ])
      dot(x, y, 2.5, 'paper')
    box(-130, 66, 239, 10, 'sun', 'ink', 3, 4)
  })
}

function strip(p: Plate) {
  const { group, box, line, shape } = p
  group(6, 325, 1, () => {
    shape('M-30-4Q77-45 176-8Q289 21 428-53L418 29Q301 116 169 65T-25 109Z', 'ink', 'ink', 2.5)
    const frames = [
      [-18, 3, -15],
      [47, -8, -3],
      [111, -4, 10],
      [174, 11, 11],
      [236, 16, -3],
      [300, 9, -11],
      [362, -9, -14],
    ]
    for (const [i, [x, y, a]] of frames.entries())
      group(
        x,
        y,
        1,
        () => {
          box(-27, 3, 54, 43, i % 2 ? 'sky' : 'teal', 'ink', 1.3, 2)
          for (let j = 0; j < 5; j++) {
            box(-27 + j * 12, -5, 7, 5, 'paper', undefined, 0, 1)
            box(-27 + j * 12, 49, 7, 5, 'paper', undefined, 0, 1)
          }
          p.crop('M-26 4H26V45H-26Z', () => {
            p.dot(27 - i * 8, 17, 10, i % 2 ? 'paper' : 'sun')
            shape('M-31 39L-9 22 2 33 12 20 30 34V47H-31Z', 'blue')
            box(-28, 37, 56, 10, 'water')
            line('M-16 40H6m4 2h7', 'paper', 1.3)
          })
        },
        a,
      )
  })
}

export function theatre(p: Plate) {
  const { box, shape, line, group, dot } = p
  box(0, 0, 400, 400, 'blue')
  const rand = roll(1766)
  for (let i = 0; i < 110; i++) dot(rand() * 400, rand() * 200, 0.45 + 1.08 * rand(), i % 3 ? 'paper' : 'sky')
  for (const [x, y, r] of [
    [85, 62, 13],
    [137, 26, 5],
    [189, 54, 8],
    [226, 36, 7],
    [270, 134, 11],
    [212, 106, 6],
    [287, 72, 5],
    [368, 115, 10],
    [115, 48, 6],
  ])
    star(p, x, y, r, 'sun')
  dot(294, 79, 48, 'pale')
  dot(309, 67, 41, 'blue')
  star(p, 300, 70, 16, 'paper', 7)
  star(p, 324, 88, 6, 'sun')
  star(p, 316, 43, 4, 'sky')
  line('M144 65L219 21M150 72L187 51', 'mist', 1.25)
  star(p, 144, 65, 9, 'paper')
  hills(p, 225)
  water(p, 225, 286)
  boat(p, 341, 279, 0.62)
  // The sweeping beam lights up the tiny paper plane.
  shape('M275 228L402 80V232Z', 'pale')
  shape('M278 220L402 114V203Z', 'wheat')
  line('M288 210L396 134M301 206L399 174', 'paper', 2)
  group(
    340,
    166,
    1,
    () => {
      shape('M-47-18H44L-6 28-11 7Z', 'paper', 'ink', 2.5)
      shape('M-33 3L44-18-19 13Z', 'coral', 'ink', 2)
      shape('M-20 13L-9 8-7 26Z', 'rust', 'ink', 2)
    },
    -14,
  )
  group(149, 238, 0.94, () => projector(p), -5)
  strip(p)
}
