import { markFrame, type Clip, type Profile } from './clip.ts'

export type Size = { width: number; height: number }
export type Aspect = 'native' | 'wide' | 'square' | 'tall'
export type Framing = { aspect: Aspect; zoom: number; cx: number; cy: number }
export type Bounds = Size & { x: number; y: number }
export type Camera = Bounds & { to?: Pick<Bounds, 'x' | 'y'>; roundTrip?: boolean }
export type Framed = { aim: Framing; box: Camera; profile: Profile }

export const original: Framing = { aspect: 'native', zoom: 1, cx: 0.5, cy: 0.5 }
const ratios = { wide: 16 / 9, square: 1, tall: 9 / 16 }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// Coordinates always refer to the browser's displayed orientation, including
// the rotation in a phone movie. Output pixels never include the matte.
export function viewBox({ width: w, height: h }: Size, aim: Framing): Bounds {
  if (aim.aspect === 'native' && aim.zoom === 1) return { x: 0, y: 0, width: w, height: h }
  const ratio = aim.aspect === 'native' ? w / h : ratios[aim.aspect]
  const scale = clamp(aim.zoom, 1, 2.5)
  const even = (n: number, max: number) => clamp(Math.floor(n / (scale * 2) + 1e-7) * 2, 2, max)
  const width = even(Math.min(w, h * ratio), w)
  const height = even(Math.min(h, w / ratio), h)
  return {
    x: clamp(Math.round(w * aim.cx - width / 2), 0, w - width),
    y: clamp(Math.round(h * aim.cy - height / 2), 0, h - height),
    width,
    height,
  }
}

export function centerOn(sensor: Size, aim: Framing): Framing {
  const { x, y, width, height } = viewBox(sensor, aim)
  return { ...aim, cx: (x + width / 2) / sensor.width, cy: (y + height / 2) / sensor.height }
}

export function fits(sensor: Size, box: Bounds) {
  return (
    [box.x, box.y, box.width, box.height].every(Number.isInteger) &&
    box.width >= 2 &&
    box.height >= 2 &&
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= sensor.width &&
    box.y + box.height <= sensor.height
  )
}

export function turnTime(clip: Clip) {
  return (clip.start + markFrame(clip, 'end')) / 2
}

// Both stops share an aperture. A smoothstep on the clip's original
// timeline starts and ends at rest, even across a two-decoder overlap.
// Keep fractional pixels between integer stops to avoid judder on slow pans.
export function cameraAt(box: Camera, clip: Clip, seconds: number): Bounds {
  const { x, y, width, height, to } = box
  if (!to) return box
  const last = markFrame(clip, 'end')
  const phase = clamp((seconds - clip.start) / Math.max(0.001, last - clip.start), 0, 1)
  // Only the camera returns. The film always advances.
  const t = box.roundTrip ? 1 - Math.abs(2 * phase - 1) : phase
  const u = t * t * (3 - 2 * t)
  return { x: x + (to.x - x) * u, y: y + (to.y - y) * u, width, height }
}

// Some decoders apply the nine-argument drawImage source rect before the
// phone's rotation. Position the displayed frame behind the output bounds
// instead. Both monitors and both ends of a crossfade use this same crop.
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  crop?: Camera,
  clip?: Clip | null,
  seconds = video.currentTime,
) {
  const sensor = { width: video.videoWidth, height: video.videoHeight }
  ctx.drawImage(video, ...placement(ctx.canvas, sensor, crop, clip, seconds))
}

export function placement(
  { width, height }: Size,
  sensor: Size,
  crop: Camera | undefined,
  clip: Clip | null | undefined,
  seconds: number,
): [number, number, number, number] {
  if (!crop) return [0, 0, width, height]
  if (!fits(sensor, crop) || (crop.to && !fits(sensor, { ...crop, ...crop.to })))
    throw Error('原片的画面尺寸有变化，请重新取景。')
  const frame = clip && crop.to ? cameraAt(crop, clip, seconds) : crop
  const sx = width / crop.width,
    sy = height / crop.height
  return [-frame.x * sx, -frame.y * sy, sensor.width * sx, sensor.height * sy]
}
