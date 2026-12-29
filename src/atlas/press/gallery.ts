import { type Plate } from './inks'
import { bird, boat, sky, hills, water, branch, flower, star } from './land'

function camera(p: Plate) {
  const { box, shape, line, dot, group, oval } = p
  // Woven leather loop and a polished silver top plate.
  shape(
    'M-127-46C-224-105-231 12-235 21C-182 58-198 105-156 104Q-110 102-69 69L-81 59Q-120 74-161 82C-194 71-158-12-206 6Q-198-64-130-24Z',
    'red',
    'ink',
    3.5,
  )
  line('M-127-33Q-175-67-195-34M-180 50Q-171 116-106 75', 'wheat', 3)
  box(93, -100, 37, 18, 'teal', 'ink', 3, 4)
  box(-122, -99, 46, 18, 'paper', 'ink', 3, 3)
  for (let i = 0; i < 7; i++) line('M' + (98 + i * 4) + '-97v10M' + (-116 + i * 5) + '-96v10', 'ink', 2.1)
  box(-61, -97, 24, 15, 'ink', undefined, 0, 4)
  box(-59, -101, 21, 8, 'red', 'ink', 2.4, 3)
  box(-141, -86, 282, 166, 'paper', 'ink', 5, 18)
  box(-136, -31, 272, 97, 'teal', 'ink', 2, 4)
  shape('M-140-63Q-140-38-61-44V-33H-141M52-40Q124-39 139-65V-33H51Z', 'mist')
  line('M-135-38H134M-136 72H136', 'ink', 3)
  line('M-111-79H-54M80-80H120', 'wheat', 2.5)
  // The prism and viewfinder.
  shape('M-48-63L-27-111H43L65-65V-35H-49Z', 'teal', 'ink', 3.5)
  shape('M-39-66L-22-104H34L52-67Z', 'paper', 'ink', 2.1)
  line('M-18-96H30M-22-89H33M-26-82H37', 'ink', 2.8)
  box(71, -75, 44, 28, 'ink', 'blue', 2, 5)
  box(76, -71, 33, 19, 'water', 'paper', 1.6, 2)
  shape('M78-70H104L80-54Z', 'mist')
  dot(-96, -59, 12, 'red', 'ink', 2.1)
  dot(-96, -59, 5, 'paper')
  box(-128, -20, 47, 77, 'blue', 'ink', 3.4, 9)
  for (let i = 0; i < 5; i++) line('M' + (-121 + 8 * i) + '-13V49', 'teal', 2.5)
  for (let i = 0; i < 7; i++) line('M110 ' + (-13 + i * 10) + 'h19', 'blue', 2.1)
  box(-148, -49, 10, 36, 'sun', 'ink', 3, 3)
  box(138, -48, 11, 32, 'wheat', 'ink', 3, 3)
  dot(-67, -12, 6.7, 'red', 'ink', 1.5)
  line('M94 3L116 47', 'ink', 7)
  dot(116, 47, 8, 'paper', 'ink', 2)
  // Aperture, focusing ring, glass.
  group(11, 9, 1, () => {
    dot(0, 0, 77, 'ink', 'ink', 3)
    dot(0, 0, 70, 'ink', 'pale', 2.2)
    for (let i = 0; i < 48; i++)
      group(
        0,
        0,
        1,
        () => line('M0-66v' + (i % 4 === 0 ? 8 : 5), i % 4 ? 'mist' : 'sun', i % 4 ? 1.5 : 3),
        i * 7.5,
      )
    dot(0, 0, 54, 'teal', 'paper', 2.4)
    dot(0, 0, 48, 'blue', 'ink', 3)
    for (let i = 0; i < 6; i++)
      group(0, 0, 1, () => shape('M0-47Q23-47 39-23L22 0 2-23Z', 'teal', 'ink', 1.8), 60 * i)
    dot(0, 0, 26, 'ink', 'ink', 3)
    oval(-19, -17, 9, 11, 'paper')
    dot(-5, -29, 3.8, 'mist')
    star(p, 27, 22, 10, 'sun')
    line('M-35 12Q-27 33-6 37', 'sky', 3.5)
  })
}

export function gallery(p: Plate) {
  const { group, box, shape, line } = p
  sky(p, 149, 109, 58)
  hills(p, 208)
  water(p, 208, 153)
  bird(p, 119, 115, 0.87, -8)
  bird(p, 179, 98, 0.48, -6)
  bird(p, 237, 119, 1.04, 11)
  boat(p, 278, 224, 0.89, -1)
  boat(p, 126, 234, 0.52)
  // The art gallery's stone loggia opens on the water.
  const arch = 'M0-2H400V164H330C328 69 267 25 200 25C133 25 75 58 70 164H0Z'
  shape(arch, 'pale', 'ink', 2.8)
  for (const sign of [-1, 1])
    group(
      sign === 1 ? 0 : 400,
      0,
      1,
      () => {
        p.crop(arch, () => {
          for (let i = 0; i < 8; i++) group(200, 164, 1, () => line('M-173 0H-118', 'ink', 1.5), i * 11.25)
        })
        shape('M28 163Q34 7 199-9V-23H0V171Z', 'coral', 'ink', 3)
        box(0, 146, 76, 15, 'wheat', 'ink', 2)
        box(7, 160, 63, 142, 'paper', 'ink', 2)
        box(10, 160, 15, 138, 'blush', 'ink', 1.5)
        box(58, 160, 10, 138, 'wheat')
        for (let i = 0; i < 4; i++) line('M' + (32 + i * 8) + ' 174v105', 'rust', 1.9)
        box(0, 161, 77, 7, 'red', 'ink', 2.5)
        box(0, 139, 85, 9, 'paper', 'ink', 2.5, 1)
        box(0, 277, 80, 17, 'wheat', 'ink', 3)
      },
      0,
      sign,
    )
  shape('M-4 281L209 276 402 285V402H0Z', 'sun', 'ink', 3)
  for (let i = 0; i < 10; i++) line('M0 ' + (292 + i * 12) + 'L407 ' + (291 + i * 13), 'coral', 2)
  shape('M0 351L156 330 372 369 279 399H83Z', 'rust')
  // A loose print tucked under the strap.
  group(
    35,
    339,
    1,
    () => {
      box(-41, -55, 94, 118, 'paper', 'ink', 3, 3)
      box(-34, -48, 80, 86, 'water', 'ink', 2)
      star(p, -20, -36, 10, 'paper')
      flower(p, 11, -1, 28, 'sun', 11)
      line('M-23 47h40m5 0h13', 'rust')
    },
    -17,
  )
  group(222, 288, 0.98, () => camera(p), -6)
  branch(p, 20, 260, 1.12, 21)
  flower(p, 34, 222, 22, 'coral')
  flower(p, 14, 181, 15, 'sun')
  branch(p, 404, 419, 1.3, -56)
  branch(p, 395, 392, 1.3, -6, 'leaf')
  flower(p, 375, 351, 26, 'red')
  flower(p, 334, 380, 22, 'paper')
  flower(p, 388, 395, 19, 'sun')
}
