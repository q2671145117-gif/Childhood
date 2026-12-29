import { roll, type Plate, type Tint } from './inks'

export function star(p: Plate, x: number, y: number, size: number, ink: Tint = 'sun', angle = 0) {
  p.group(x, y, size / 10, () => p.shape('M0-11 Q1-1 8 0 Q1 1 0 11 Q-1 1-8 0 Q-1-1 0-11', ink), angle)
}

export function sun(p: Plate, x: number, y: number, r: number) {
  const { group, line, dot } = p
  group(x, y, r / 50, () => {
    for (let i = 0; i < 48; i++) {
      const end = i % 3 === 0 ? 87 : i % 2 === 0 ? 70 : 62
      group(0, 0, 1, () => line('M0-55V-' + end, 'pale', i % 3 === 0 ? 2.6 : 1.1), i * 7.5)
    }
    dot(0, 0, 51, 'pale', 'paper', 2)
    dot(0, 0, 47, 'sun')
    for (let i = 0; i < 8; i++) {
      const d = Math.sqrt(47 * 47 - (18 + 3.6 * i) ** 2)
      line('M-' + d + ' ' + (18 + 3.6 * i) + 'h' + 2 * d, 'wheat', i * 0.32 + 0.6)
    }
  })
}

export function sky(p: Plate, x = 265, y = 105, r = 58) {
  const { box, line, shape, group } = p
  box(0, 0, 400, 400, 'sky')
  // Horizontal cuts shorten towards the top of the sky.
  for (let i = 0; i < 21; i++) line('M0 ' + (92 + i * 5) + 'h400', 'mist', 0.7 + i * 0.19)
  box(0, 197, 400, 203, 'mist')
  sun(p, x, y, r)
  function cloud(cx: number, cy: number, size: number) {
    group(cx, cy, size, () => {
      shape(
        'M-101 0Q-99-4-57-6C-53-17-42-19-31-13C-21-40 13-33 15-19Q32-27 40-10Q46-15 57-8L103-3L96 0Z',
        'cloud',
      )
      line('M-77 6h24m7 0h52M27 10h32M70 5h20M-24-6h42M-33-3h18', 'paper', 2.1)
      line('M-87 0h135m8 0h30', 'wheat', 1.8)
    })
  }
  cloud(34, 119, 1.16)
  cloud(359, 151, 0.94)
  cloud(220, 60, 0.42)
}

export function bird(p: Plate, x: number, y: number, s = 1, a = 0, ink: Tint = 'ink') {
  p.group(x, y, s, () => p.shape('M-21-5Q-7-5 0 1Q9-10 24-7Q7-4 3 6L-2 6Q-6-1-21-5', ink), a)
}

export function hills(p: Plate, h = 220) {
  const { group, shape, line, box } = p
  group(0, h, 1, () => {
    shape('M0 1V-78L55-67 80-44 130-51 186-19 211-16 263-44 298-37 342-68 400-42V1Z', 'sky')
    shape('M0 1V-64Q54-63 110-16L155-7 199 0 261-18 311-12 354-42 400-57V1Z', 'water')
    shape('M0 1V-38L28-41 65-13 126 1M216 1L293-11 334-10 359-21 400-32V1', 'teal')
    line('M2-6L39-6 58-3M255-1L287-6H324M311-18L325-23M349-36L366-43', 'mist', 1.3)
    for (let i = 0; i < 17; i++) {
      const x = i * 3 + 6
      box(x, -(x < 42 ? 20 : 13) - ((i * 7) % 9), 2.1, 7 + (i % 4), 'sky')
    }
  })
}

export function water(p: Plate, y: number, sunX = 266) {
  const { box, line, group, shape } = p
  const rand = roll(91834)
  box(0, y, 400, 400 - y, 'water')
  line('M0 ' + y + 'h400', 'blue', 1.9)
  // One or two broad cuts flank the ladder of sunlight.
  for (let i = 0; i < 105; i++) {
    const depth = Math.pow(rand(), 1.3)
    const x = rand() * 430 - 20
    const length = rand() * 29 + 3 + depth * 13
    const ink = i % 3 === 0 ? 'teal' : i % 4 === 0 ? 'paper' : 'sky'
    line('M' + x + ' ' + (y + 4 + depth * (396 - y)) + 'h' + length, ink, 0.8 + depth * 1.6)
  }
  for (let i = 0; i < 36; i++) {
    const w = 18 + rand() * 41
    const x = sunX + (rand() - 0.5) * 56 - w / 2
    const h = y + 3 + i * 4.3
    line('M' + x + ' ' + h + 'h' + w, i % 4 ? 'pale' : 'cloud', 2.3 + rand())
  }
  for (let i = 0; i < 12; i++) {
    const x = rand() * 410 - 6
    group(x, y + 30 + rand() * 185, 0.5 + rand(), () => {
      shape('M-16 0L-5-2 2-6 10-1 19 1 4 0-1-2-5 0Z', i % 2 ? 'teal' : 'mist')
    })
  }
}

