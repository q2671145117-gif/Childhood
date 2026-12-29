import type { Plate } from './inks'
import { sky, hills, water, bird, boat, meadow, cypress, branch } from './land'

function lighthouse(p: Plate) {
  const { shape, line, box, group, crop, oval } = p
  const tower = 'M-24 0L-42 162H42L24 0Z'
  shape(tower, 'paper')
  crop(tower, () => {
    for (let i = 0; i < 3; i++) box(-44, 18 + i * 54, 88, 28, 'red')
    shape('M-38-2L-16-3L-28 162H-46Z', 'pale')
    shape('M19-1L32-2L48 170H7Z', 'sky')
    for (let i = 0; i < 3; i++) {
      group(0, i * 54, 1, () => {
        shape('M12 18H35V46H10Z', 'rust')
        shape('M-13 18H-49V46H-13Z', 'coral')
        line('M-44 18H44M-45 46H45', 'ink', 1.4)
        for (let n = 0; n < 4; n++) line('M' + (16 + n * 4) + ' 0l-1 18', 'teal', 1.2)
        box(-7, 0, 9, 15, 'blue', 'ink', 1.5, 3)
        line('M-2 2V7', 'sun', 2.5)
      })
    }
    box(-13, 135, 23, 29, 'ink', 'paper', 1.3, 9)
    box(-9, 147, 14, 17, 'red')
    line('M-9 152H5', 'ink')
  })
  line(tower, 'ink', 3)
  box(-46, 158, 92, 8, 'teal', 'ink', 2.6, 1)
  shape('M-35-9H35L27 1H-27Z', 'teal', 'ink', 2)
  box(-21, -54, 42, 43, 'red', 'ink', 2.3)
  box(-21, -49, 42, 29, 'pale', 'ink', 1.8)
  oval(1, -35, 7, 12, 'sun')
  for (const x of [-19, -10, 10, 19]) line('M' + x + '-49v29', 'ink', 2.5)
  line('M-19-25L-11-40M10-31L17-44', 'cloud', 2)
  shape('M-28-55Q-23-59-17-69Q-6-79 0-84Q6-80 20-67Q23-59 28-55Z', 'red', 'ink', 2.8)
  line('M0-82V-110M-2-79Q-10-69-13-55M3-79Q10-72 16-56', 'ink', 2)
  line('M-7-61L-4-70', 'paper', 2.4)
  shape('M0-107L28-101 21-97 26-92 0-96Z', 'red', 'ink', 1)
  box(-30, -56, 60, 5, 'ink', 'ink', 1, 2)
  box(-39, -13, 78, 5, 'paper', 'ink', 2.4, 1)
  for (let i = -36; i <= 36; i += 9) line('M' + i + '-14v-16', 'ink', 1.9)
  box(-38, -32, 76, 3.6, 'ink', 'ink', 1, 1)
  line('M-38-21H37', 'ink', 1.5)
}

export function post(p: Plate) {
  const { box, group, shape, line, dot } = p
  sky(p, 257, 117, 70)
  hills(p, 255)
  water(p, 255, 249)
  boat(p, 308, 292, 0.75, -1)
  boat(p, 355, 271, 0.34)
  bird(p, 218, 75, 0.87, -15)
  bird(p, 268, 91, 0.52)
  bird(p, 342, 177, 0.68, 8)
  // The light extends to the right hand edge, over the heads of the gulls.
  shape('M125 129L400 88V163Z', 'pale')
  line('M128 130H400M200 123L386 98M236 135L344 146', 'cloud', 2)
  bird(p, 276, 175, 1.2, -13)
  bird(p, 237, 159, 0.62, -5)
  shape('M-5 256L42 221 61 205 154 234 200 287 205 319 184 339 163 365H-5Z', 'pine', 'ink', 2.4)
  for (let i = 0; i < 6; i++) cypress(p, 12 + i * 11, 243, 52 + (i % 3) * 20, i % 2 ? 'leaf' : 'teal')
  group(119, 160, 0.92, () => lighthouse(p))
  // Whitewashed keeper's cottage and the narrow path down to the jetty.
  group(28, 261, 1, () => {
    shape('M0 7L29-21 52 6H84V45H0Z', 'paper', 'ink', 2.2)
    box(50, 6, 34, 39, 'wheat', 'ink', 2)
    box(61, -36, 9, 23, 'pale', 'ink', 1.7)
    shape('M29-23L66-23 90 8H52Z', 'red', 'ink', 2.1)
    line('M-6 10L29-24 54 8H89', 'ink', 5)
    line('M-5 9L29-23 53 7M38-20H66', 'coral', 2)
    for (let i = 0; i < 5; i++) line('M' + (55 + i * 6) + ' 3l-17-21', 'rust')
    box(20, 17, 13, 28, 'red', 'ink', 2)
    dot(26, 4, 5, 'sky', 'ink', 1.7)
    for (const x of [54, 70]) {
      box(x, 17, 10, 15, 'teal', 'ink', 2)
      line('M' + (x + 5) + ' 18v13', 'cloud')
    }
  })
  shape('M0 301L42 298 112 305 155 302 171 312 202 328 228 350 222 368 247 400H0Z', 'wheat', 'ink', 2)
  shape('M0 341L84 313 129 324 149 337 171 336 184 362 218 377 225 400H0Z', 'rust', 'ink', 2)
  shape('M152 346L174 335 162 326 190 320 226 346 212 368 243 392H175Z', 'blue', 'ink', 2.4)
  line('M193 325L201 342 218 348M169 341L189 355 201 354M219 372H233M228 385H239', 'paper', 2)
  line('M182 310V303M199 319V311M181 304L206 316', 'ink', 2.6)
  // A red and blue airmail envelope, folded into the shape of a small boat.
  group(
    102,
    344,
    0.94,
    () => {
      box(-63, -42, 126, 84, 'paper', 'ink', 3, 4)
      for (const y of [-36, 32])
        for (let i = 0; i < 10; i++) line('M' + (i * 11.5 - 55) + ' ' + y + 'l4 0', i % 2 ? 'red' : 'teal', 4)
      line('M-60 34L0-9 60 34', 'ink', 1.7)
      shape('M-60-35L-8 8Q0 14 8 8L60-35Q14-30-60-35', 'pale')
      line('M-60-35L-6 10Q0 13 6 10L60-35', 'ink', 2.2)
      dot(0, 5, 11, 'red', 'rust', 2)
      starHeart(p)
    },
    -14,
  )
  group(
    297,
    353,
    0.88,
    () => {
      line('M-64 20H63M-39 26H28M21 32H43', 'mist', 3)
      shape('M-81-13L-24-4 6-47 26-8 81-18 41 14-42 14Z', 'cloud', 'ink', 2.4)
      shape('M-24-4L6-47 27-6 1 6Z', 'wheat', 'ink', 2)
      shape('M-81-13L0 1 81-18 41 14-42 14Z', 'paper', 'ink', 2.25)
      shape('M-77-12L-39 12 16 12 -1 2Z', 'sky')
      line('M5-44L8-2M-1 1L25 14M-1 1L-25 12', 'ink', 1.3)
    },
    2,
  )
  meadow(p, -9, 410, 0.74)
  branch(p, 117, 429, 0.6, 46)
  meadow(p, 409, 413, 0.7, true)
}
function starHeart({ shape }: Plate) {
  shape('M0 0C-5-7-13 1 0 10C13 1 5-7 0 0', 'paper')
}
