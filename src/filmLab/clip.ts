import { abortable, deadline } from '../network.ts'

export const maxBytes = 15 * 1024 * 1024
export type Source = { file: Blob; url: string; duration: number; width: number; height: number }
export type Clip = { start: number; end: number }
export type Profile = { format: 'MP4' | 'WebM'; config: VideoEncoderConfig }

// Some phone pickers and drag sources provide no MIME type. Preserve the
// original bytes and let the browser decode the file before offering it.
export function videoFile(file: File) {
  if (!file.size) return null
  if (['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) return file
  if (file.type && file.type !== 'application/octet-stream') return null
  const extension = /\.(mp4|webm|mov)$/i.exec(file.name)?.[1].toLowerCase()
  if (!extension) return null
  const type = extension === 'mov' ? 'video/quicktime' : 'video/' + extension
  return new File([file], file.name, { type, lastModified: file.lastModified })
}

// Overlap the two moving ends for exactly 12 frames at 24 fps.
// Keep at least two full seconds of untouched motion between them.
export const overlap = 500
// The right handle is exclusive. One sample inside the edit is still
// within half a decisecond, so setting it again leaves the mark in place.
export const finalFrameMs = Math.floor(1000 / 24)
export function markFrame(clip: Clip, side: keyof Clip) {
  return side === 'start' ? clip.start : (Math.round(clip.end * 1000) - finalFrameMs) / 1000
}
export function canBlend(clip: Clip) {
  return Math.round((clip.end - clip.start) * 1000) >= 3000
}
export function blendSteps({ start, end }: Clip) {
  const count = (24 * overlap) / 1000
  const first = Math.round(start * 1000)
  const last = Math.round(end * 1000) - overlap
  return Array.from({ length: count }, (_, i) => {
    const t = i / count
    const offset = Math.round(t * overlap)
    return { head: first + offset, tail: last + offset, offset, alpha: t * t * (3 - 2 * t) }
  })
}

// Decisecond controls. Clamp *inwards* at the end so short movies are
// never padded and the sample timeline stays inside the upload limit.
export function initialClip(duration: number, position = 0): Clip {
  const last = Math.floor(duration * 10)
  if (duration <= 30) return { start: 0, end: last / 10 }
  const start = Math.max(0, Math.min(Math.floor(position * 10), last - 80))
  return { start: start / 10, end: (start + 80) / 10 }
}

export function moveMark(clip: Clip, mark: keyof Clip, seconds: number, duration: number): Clip {
  if (!Number.isFinite(seconds)) return clip
  const limit = Math.floor(duration * 10)
  const time = Math.round(seconds * 10)
  if (mark === 'start') {
    const start = Math.max(0, Math.min(time, limit - 1))
    const oldEnd = Math.round(clip.end * 10)
    const span = Math.round((clip.end - clip.start) * 10)
    const end = start < oldEnd ? Math.min(oldEnd, start + 300) : Math.min(start + span, limit)
    return { start: start / 10, end: end / 10 }
  }
  const start = Math.round(clip.start * 10)
  const end = Math.max(start + 1, Math.min(time, start + 300, limit))
  return { start: start / 10, end: end / 10 }
}

export function clock(seconds: number) {
  const ticks = Math.round(seconds * 10)
  const minutes = Math.floor(ticks / 600)
  return String(minutes).padStart(2, '0') + ':' + ((ticks % 600) / 10).toFixed(1).padStart(4, '0')
}

type Frame = { width: number; height: number }
function framing({ width, height }: Frame, short: number) {
  // Keep the whole frame, including portrait footage. Never upscale a small original.
  const scale = Math.min(1, (short * 16) / 9 / Math.max(width, height), short / Math.min(width, height))
  const even = (n: number) => Math.floor((n * scale) / 2) * 2
  return { width: even(width), height: even(height) }
}
const targetRate = (width: number, height: number) => Math.max(240000, Math.round(width * height * 1.8))

export function lengthOfClip({ start, end }: Clip, smooth: boolean) {
  return (Math.round((end - start) * 1000) - (smooth ? overlap : 0)) / 1000
}

// Aim below two decimal MB, with headroom for the MP4/WebM container.
// The estimate uses the requested rate. Hardware encoders can vary it.
export function lighterProfile(profile: Profile, seconds: number): Profile | null {
  const { width, height } = framing(profile.config, seconds <= 15 ? 540 : seconds <= 24 ? 432 : 360)
  const bitrate = targetRate(width, height)
  if (Math.min(width, height) < 2 || bitrate >= (profile.config.bitrate ?? 0)) return null
  return { format: profile.format, config: { ...profile.config, width, height, bitrate } }
}
export function videoSize(size: number) {
  return size < 102400 ? Math.ceil(size / 1024) + ' KB' : (size / 1048576).toFixed(1) + ' MB'
}
export function expectedSize(profile: Profile, seconds: number) {
  return videoSize(((profile.config.bitrate ?? 0) * seconds) / 8)
}
export async function findProfile(source: Frame, signal?: AbortSignal): Promise<Profile | null> {
  const { width, height } = framing(source, 720)
  return filmProfile(width, height, deadline(12000, signal))
}
export async function filmProfile(
  width: number,
  height: number,
  signal: AbortSignal,
): Promise<Profile | null> {
  const video = document.createElement('video')
  if (
    typeof VideoEncoder !== 'function' ||
    typeof VideoFrame !== 'function' ||
    typeof video.requestVideoFrameCallback !== 'function'
  )
    return null
  const size = { width, height }
  if (Math.min(size.width, size.height) < 2) return null
  const bitrate = targetRate(size.width, size.height)
  for (const format of ['MP4', 'WebM'] as const) {
    signal.throwIfAborted()
    const codec = format === 'MP4' ? (width * height > 1280 * 720 ? 'avc1.42E028' : 'avc1.42E01F') : 'vp8'
    if (!video.canPlayType(`video/${format.toLowerCase()}; codecs="${codec}"`)) continue
    const config: VideoEncoderConfig = {
      codec,
      ...size,
      framerate: 24,
      bitrate,
      latencyMode: 'quality',
      ...(format === 'MP4' && { avc: { format: 'avc' } }),
    }
    try {
      if ((await abortable(VideoEncoder.isConfigSupported(config), signal)).supported)
        return { format, config }
    } catch {
      signal.throwIfAborted()
      // A browser may throw on codecs it doesn't implement.
    }
  }
  return null
}