export function boat(p: Plate, x: number, y: number, s = 1, heading = 1) {
  const { shape, group, line } = p
  group(
    x,
    y,
    s,
    () => {
      line('M-23 3h56m-52 4h14m9 1h12M-5-39v38', 'ink', 1.7)
      shape('M-25-5L25-6 16 1-17 1Z', 'red', 'ink', 1.8)
      shape('M-6-37L-6-10-24-10Q-11-24-6-37M-2-40Q18-17 19-10H-1Z', 'cloud', 'ink', 1.3)
      shape('M-2-37L7-10H-1Z', 'pale')
      shape('M-6-40l-12 2 12 3Z', 'red')
    },
    0,
    heading,
  )
}

export function cypress(p: Plate, x: number, y: number, height: number, ink: Tint = 'pine') {
  const { group, shape, line } = p
  group(x, y, height / 100, () => {
    shape('M-1 0L-2-13Q-12-15-10-41Q-10-66 0-101Q9-64 10-39Q12-15 2-13L1 0Z', ink, 'ink', 1.6)
    line('M-4-29Q-8-41-3-58M-4-64L-1-78M1-52L3-42', 'leaf', 2.3)
    line('M0-8L0-47M-1-22L-5-32M1-25L6-36', 'ink')
  })
}

export function branch(p: Plate, x: number, y: number, s: number, angle: number, ink: Tint = 'pine') {
  const { group, shape, line } = p
  group(
    x,
    y,
    s,
    () => {
      line('M0 0Q12-39-6-95', 'ink', 2.8)
      for (let i = 0; i < 5; i++) {
        const side = i % 2 ? -1 : 1
        group(
          i === 4 ? 1 : 5,
          -12 - 14 * i,
          1 - i * 0.06,
          () => {
            shape('M-1-1Q18-31 37-30Q34-9 2 0Z', i % 2 ? 'teal' : ink, 'ink', 1.7)
            line('M1-1Q14-11 25-19', 'leaf', 1.7)
          },
          12 - i * 6,
          side,
        )
      }
      shape('M-5-88Q-24-95-26-124Q-5-119-5-88', 'leaf', 'ink')
      line('M-4-87L-17-108', 'ink')
    },
    angle,
  )
}

export function flower(p: Plate, x: number, y: number, r: number, tint: Tint = 'pale', n = 9) {
  const { group, oval, dot, line } = p
  group(
    x,
    y,
    r / 32,
    () => {
      for (let i = 0; i < n; i++) {
        group(
          0,
          0,
          1,
          () => {
            oval(
              0,
              -20,
              Math.max(4.7, 58 / n),
              13,
              i % 3 === 0 && tint === 'sun' ? 'wheat' : tint,
              'ink',
              1.25,
            )
            line('M0-12L0-24', tint === 'sun' ? 'coral' : 'wheat', 1.8)
          },
          (360 * i) / n,
        )
      }
      dot(0, 0, 12.4, tint === 'sun' ? 'rust' : 'sun', 'ink', 2.3)
      if (r > 9) {
        const rand = roll(1435)
        for (let i = 0; i < 36; i++) {
          const a = i * 2.39996
          const d = Math.sqrt(i) * 1.8
          dot(d * Math.cos(a), d * Math.sin(a), 0.7 + 0.7 * rand(), i % 3 ? 'ink' : 'wheat')
        }
      }
    },
    x + y,
  )
}
export function meadow(p: Plate, x: number, y: number, s: number, flip = false) {
  const { group, shape } = p
  group(
    x,
    y,
    s,
    () => {
      shape('M-12 15V-109Q22-128 37-73Q85-92 91-41Q138-59 155-4L174 15Z', 'pine', 'ink')
      branch(p, 18, -42, 0.85, 14, 'leaf')
      branch(p, 63, -8, 0.64, -4)
      branch(p, 96, -2, 0.68, 41, 'teal')
      for (const [a, b, r, t] of [
        [0, -88, 31, 'coral'],
        [36, -70, 14, 'paper'],
        [20, -19, 38, 'sun'],
        [71, -35, 22, 'red'],
        [99, -21, 14, 'paper'],
        [123, -2, 26, 'coral'],
      ] as const)
        flower(p, a, b, r, t)
    },
    0,
    flip ? -1 : 1,
  )
}
