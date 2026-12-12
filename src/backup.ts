import type { Settings, Upload } from './types'

type Stored = Upload & { added?: number }
type Fields = Pick<
  Stored,
  'id' | 'added' | 'category' | 'title' | 'caption' | 'date' | 'child' | 'width' | 'height' | 'deleted'
>
export type LocalArchive = {
  records: Stored[]
  settings: Settings
  custom: boolean
  sampleEdits?: Fields[]
}
type Progress = (done: number, total: number) => void

// Version 1: fixed header (magic, 8 hex byte count, manifest SHA-256), UTF-8 JSON,
// then original and thumbnail bytes in record order. Blob slices avoid buffering the library.
const magic = 'CIL1\n'
const headerSize = magic.length + 8 + 64
const maxManifest = 32 * 1024 * 1024
const chunk = 8 * 1024 * 1024
const localId = /^local-[a-zA-Z0-9_-]{1,94}$/

function ensure(
  valid: unknown,
  message = '备份格式不正确，请选择本网站导出的完整 .cil 文件。',
): asserts valid {
  if (!valid) throw new Error(message)
}

async function sha256(blob: Blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
}

// Large files use SHA-256 of the concatenated lower-case hex block digests.
async function checksum(blob: Blob) {
  if (blob.size <= chunk) return sha256(blob)
  const hashes = []
  for (let i = 0; i < blob.size; i += chunk) hashes.push(await sha256(blob.slice(i, i + chunk)))
  return sha256(new Blob(hashes))
}

