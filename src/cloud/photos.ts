import type { Edits, Person, Upload, UploadStage } from '../types'
import { rpc, type CmsItem } from './client'
import { inspectFile, storeMedia } from './media'

type Match = {
  item: CmsItem & { revoked_at?: string | null }
  state: 'draft' | 'published' | 'unpublished' | 'trash'
  media_ready: boolean
  matched_live: boolean
  has_publication_history: boolean
}
type ImportResult = {
  id: string
  checksum: string
  duplicate: boolean
  duplicateState?: Match['state']
}
type Claim = { media_key?: string; match?: Match | null }
type Fields = Record<string, unknown>
const version = (row: CmsItem) => ({ id: row.id, expected_updated_at: row.updated_at })
const target = (row: CmsItem) => ({ kind: 'photo', ...version(row) })

async function saveItems(items: Fields[]) {
  const count = await rpc<number>('cms_save_items', { p_items: items })
  if (count !== items.length) throw new Error('草稿保存未确认，请刷新后重试。')
}

function privatePerson(name: string, id: string = crypto.randomUUID()) {
  if (!name.trim()) throw new Error('请填写成长小册化名。')
  return {
    kind: 'child',
    id,
    expected_updated_at: null,
    data: {
      name: name.trim(),
      visibility: 'private',
      searchable: false,
      childhoodManaged: true,
      entries: [],
    },
  }
}

function validateDate(date: string) {
  const timestamp = Date.parse(date)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date.startsWith('0000') ||
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== date
  )
    throw new Error('请先核对拍摄日期。')
}

export async function createPerson(name: string, people: Person[], customId?: string): Promise<Person> {
  const record = privatePerson(name, customId)
  const existing = people.find((person) => person.id === record.id)
  if (existing) {
    if (existing.name !== record.data.name) throw new Error('成长档案标识发生冲突，已保留云端记录。')
    return existing
  }
  await saveItems([record])
  return { id: record.id, name: record.data.name, published: false, managed: true }
}

// Free-text names are only a convenience for new uploads and older local records.
// Structured relations take precedence. Never collapse two profiles with the same name.
function relations(people: Person[], localPersonId?: string) {
  const pending: ReturnType<typeof privatePerson>[] = []
  function resolve(raw: string) {
    const name = raw.trim()
    if (!name) return ''
    // Migrated people have their own deterministic namespace. A legacy
    // public profile with the same nickname is not proof of identity.
    const found = people.filter((person) =>
      localPersonId ? person.id === localPersonId : person.name === name,
    )
    if (localPersonId && found.some((person) => person.name !== name || !person.managed))
      throw new Error('成长档案标识发生冲突，已保留云端记录。')
    if (found.length > 1) throw new Error('有同名成长小册，请选择对应的档案。')
    if (found.length === 1) return found[0].id
    const staged = pending.find((person) => person.data.name === name)
    if (staged) return staged.id
    const person = privatePerson(name, localPersonId)
    pending.push(person)
    return person.id
  }
  return { pending, resolve }
}

async function changePublication(action: 'trash' | 'unpublish', rows: CmsItem[]) {
  await rpc('cms_change', { p_action: action, p_targets: rows.map(target), p_consent: false })
}

// A migration can be interrupted between inserting a private draft and trashing
// it. Finish only this exact, never-published, never-restored import on retry.
async function matched(item: Upload, checksum: string, match: Match): Promise<ImportResult> {
  const row = match.item
  const same = !match.matched_live && row.id === item.id && row.checksum === checksum
  if (same && !match.media_ready) throw new Error('同一档案缺少展示文件，请核对云端存储。')
  const fresh =
    same &&
    !row.consented &&
    !match.has_publication_history &&
    row.status === 'draft' &&
    row.data.visibility === 'private'
  if (fresh && item.deleted && !row.deleted_at && !row.revoked_at && row.data.childhoodImportTrash === true) {
    await changePublication('trash', [row])
  } else if (!fresh || !!item.deleted !== !!row.deleted_at) {
    return { id: row.id, checksum, duplicate: true, duplicateState: match.state }
  }
  return { id: row.id, checksum, duplicate: false }
}

