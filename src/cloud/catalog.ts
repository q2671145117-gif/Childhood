import type { Person, Photo } from '../types'
import { archiveRequest, serviceHint, read, type ReadingRegion } from './requests.ts'

type PublicArchive = { photos: Photo[]; people: Person[] }
type Fields = Record<string, unknown>
type RecordWithId = Fields & { id: string }
const fields = (value: unknown): value is Fields =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

// Keep the camera's calendar day as a string, independent of the viewer's time zone.
function day(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function instant(value: unknown) {
  const stamp = text(value)
  return day(stamp.slice(0, 10)) && /T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(stamp)
    ? Date.parse(stamp)
    : NaN
}

function visible(row: Fields, now: number) {
  const expiry = row.expiresAt ?? row.expires_at
  return (
    row.visibility === 'public' &&
    (row.status === undefined || row.status === 'published') &&
    (row.consented === undefined || row.consented === true) &&
    !row.deleted &&
    !row.deletedAt &&
    !row.deleted_at &&
    !row.revokedAt &&
    !row.revoked_at &&
    (expiry == null || instant(expiry) > now)
  )
}

function published(row: unknown, now: number): row is RecordWithId {
  return (
    fields(row) &&
    typeof row.id === 'string' &&
    /^[A-Za-z0-9_-]{1,100}$/.test(row.id) &&
    visible(row, now) &&
    instant(row.publishedAt) <= now
  )
}

const loopback = (url: URL) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

function publicUrl(value: unknown, base?: URL, download = false) {
  if (typeof value !== 'string' || !/^(https?:\/\/|\/(?!\/))/.test(value) || /[\s\\]/.test(value)) return
  try {
    const url = new URL(value, base)
    if (url.username || url.password || url.hash) return
    if (url.protocol !== 'https:' && !(loopback(url) && (!base || loopback(base)))) return
    if (url.search && !(download && url.search === '?download=1')) return
    if (/\/storage\/v1\/object\/(sign|authenticated)\//i.test(url.pathname)) return
    return url
  } catch {
    return
  }
}

// A live catalogue contains several thousand repetitions of this exact
// path pattern. A literal, already validated origin plus two restricted path
// components cannot contain a query, fragment, credentials or a redirect.
// Other hosts and legacy formats still go through the general URL validator.
function mediaReader(base: URL, region?: ReadingRegion) {
  const root = base.origin + '/functions/v1/childhood-media/media/'
  const hint = serviceHint(region)
  const print = /^[A-Za-z0-9_-]{1,100}\/(display|medium|thumb|focus|ambient)\.webp$/
  return (value: unknown) => {
    if (typeof value !== 'string') return
    if (value.startsWith(root) && print.test(value.slice(root.length))) return value + hint
    const href = publicUrl(value, base)?.href
    if (hint && href?.startsWith(root) && print.test(href.slice(root.length))) return href + hint
    return href
  }
}

function srcSet(value: unknown, image: ReturnType<typeof mediaReader>) {
  const sources: string[] = []
  for (const part of text(value).split(',')) {
    const [url, width, extra] = part.trim().split(/\s+/)
    if (extra || !/^[1-9]\d*w$/.test(width)) continue
    const src = image(url)
    if (src) sources.push(src + ' ' + width)
  }
  return sources.join(', ') || undefined
}

function publicPerson(row: RecordWithId, now: number): Person {
  const entries = Array.isArray(row.entries)
    ? row.entries.flatMap((entry) => {
        if (!fields(entry) || !visible(entry, now) || !day(entry.date) || !text(entry.text)) return []
        // The archive strips publishedAt from already approved entries.
        if (entry.publishedAt !== undefined && !(instant(entry.publishedAt) <= now)) return []
        return [{ date: entry.date, text: text(entry.text) }]
      })
    : []
  return {
    id: row.id,
    name: text(row.name).trim(),
    coverId: text(row.coverId),
    wish: text(row.wish),
    letter: text(row.letter),
    entries,
    published: true,
  }
}

// Consume only the server's public snapshot. No draft table, signed URL or admin
// session is used here, even when an administrator browses the exhibition.
export function projectPublicArchive(
  input: unknown,
  archiveUrl: string,
  region?: ReadingRegion,
): PublicArchive {
  const base = publicUrl(archiveUrl)
  if (
    !base ||
    !fields(input) ||
    !Array.isArray(input.photos) ||
    !Array.isArray(input.albums) ||
    !Array.isArray(input.children)
  )
    throw new Error('公开摄影档案格式不正确。')
  const now = Date.now()
  const albums = new Map<string, Fields>()
  const people = new Map<string, Person>()
  for (const album of input.albums) {
    if (published(album, now) && day(album.date) && album.id === album.date) albums.set(album.id, album)
  }
  for (const row of input.children) {
    if (published(row, now) && row.searchable === true && text(row.name).trim()) {
      people.set(row.id, publicPerson(row, now))
    }
  }

  const photos: Photo[] = []
  const image = mediaReader(base, region)
  const seen = new Set<string>()
  for (const row of input.photos) {
    if (
      !published(row, now) ||
      seen.has(row.id) ||
      row.homeOnly ||
      row.exhibitionAsset ||
      typeof row.takenAt !== 'string' ||
      !positive(row.width) ||
      !positive(row.height)
    )
      continue
    // Dates were validated once per album, including calendar validity.
    const album = albums.get(text(row.albumId))
    if (!album || album.date !== row.takenAt) continue
    const src = image(row.src)
    if (!src) continue
    const teacher = row.photographerType === 'teacher'
    if (!teacher && row.photographerType !== 'child') continue
    const photographer = teacher ? undefined : people.get(text(row.photographerId))
    const creator = people.get(text(row.creatorId))
    const subjectIds = Array.isArray(row.subjectIds) ? [...new Set(row.subjectIds)] : []
    const subjects = subjectIds.flatMap((id) => people.get(text(id)) ?? [])
    const photographerId = teacher ? 'teacher' : photographer?.id
    const photographerLabel = teacher ? text(row.photographerLabel) : photographer?.name
    const downloadSrc =
      row.downloadAllowed === true ? publicUrl(row.downloadSrc, base, true)?.href : undefined
    const originalSrc = image(row.originalSrc)
    const thumb = image(row.thumbSrc) || src
    const visibleSubjects = subjects.map((p) => p.id)
    const title = text(row.title).trim() || text(row.activity).trim() || row.takenAt
    seen.add(row.id)
    photos.push({
      id: row.id,
      src,
      thumb,
      date: row.takenAt,
      title,
      caption: text(row.story),
      width: row.width,
      height: row.height,
      category: teacher ? 'teacher' : 'kids',
      child: (teacher ? subjects[0]?.name : photographer?.name) || '',
      cloud: true,
      published: true,
      photographerId,
      photographerLabel,
      photographer,
      subjects,
      creator,
      creatorId: creator?.id,
      subjectIds: visibleSubjects,
      album,
      originalSrc,
      downloadAllowed: row.downloadAllowed === true,
      downloadSrc,
      // Preserve the catalog's descriptive fields separately from the exhibition filter.
      metadata: {
        ...row,
        src,
        thumbSrc: thumb,
        originalSrc,
        downloadSrc,
        ambientSrc: image(row.ambientSrc),
        focusSrc: image(row.focusSrc),
        srcSet: srcSet(row.srcSet, image),
        photographerId,
        photographerLabel,
        creatorId: creator?.id,
        subjectIds: visibleSubjects,
      },
    })
  }
  return { photos, people: [...people.values()] }
}

export function projectCatalog(input: unknown, archiveUrl: string): Photo[] {
  return projectPublicArchive(input, archiveUrl).photos
}

export async function fetchPublicArchive(
  archiveUrl: string,
  region?: ReadingRegion,
  started?: Promise<Response>,
): Promise<PublicArchive> {
  const endpoint = publicUrl(archiveUrl)
  if (!endpoint) throw new Error('公开摄影档案地址不正确。')
  const response = await (started ?? read(archiveRequest(endpoint.href, region)))
  if (!response.ok) throw new Error('暂时无法读取公开摄影档案，请稍后重试。')
  return projectPublicArchive(await response.json(), endpoint.href, region)
}

export async function fetchCatalog(archiveUrl: string): Promise<Photo[]> {
  return (await fetchPublicArchive(archiveUrl)).photos
}

export type BookGroup = { person: Person; photos: Photo[] }

// A photograph can belong to many books, but never twice to the same book.
// Cloud identities do not derive from display names, which may collide or change.
export function growthBooks(photos: Photo[], people: Person[] = []) {
  const groups = new Map<string, BookGroup>()
  for (const photo of [...photos].sort((a, b) => a.date.localeCompare(b.date))) {
    if (photo.deleted || photo.homeOnly || (photo.cloud && !photo.published)) continue
    const members: (Person | undefined)[] = photo.cloud
      ? [...(photo.subjects ?? []), photo.creator, photo.photographer]
      : [{ id: photo.child, name: photo.child }]
    const seen = new Set<string>()
    for (const person of members) {
      if (!person?.id || seen.has(person.id) || (photo.cloud && !person.published)) continue
      seen.add(person.id)
      if (!groups.has(person.id)) groups.set(person.id, { person, photos: [] })
      groups.get(person.id)!.photos.push(photo)
    }
  }
  // A letter or a diary can be published before the first photograph.
  for (const person of people) {
    if (!person.published || groups.has(person.id)) continue
    if (person.entries?.length || person.letter?.trim() || person.wish?.trim()) {
      groups.set(person.id, { person, photos: [] })
    }
  }
  return groups
}