function object(value: unknown): asserts value is Record<string, unknown> {
  ensure(value && typeof value === 'object' && !Array.isArray(value))
}
function string(value: unknown) {
  ensure(typeof value === 'string' && !value.includes('\0'))
  return value
}
function positive(value: unknown) {
  ensure(typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
  return value
}
function readSettings(value: unknown): Settings {
  object(value)
  ensure(Array.isArray(value.covers))
  const covers = value.covers.map(string)
  ensure(covers.every((id) => localId.test(id) || /^[hkp]\d+$/.test(id)))
  return { covers, intro: string(value.intro), letter: string(value.letter) }
}

// Deliberately keep only the old editor fields. Never serialize URLs or copy
// arbitrary properties (cloud flags, relationship IDs, etc.) from an input file.
function fields(row: unknown): Fields {
  object(row)
  const id = string(row.id)
  ensure(localId.test(id) || /^[hkp]\d+$/.test(id))
  const date = string(row.date)
  ensure(
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      !date.startsWith('0000') &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date,
  )
  ensure(row.category === 'teacher' || row.category === 'kids')
  ensure(row.deleted === undefined || typeof row.deleted === 'boolean')
  ensure(row.added === undefined || (typeof row.added === 'number' && Number.isFinite(row.added)))
  return {
    id,
    added: row.added,
    category: row.category,
    date,
    title: string(row.title),
    caption: string(row.caption),
    child: string(row.child),
    width: positive(row.width),
    height: positive(row.height),
    deleted: row.deleted,
  }
}

export async function makeBackup(source: LocalArchive, progress?: Progress) {
  const parts: Blob[] = []
  const records = []
  for (const row of source.records) {
    const describe = async (blob: Blob) => ({
      type: blob.type,
      size: blob.size,
      checksum: await checksum(blob),
    })
    records.push({
      ...fields(row),
      src: { ...(await describe(row.src)), name: row.src.name, lastModified: row.src.lastModified },
      thumb: await describe(row.thumb),
    })
    parts.push(row.src, row.thumb)
    progress?.(records.length, source.records.length)
  }
  const manifest = new Blob([
    JSON.stringify({
      records,
      settings: readSettings(source.settings),
      custom: source.custom,
      sampleEdits: (source.sampleEdits ?? []).map(fields),
    }),
  ])
  ensure(manifest.size <= maxManifest, '备份目录超过 32 MB，请联系维护人员。原照片仍保存在本机。')
  const header = magic + manifest.size.toString(16).padStart(8, '0') + (await sha256(manifest))
  return new Blob([header, manifest, ...parts], { type: 'application/octet-stream' })
}

async function validateImage(blob: Blob) {
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
  const prefix = String.fromCharCode(...bytes)
  ensure(
    (blob.type === 'image/jpeg' && prefix.startsWith('\xff\xd8\xff')) ||
      (blob.type === 'image/png' && prefix.startsWith('\x89PNG\r\n\x1a\n')) ||
      (blob.type === 'image/webp' && prefix.startsWith('RIFF') && prefix.slice(8) === 'WEBP'),
    '照片内容与格式不符，请检查备份文件。',
  )
}

export async function readBackup(file: Blob, progress?: Progress): Promise<LocalArchive> {
  const header = await file.slice(0, headerSize).text()
  ensure(header.startsWith(magic) && /^[a-f0-9]{72}$/.test(header.slice(magic.length)))
  const size = Number.parseInt(header.slice(magic.length, magic.length + 8), 16)
  let offset = headerSize + size
  ensure(size <= maxManifest && offset <= file.size)
  const manifest = file.slice(headerSize, offset)
  ensure((await sha256(manifest)) === header.slice(-64), '备份目录校验失败，请重新导出。')
  const data: unknown = JSON.parse(await manifest.text())
  object(data)
  ensure(typeof data.custom === 'boolean' && Array.isArray(data.records) && Array.isArray(data.sampleEdits))
  async function extract(info: unknown) {
    object(info)
    const end = offset + positive(info.size)
    ensure(end <= file.size, '备份文件不完整，请重新导出。')
    const blob = file.slice(offset, end, string(info.type))
    offset = end
    await validateImage(blob)
    ensure((await checksum(blob)) === info.checksum, '照片校验失败，请重新导出。')
    return blob
  }
  const records: Stored[] = []
  const ids = new Set<string>()
  for (const item of data.records) {
    const row = fields(item)
    ensure(localId.test(row.id) && !ids.has(row.id))
    ids.add(row.id)
    object(item.src)
    const name = string(item.src.name)
    ensure(name && name !== '.' && name !== '..' && !/[\/\\\r\n]/.test(name))
    const lastModified = item.src.lastModified
    ensure(typeof lastModified === 'number' && Number.isSafeInteger(lastModified))
    const original = await extract(item.src)
    const src = new File([original], name, { type: original.type, lastModified })
    records.push({ ...row, src, thumb: await extract(item.thumb) })
    progress?.(records.length, data.records.length)
  }
  ensure(offset === file.size)
  return {
    records,
    custom: data.custom,
    settings: readSettings(data.settings),
    sampleEdits: data.sampleEdits.map(fields),
  }
}

// SHA-256 fingerprints of every bundled image, including mobile and thumbnail variants.
// The migration also skips samples re-uploaded as local files under a different name.
const demoImages = new Set([
  'ae3e7d99f674b6d7c688251dec0ba541848bf9ab92c6e6a5bc52101b1871c1b2',
  '642e46ca68c1415ca928fb3d91175b035b39cf41f99cc7060b719f9294612548',
  '6b0004331e32a20254823aeeee8e8b4d9e7a11b26e16ca7ef3194ef17349c37c',
  '52846985eecf693279a5b7ab7d7bba6e1026bd98d9f1b67611dba5933707e18e',
  '2ee0509bd8603cee71b59597ef4fd7f26cdbdbf6e71e36a2143b7f26808d652a',
  'd19411abf9e29f88253e0f33f8d77c99f1c36ef0cab9a17db38080ea7aee5ef8',
  '0853af6171dfd9914e369c68a2e632daa5e67cb9b047371e8e4bd0204cc20af1',
  '434994b33c74dd492c3140feb26248a114692aa4d57fd229fe04898c9fbf7097',
  '8357b50dfa778bed8c6de855ecbb9014a3304dea518f83f0cc5203767c3e4420',
  '7eaec0d40909c6fec6d8d1af218dfee623aaec905b582329a3455bc44305a959',
  'b448679a0980258b8cc95ada481b3d7abe907274a97882446595e7534443791e',
  '11399249d52fd8d271b0e9065cbaa7167ee588b34aad1b587be395719cf57da6',
  'a75bd47fe44d20bd536d70907fd4eff616bfd690a151247fd04798e52004940f',
  '75c5894da71b56f45a9e5e2db2fb5a9ac2f43ab37add10d793cd0e079d1b151a',
  'dd8be35a8f67bb0bb1fcc39bd7ac67825d309f5e5f98bab90b43e80b9978ce7e',
  'b90624f2d635d6874c5f67cd9e40e98b8b51ceff234a281e968ea201c1f5f73c',
  'ce3144d902aa9278ee83b4f3479b62dd35ff99dfb229f0745c7bc29cbf654f99',
  'f8b5d2d5fb23669ae4fd6815dbba94568fad7ba29e378fdcb7abce86a2bb2766',
  '039bd0a698a67b8838a47766d108be70f6f59ff45faa618bcb41dc830cb58f57',
  '64d9ccd57db3be980b762f088016baf50d7cd7b3090ffd13e675c8776bee2d92',
  '29f062a24bc528d2dbcd9fed75428544bd9ad5caad9849809928e54d6d82bab7',
  '8d271c46fa28c51d604d2519ad134fa4efa4f37b9fcbc2515b7852040d7a15fc',
  '509536ba125d39578808e4fc128563d546f56ffc8cc0212fca7aeaef5d63007c',
  '48001527a3f47febc1896ce3d61c630cf65c3b07bec55ddc2fc4abb457702f4a',
  'f60ae7d1b2907b6d7e7ab9c85b7e3a044bb9bf2cab5904bbfcb67145248bd9b4',
  '6c76605252ac0bc139cf41f9a6384cde6bb1082b858e3b37b8c32086d52b5742',
  '5b030d4c0c3ab4ddee631edd926b090fb5cdfa38e67d00441abeabb69bc53734',
  'c607d93e1bf4ea43b7cae541bedd51cd96b901540ae1444f27f237658f63b047',
  'f5a24d9e3d287c1fbbbe3238cd87138386705a3c8e3a33bc62721fa697a0c604',
  'a9b08e4ab4e866b9b9d24637ac279d481a780ae0dfdb049cf1a348971153b260',
  '4393ededd701dce3d30890dda44be3e357202603fbaf333966898a1954de7a4f',
  '817653d93b18824fa54ca215fe244d44b5e6ea8be27efe9d9252410905a824b7',
  'a48e1a7a1a30e4176ea329c725d1e360ff27393108c54a3563ee2ba9c1142e83',
  '753f0d2b5426064a96c7b62c34f46126293763524f54dead9f059df45d934c82',
  '9f22596c05e18e620e04bda326b3eb607a3b44f669e7475095096658cacde4c0',
  'ffa66355e50e8b0d211bec94399e048a7d252bac064bb27e43cfffdf386304a7',
  '208643da464cc69c2f8eaab83641673c81e4137a77786fb1218681d2bacb6606',
  '16a075d242e5a372783165784a7c575f699cfe7e85a39451d4c9043aa5b33624',
  'e2a172b129afde188262257149fd39ea8818a9b8866e4ff66774c27e3cb1e040',
  '8b2ee016142b2db5cddbb0307ddc217c9c10b581f9e89dcab53767f15e973395',
  '33580bfc53ff7326356a8552d3596761b10919d4a664ca4e14b265ad0d915351',
  '06afb1a5bc2dd5cefaefa3902a32ab6963ca77f392e4b3de9d6b1281f807fd06',
  '75612eba862453db820d1adec74556b81abed88a5f84371074a393b528e7e901',
  'd935b909cd21fd240ef49a51b5556955af8c67e7f483583671ea91c2577efc8d',
  'de9d3d3fad3250d23976cc8445ed8b7e8af113a6d7972174f61b81213a84daa3',
  '210fcd2ca92fa885507b5a091dea280bfd7f475f83327e32a3c7438210db24c7',
  '70eead1c7186d2427b6bfac6bd2055762598a704866fbc4ae773743106fa4158',
  'ff7647c73e8789058c0e7d585d941716a5510dc2223af6506e746c5570b6ceee',
  '9dfcf903f3cf0f1988ebf12a5f3b50bf59bfd03ba4b44945a88560e2cb2e25de',
  'b95177db02f81fee85782c918dea14f4eb4212b379a72d39f8d153c867cff9cc',
  '7fd8da9ba52d8978b488f046cc5d16adcfd271e71a3d51416f4d274672618370',
  '2f769cec5ed913c58735d3d72fdffbad5546fa03b145e067c62be4044a78c582',
])

export async function planImport(source: LocalArchive, demoNames: ReadonlySet<string>) {
  const uploads: Upload[] = []
  const available = new Set<string>()
  let skippedNames = 0
  for (const row of source.records) {
    if (!localId.test(row.id) || !(row.src instanceof File)) continue
    // A unit test covers every asset. Skip reading larger originals on dialog open.
    if (row.src.size <= 323182 && demoImages.has(await sha256(row.src))) continue
    const child = demoNames.has(row.child.trim()) ? '' : row.child
    if (child !== row.child) skippedNames++
    uploads.push({ ...fields(row), child, src: row.src, thumb: row.thumb })
    if (!row.deleted) available.add(row.id)
  }
  const config = readSettings(source.settings)
  const settings = source.custom
    ? { ...config, covers: config.covers.filter((id) => available.has(id)) }
    : undefined
  return { uploads, settings, skippedNames, skippedPhotos: source.records.length - uploads.length }
}
