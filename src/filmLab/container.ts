// One muted video track, in presentation order. Build both the timing table
// and the seek index from actual encoded frames, never source file metadata.
// Times are integer milliseconds, matching the WebM and MP4 clocks.
type Bytes = Uint8Array<ArrayBuffer>
export type Sample = { time: number; key: boolean; data: Bytes }

const text = (value: string) => new TextEncoder().encode(value)
const word = (value: number) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value)
const short = (value: number) => Uint8Array.of(value >>> 8, value)
const length = (parts: Bytes[]) => parts.reduce((n, part) => n + part.length, 0)

function join(...parts: Bytes[]) {
  const bytes = new Uint8Array(length(parts))
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

function box(name: string, ...parts: Bytes[]) {
  return join(word(8 + length(parts)), text(name), ...parts)
}

// Baseline AVC has no reordered pictures. One chunk suffices for at most
// 30 seconds. Keep moov ahead of mdat for range readers and native playback.
function mp4(width: number, height: number, duration: number, samples: Sample[], avcC: Bytes) {
  const ftyp = box('ftyp', text('isom'), word(512), text('isomiso2avc1mp41'))
  const zero = word(0)
  const unit = word(0x10000)
  const matrix = join(unit, zero, zero, zero, unit, zero, zero, zero, word(0x40000000))
  const clock = join(zero, zero, zero, word(1000), word(duration))
  const mvhd = box('mvhd', clock, unit, short(256), new Uint8Array(10), matrix, new Uint8Array(24), word(2))
  const tkhd = box(
    'tkhd',
    word(7),
    zero,
    zero,
    word(1),
    zero,
    word(duration),
    new Uint8Array(16),
    matrix,
    word(width << 16),
    word(height << 16),
  )
  const mdhd = box('mdhd', clock, short(0x55c4), short(0)) // und
  const hdlr = box('hdlr', zero, zero, text('vide'), new Uint8Array(13))
  const vmhd = box('vmhd', word(1), zero, zero)
  const dinf = box('dinf', box('dref', zero, word(1), box('url ', word(1))))
  const avc1 = box(
    'avc1',
    new Uint8Array(6),
    short(1),
    new Uint8Array(16),
    short(width),
    short(height),
    word(72 << 16),
    word(72 << 16),
    zero,
    short(1),
    new Uint8Array(32),
    short(24),
    short(0xffff),
    box('avcC', avcC),
  )
  const stsd = box('stsd', zero, word(1), avc1)
  const count = word(samples.length)
  const durations = samples.map(({ time }, i) => word((samples[i + 1]?.time ?? duration) - time))
  const stts = box('stts', zero, count, ...durations.flatMap((delta) => [word(1), delta]))
  const stsc = box('stsc', zero, word(1), word(1), count, word(1))
  const stsz = box('stsz', zero, zero, count, ...samples.map((s) => word(s.data.length)))
  const keys = samples.flatMap((s, i) => (s.key ? [word(i + 1)] : []))
  const stss = box('stss', zero, word(keys.length), ...keys)
  function movie(offset: number) {
    const stco = box('stco', zero, word(1), word(offset))
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco, stss)
    const mdia = box('mdia', mdhd, hdlr, box('minf', vmhd, dinf, stbl))
    return box('moov', mvhd, box('trak', tkhd, mdia))
  }
  const frames = samples.map((sample) => sample.data)
  const header = movie(ftyp.length + movie(0).length + 8)
  return [ftyp, header, word(8 + length(frames)), text('mdat'), ...frames]
}

function id(tag: number) {
  return word(tag).subarray(Math.clz32(tag) >> 3)
}

// EBML sizes use a leading length bit. The all-ones payload is reserved.
// Files are bounded at 15 MiB, so four bytes cover even the outer segment.
function header(tag: number, size: number) {
  const sizeBytes =
    size < 127 ? Uint8Array.of(128 + size) : size < 16383 ? short(16384 + size) : word(0x10000000 + size)
  return join(id(tag), sizeBytes)
}

function element(tag: number, ...parts: Bytes[]) {
  return join(header(tag, length(parts)), ...parts)
}

function webm(width: number, height: number, duration: number, samples: Sample[]) {
  const one = Uint8Array.of(1)
  const ebml = element(
    0x1a45dfa3,
    element(0x4286, one),
    element(0x42f7, one),
    element(0x42f2, Uint8Array.of(4)),
    element(0x42f3, Uint8Array.of(8)),
    element(0x4282, text('webm')),
    element(0x4287, Uint8Array.of(2)),
    element(0x4285, Uint8Array.of(2)),
  )
  const ticks = new Uint8Array(8)
  new DataView(ticks.buffer).setFloat64(0, duration)
  const label = text('Childhood')
  const info = element(
    0x1549a966,
    element(0x2ad7b1, word(1000000)),
    element(0x4489, ticks),
    element(0x4d80, label),
    element(0x5741, label),
  )
  const video = element(0xe0, element(0xb0, short(width)), element(0xba, short(height)))
  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      element(0xd7, one),
      element(0x73c5, one),
      element(0x83, one),
      element(0x86, text('V_VP8')),
      video,
    ),
  )

  // Each cluster starts with a keyframe. Cue offsets are relative to the
  // segment payload, and are fixed-width so Cues can precede all clusters.
  const clusters: Bytes[] = []
  const seek: { time: number; offset: number }[] = []
  for (let i = 0; i < samples.length;) {
    const time = samples[i].time
    seek.push({ time, offset: length(clusters) })
    const parts = [element(0xe7, short(time))]
    do {
      const sample = samples[i++]
      const prefix = join(
        header(0xa3, sample.data.length + 4),
        Uint8Array.of(0x81),
        short(sample.time - time),
        Uint8Array.of(sample.key ? 0x80 : 0),
      )
      parts.push(prefix, sample.data)
    } while (i < samples.length && !samples[i].key)
    clusters.push(header(0x1f43b675, length(parts)), ...parts)
  }
  const cues = (start: number) =>
    element(
      0x1c53bb6b,
      ...seek.map(({ time, offset }) =>
        element(
          0xbb,
          element(0xb3, short(time)),
          element(0xb7, element(0xf7, one), element(0xf1, word(start + offset))),
        ),
      ),
    )
  const index = cues(info.length + tracks.length + cues(0).length)
  const parts = [info, tracks, index, ...clusters]
  return [ebml, header(0x18538067, length(parts)), ...parts]
}

export function packClip(width: number, height: number, duration: number, samples: Sample[], avcC?: Bytes) {
  if (
    !samples[0]?.key ||
    samples[0].time !== 0 ||
    !Number.isInteger(duration) ||
    !(duration > 0 && duration <= 30000) ||
    samples.some(
      (s, i) =>
        !s.data.length ||
        !Number.isInteger(s.time) ||
        s.time >= duration ||
        s.time <= (samples[i - 1]?.time ?? -1),
    )
  )
    throw Error('视频帧不完整，请重新生成。')
  const parts = avcC ? mp4(width, height, duration, samples, avcC) : webm(width, height, duration, samples)
  const type = avcC ? 'mp4' : 'webm'
  return new File(parts, 'background.' + type, { type: 'video/' + type, lastModified: 0 })
}
