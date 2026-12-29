// Pure, bounded container inspection shared with the local video editor.
export class Failure extends Error {
  readonly status: number
  constructor(status: number) {
    super('背景视频操作失败')
    this.status = status
  }
}

// Inspect box boundaries and video track metadata, not filenames or byte
// substrings inside the payload. Bound the amount of metadata we will scan.
type Span = { start: number; end: number }
function valid(value: unknown): asserts value {
  if (!value) throw new Failure(415)
}
export function inspectVideo(data: Uint8Array, type: string) {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  const file = { start: 0, end: data.length }
  const ascii = (start: number, size: number) => String.fromCharCode(...data.subarray(start, start + size))
  const duration = (seconds: number) => valid(seconds > 0 && seconds <= 30)
  let budget = 8192

  if (type === 'video/mp4') {
    function* boxes(parent: Span, skip = 0) {
      let pos = parent.start + skip
      while (pos < parent.end) {
        valid(--budget > 0 && pos + 8 <= parent.end)
        const size = view.getUint32(pos)
        const tag = ascii(pos + 4, 4)
        const start = pos + (size === 1 ? 16 : 8)
        valid(start <= parent.end)
        const end = size === 0 ? parent.end : pos + (size === 1 ? Number(view.getBigUint64(pos + 8)) : size)
        valid(start <= end && end <= parent.end)
        yield { tag, start, end }
        pos = end
      }
    }
    function box(parent: Span, tag: string, skip = 0) {
      for (const entry of boxes(parent, skip)) if (entry.tag === tag) return entry
      throw new Failure(415)
    }
    function clock({ start, end }: Span) {
      const version = data[start]
      valid(version === 0 || version === 1)
      const at = start + (version === 0 ? 12 : 20)
      valid(at + (version === 0 ? 8 : 12) <= end)
      const ticks = version === 0 ? view.getUint32(at + 4) : Number(view.getBigUint64(at + 4))
      const scale = view.getUint32(at)
      duration(ticks / scale)
      return scale
    }
    const top = [...boxes(file)]
    valid(top[0]?.tag === 'ftyp' && top[0].end - top[0].start >= 8)
    valid(/^(?:isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV)$/.test(ascii(top[0].start, 4)))
    valid(top.filter((b) => b.tag === 'moov').length === 1)
    valid(top.some((b) => b.tag === 'mdat' && b.end > b.start) && !top.some((b) => b.tag === 'moof'))
    const movie = box(file, 'moov')
    clock(box(movie, 'mvhd'))
    let video = false
    for (const track of boxes(movie)) {
      if (track.tag !== 'trak') continue
      const media = box(track, 'mdia')
      const handler = box(media, 'hdlr')
      valid(handler.start + 12 <= handler.end)
      if (ascii(handler.start + 8, 4) !== 'vide') continue
      const scale = clock(box(media, 'mdhd'))
      const table = box(box(media, 'minf'), 'stbl')
      // Check the sample timeline as well as the declared movie duration.
      const timing = box(table, 'stts')
      valid(timing.start + 8 <= timing.end)
      const count = view.getUint32(timing.start + 4)
      valid(count <= budget && timing.start + 8 + count * 8 === timing.end)
      budget -= count
      let ticks = 0
      for (let at = timing.start + 8; at < timing.end; at += 8)
        ticks += view.getUint32(at) * view.getUint32(at + 4)
      duration(ticks / scale)
      const desc = box(table, 'stsd')
      valid(desc.start + 8 <= desc.end && view.getUint32(desc.start + 4) === 1)
      const samples = [...boxes(desc, 8)]
      const sample = samples[0]
      valid(
        samples.length === 1 &&
          (sample.tag === 'avc1' || sample.tag === 'avc3') &&
          sample.start + 78 <= sample.end,
      )
      valid(view.getUint16(sample.start + 24) && view.getUint16(sample.start + 26))
      const config = box(sample, 'avcC', 78)
      valid(config.end - config.start >= 7 && data[config.start] === 1)
      video = true
    }
    valid(video)
    return
  }

  // WebM uses variable-length EBML identifiers and sizes. Unknown length is
  // allowed for the top-level segment only. Live streams have no finite duration.
  function* elements(parent: Span) {
    let pos = parent.start
    function vint(id: boolean) {
      const first = data[pos]
      valid(first && pos < parent.end)
      const size = Math.clz32(first) - 23
      valid(size <= (id ? 4 : 8) && pos + size <= parent.end)
      const mask = 255 >> size
      let value = id ? first : first & mask
      let unknown = value === mask
      pos++
      for (let n = 1; n < size; n++) {
        unknown = unknown && data[pos] === 255
        value = value * 256 + data[pos++]
      }
      return !id && unknown ? -1 : value
    }
    while (pos < parent.end) {
      valid(--budget > 0)
      const tag = vint(true),
        size = vint(false)
      valid(size >= 0 || tag === 0x18538067)
      const end = size < 0 ? parent.end : pos + size
      valid(end <= parent.end)
      yield { tag, start: pos, end }
      pos = end
    }
  }
  const literal = (s: Span) => {
    valid(s.end - s.start <= 16)
    return ascii(s.start, s.end - s.start)
  }
  const uint = (s: Span) => {
    valid(s.end > s.start && s.end - s.start <= 8)
    let value = 0
    for (let p = s.start; p < s.end; p++) value = value * 256 + data[p]
    return value
  }
  const top = [...elements(file)]
  const segment = top.find((e) => e.tag === 0x18538067)
  valid(top[0]?.tag === 0x1a45dfa3 && segment && top.filter((e) => e.tag === 0x18538067).length === 1)
  valid([...elements(top[0])].some((e) => e.tag === 0x4282 && literal(e) === 'webm'))
  const sections = [...elements(segment)]
  const info = sections.find((e) => e.tag === 0x1549a966)
  const tracks = sections.find((e) => e.tag === 0x1654ae6b)
  valid(info && tracks)
  const fields = [...elements(info)]
  const scale = fields.find((e) => e.tag === 0x2ad7b1)
  const time = fields.find((e) => e.tag === 0x4489)
  valid(time)
  const n = time.end - time.start
  valid(n === 4 || n === 8)
  const ticks = n === 4 ? view.getFloat32(time.start) : view.getFloat64(time.start)
  const nanos = scale ? uint(scale) : 1e6
  duration((ticks * nanos) / 1e9)
  let video = false
  for (const entry of elements(tracks)) {
    if (entry.tag !== 0xae) continue
    const props = [...elements(entry)]
    if (!props.some((e) => e.tag === 0x83 && uint(e) === 1)) continue
    valid(props.some((e) => e.tag === 0x86 && ['V_VP8', 'V_VP9', 'V_AV1'].includes(literal(e))))
    const size = props.find((e) => e.tag === 0xe0)
    valid(size)
    const frame = [...elements(size)]
    valid(
      frame.some((e) => e.tag === 0xb0 && uint(e) > 0) && frame.some((e) => e.tag === 0xba && uint(e) > 0),
    )
    video = true
  }
  valid(video)
  let hasFrame = false
  for (const cluster of sections) {
    if (cluster.tag !== 0x1f43b675) continue
    for (const block of elements(cluster)) {
      if (block.tag === 0xe7) valid(uint(block) * nanos <= 30e9)
      if (block.tag === 0xa3 && block.end - block.start > 4) hasFrame = true
      if (block.tag === 0xa0 && [...elements(block)].some((e) => e.tag === 0xa1 && e.end - e.start > 4))
        hasFrame = true
    }
  }
  valid(hasFrame)
}
