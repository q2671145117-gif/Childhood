import type { Plate } from './inks'
import { sky, hills, water, bird, boat, meadow, cypress } from './land'

function viaduct(p: Plate) {
  const { box, shape, line, group } = p
  box(-40, -8, 480, 18, 'ink')
  for (let i = 0; i < 5; i++) {
    group(i * 102 - 18, 0, 1, () => {
      shape('M0 8H108V122L99 129H86V62A38 38 0 0 0 10 62V122L0 126Z', 'ink')
      shape('M0 8H102V122H96V63A45 45 0 0 0 6 63V122H0Z', 'wheat', 'ink', 2.5)
      shape('M6 122V63A45 45 0 0 1 96 63V122H90V63A39 39 0 0 0 12 63V122Z', 'paper', 'ink', 1.9)
      for (let i = 0; i <= 10; i++) {
        group(51, 63, 1, () => line('M39 0H45', 'ink', 1.15), 180 + i * 18)
      }
      box(41, 15, 20, 6, 'pale', 'ink', 1.4)
      shape('M46 21H56L54 33H48Z', 'red', 'ink', 1.3)
      for (let y = 62; y < 127; y += 13) {
        line('M-6 ' + y + 'h18', 'ink', 1.15)
        line('M-3 ' + (y + 5) + 'h8', 'wheat', 2.2)
      }
      box(-10, 119, 22, 11, 'coral', 'ink', 1.7, 1.2)
      box(-13, 129, 28, 7, 'ink')
      line('M-10 131H12', 'paper', 1.9)
      line('M-18 136H23M-4 140H18', 'blue', 1.7)
    })
  }
  box(-40, -6, 480, 5, 'teal')
  box(-40, -2, 480, 7, 'coral', 'ink', 1.9)
  box(-40, 5, 480, 5, 'paper', 'ink', 1.5)
  line('M-30 11H430', 'ink', 2.5)
}

function tram(p: Plate) {
  const { box, shape, line, dot, group } = p
  for (let i = 0; i < 2; i++) {
    group(i * 153, 0, 1, () => {
      box(24, -102, 63, 12, 'teal', 'ink', 2, 4)
      box(7, -31, 141, 20, 'ink')
      for (const x of [15, 34, 105, 124]) {
        dot(x, -16, 9.5, 'ink')
        dot(x, -16, 6.2, 'dusk', 'paper', 1)
        dot(x, -16, 3.4, 'ink')
      }
      line('M3-101L14-108H134L152-100V-96H1Z', 'ink', 2)
      box(7, -105, 136, 10, 'ink', undefined, 0, 3)
      line('M16-102H135', 'sky', 1.8)
      box(0, -98, 146, 73, 'red', 'ink', 2.6, 4)
      box(2, -89, 141, 34, 'paper', 'ink', 1.6)
      line('M1-50H145M1-33H145', 'wheat', 2)
      for (let j = 0; j < 6; j++) {
        const x = 8 + 22 * j
        box(x, -85, 17, 25, 'blue', 'ink', 1.8, 2)
        box(x + 1, -83, 15, 5, j % 2 ? 'pale' : 'sun')
        shape('M' + (x + 2) + '-77h13l-11 14h-2Z', 'teal')
        if ((j + i) % 3 === 0) {
          dot(x + 9, -68, 3.9, 'ink')
          line('M' + (x + 4) + '-61q5-7 10 0', 'ink', 4)
        } else if (j % 2) {
          line('M' + (x + 2) + '-69l7-7m-5 12 8-10', 'mist', 1.4)
        }
      }
      box(117, -91, 19, 63, 'red', 'ink', 1.5, 1)
      box(120, -85, 13, 26, 'teal', 'ink', 1.4, 2)
      line('M120-50H133M120-32H133', 'wheat', 1.3)
      line('M122-45V-40M2-23H21M108-20h34', 'ink', 2.2)
      shape('M42-45H56L60-49 64-45H78L73-42H64L60-38 56-42H47Z', 'paper')
      dot(60, -43.5, 2.2, 'sun')
      if (!i) box(145, -90, 6, 57, 'blue', 'ink')
    })
  }
  group(303, 0, 1, () => {
    shape('M-7-98Q13-106 29-98Q49-87 49-58V-32L41-20H-7Z', 'red', 'ink', 2.8)
    shape('M-6-98Q11-108 31-98L36-93H-6Z', 'ink')
    shape('M-6-91H31Q47-82 48-53H-6Z', 'paper', 'ink', 1.5)
    box(-1, -85, 16, 26, 'blue', 'ink', 1.7, 2)
    shape('M19-85H30Q40-76 41-59H19Z', 'teal', 'ink', 1.8)
    line('M0-75L7-82M4-71L13-81M23-67L31-77', 'mist', 1.5)
    line('M-5-48H47M-5-33H46', 'wheat', 2)
    box(-7, -25, 58, 9, 'ink')
    line('M-4-21H40', 'sky', 1.5)
    dot(20, -95, 6, 'pale', 'ink', 2)
    dot(20, -95, 3, 'sun')
    dot(20, -44, 8, 'paper', 'ink', 2)
    dot(20, -44, 5, 'sun')
    box(13, -22, 16, 10, 'blue', 'ink', 2, 2)
    line('M15-18H26', 'paper')
  })
  line('M196-106L235-125 192-141H220M179-140H221M217-106L246-125 208-140', 'ink', 3)
}

export function rail(p: Plate) {
  const { group, shape, box, line, dot } = p
  sky(p, 253, 85, 61)
  bird(p, 98, 101, 0.68, -10)
  bird(p, 116, 83, 0.43, -3)
  bird(p, 162, 90, 0.85, 7)
  hills(p, 290)
  water(p, 290, 238)
  boat(p, 258, 380, 0.64)
  cypress(p, 46, 221, 109)
  cypress(p, 19, 226, 88)
  cypress(p, 368, 245, 115)
  cypress(p, 393, 249, 140, 'leaf')
  // Clock tower above the station canopy.
  group(94, 152, 1, () => {
    box(-29, -29, 58, 88, 'pale', 'ink', 2.4)
    box(-25, -27, 8, 77, 'wheat')
    box(15, -27, 11, 77, 'coral')
    line('M-20 45V-25M15 45V-25', 'ink', 1.25)
    shape('M-38-29Q-12-32-5-80H5Q12-32 38-29Z', 'teal', 'ink', 2.5)
    shape('M-2-79Q-6-47-20-32H0Z', 'mist')
    line('M7-61Q11-37 19-31M-1-80V-98', 'ink', 2)
    shape('M1-98L21-94 1-90Z', 'red')
    box(-34, -31, 68, 7, 'paper', 'ink', 2, 1)
    dot(-3, -5, 16, 'cloud', 'ink', 2.4)
    line('M-3-4V-15M-3-4L5-2', 'ink', 2.4)
    dot(-3, -4, 2.5, 'red')
    line('M-28 14H27', 'ink', 3)
    box(-15, 22, 21, 21, 'blue', 'ink', 2)
  })
  group(
    0,
    263,
    1,
    () => {
      line('M-10-132Q160-143 221-140T440-157', 'ink', 1.5)
      viaduct(p)
      tram(p)
    },
    -4.8,
  )
  meadow(p, 404, 410, 1.02, true)
  meadow(p, -1, 409, 0.98)
}