export async function uploadOne(
  item: Upload,
  people: Person[],
  localPersonId?: string,
  stage?: UploadStage,
): Promise<ImportResult> {
  validateDate(item.date)
  const { checksum, source, orientation } = await inspectFile(item.src)
  const params = { p_checksum: checksum }
  const claim = await rpc<Claim>('cms_claim_photo_import', params)
  if (claim.match) return matched(item, checksum, claim.match)
  if (!claim.media_key) throw new Error('无法分配私密照片存储位置，请重试。')

  const { pending, resolve } = relations(people, localPersonId)
  const kids = item.category === 'kids'
  const photographerId = kids ? (item.photographerId ?? resolve(item.child)) : ''
  const subjects = item.subjectIds ?? (kids ? [] : [resolve(item.child)].filter(Boolean))
  const data = {
    ...(await storeMedia(claim.media_key, source, orientation, stage)),
    visibility: 'private',
    ...(item.deleted && { childhoodImportTrash: true }),
    takenAt: item.date,
    title: item.title,
    story: item.caption,
    alt: '',
    featured: false,
    downloadAllowed: false,
    photographerType: kids ? 'child' : 'teacher',
    photographerId,
    photographerLabel: kids ? '' : (item.photographerLabel ?? ''),
    subjectIds: [...new Set(subjects)],
    creatorId: item.creatorId ?? '',
    teacherGroup: 'daily',
    category: '',
    activity: '',
    theme: '',
    themes: [],
  }
  const photo = {
    kind: 'photo',
    id: item.id,
    data,
    checksum,
    media_key: claim.media_key,
    expected_updated_at: null,
  }
  let saved: Match | null = null
  try {
    // Save implicit private people and the photo together. A duplicate cannot leave an orphan booklet.
    await saveItems([...pending, photo])
  } catch (error) {
    // A competing writer may have committed first, or the success response may have been lost.
    saved = await rpc<Match | null>('cms_photo_match', params).catch(() => null)
    if (!saved) throw error
  }
  for (const person of pending) {
    // Do not cache an uncommitted nickname after a competing upload won.
    if (
      saved &&
      (saved.item.id !== item.id ||
        saved.matched_live ||
        (saved.item.data.photographerId !== person.id && !saved.item.data.subjectIds?.includes(person.id)))
    )
      continue
    people.push({ id: person.id, name: person.data.name, published: false, managed: true })
  }
  if (saved) return matched(item, checksum, saved)
  if (item.deleted) {
    const saved = await rpc<Match | null>('cms_photo_match', params)
    if (!saved) throw new Error('回收站状态未确认，请重试。')
    return matched(item, checksum, saved)
  }
  return { id: item.id, checksum, duplicate: false }
}

function validate(rows: CmsItem[]) {
  if (!rows.length || rows.length > 1000) throw new Error('每批可操作 1 至 1000 张照片。')
  if (rows.some((r) => r.kind !== 'photo' || !r.updated_at || r.data.homeOnly === true))
    throw new Error('所选档案已变更或为旧版首页专用，无法在此操作。')
}

// Preserve CMS-only fields such as activity, themes, category, openingCrop,
// custom alternative text and presentation metadata. The gallery switch is
// photographerType, not the unrelated string in data.category.
function photoPatch(row: CmsItem, patch: Edits, resolve: (name: string) => string) {
  const before = row.data
  const changes: Fields = {}
  const current = before.photographerType ?? 'teacher'
  const source = patch.category ? (patch.category === 'kids' ? 'child' : 'teacher') : current
  if (source !== current) changes.photographerType = source
  if (patch.date !== undefined && before.takenAt !== patch.date) changes.takenAt = patch.date
  if (patch.title !== undefined && before.title !== patch.title) changes.title = patch.title
  if (patch.caption !== undefined && (before.story ?? '') !== patch.caption) changes.story = patch.caption
  if (patch.creatorId !== undefined && (before.creatorId ?? '') !== patch.creatorId)
    changes.creatorId = patch.creatorId
  const name = patch.child
  const fromName = name === undefined ? undefined : () => resolve(name)
  const id = source === 'child' ? (patch.photographerId ?? fromName?.()) : undefined
  const label = source === 'teacher' ? patch.photographerLabel : undefined
  if (id !== undefined && id !== (source === current ? (before.photographerId ?? '') : ''))
    changes.photographerId = id
  if (label !== undefined && label !== (source === current ? (before.photographerLabel ?? '') : ''))
    changes.photographerLabel = label
  const subjects =
    patch.subjectIds ?? (source === 'teacher' && fromName ? [fromName()].filter(Boolean) : undefined)
  if (subjects && JSON.stringify(before.subjectIds ?? []) !== JSON.stringify(subjects))
    changes.subjectIds = [...new Set(subjects)]
  return changes
}

export async function changePhotos(rows: CmsItem[], patch: Edits, people: Person[]): Promise<void> {
  validate(rows)
  if (patch.deleted === true) return changePublication('trash', rows)
  if (patch.deleted === false) {
    await rpc('cms_restore_photos', { p_items: rows.map(version) })
    return
  }
  if (patch.date !== undefined) validateDate(patch.date)
  const { pending, resolve } = relations(people)
  const edits = rows
    .map((row) => ({ row, changes: photoPatch(row, patch, resolve) }))
    .filter(({ changes }) => Object.keys(changes).length)
  if (!edits.length) return

  // The existing RPC moves live and working versions independently. Never
  // republish unrelated private edits just to switch a date or gallery.
  if (Object.keys(patch).every((key) => key === 'date' || key === 'category')) {
    await rpc('cms_move_photos', { p_items: edits.map(({ row, changes }) => ({ ...version(row), changes })) })
    return
  }
  const records = edits.map(({ row, changes }) => {
    const data = { ...row.data }
    if (changes.photographerType) {
      delete data.photographerId
      delete data.photographerLabel
    }
    return { ...target(row), data: { ...data, ...changes } }
  })
  await saveItems([...pending, ...records])
}

export async function releasePhotos(rows: CmsItem[], action: 'publish' | 'unpublish'): Promise<void> {
  validate(rows)
  if (action === 'unpublish') return changePublication('unpublish', rows)
  if (rows.some((row) => row.status !== 'draft' || row.deleted_at)) throw new Error('请选择待发布的草稿。')
  // The caller obtains explicit authorization in the review dialog. The
  // server transaction rechecks versions, consent, dates and all five files.
  await rpc('cms_publish_upload', {
    p_targets: rows.map((row) => ({ ...version(row), allowPrivate: row.data.visibility === 'private' })),
    p_consent: true,
  })
}
