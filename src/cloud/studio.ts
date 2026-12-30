import { client, fetchItems, rpc, chineseError, readSite, type CmsItem, type Site } from './client'
import { createPerson, changePhotos, releasePhotos, uploadOne } from './photos'
import { mediaRequest, storageMode, setPreviewStorage } from './objects'
import { emptySettings } from './settings'
import type {
  Change,
  Photo,
  Person,
  Progress,
  Settings,
  Upload,
  UploadReport,
  UploadControl,
  UploadStage,
} from '../types'
import { UploadStop } from './uploadReceipt'

export type Studio = {
  site: Site | null
  rows: Map<string, CmsItem>
  people: Person[]
  photos: Photo[]
  trash: Photo[]
}
const key = (r: CmsItem) => r.kind + ':' + r.id
const isLive = (row: CmsItem) => row.consented && !!row.published_at && !row.deleted_at

// Publishing a new nickname must not also publish existing letters, entries,
// photographs or any unreviewed fields edited by the other studio.
function nicknameOnly(row: CmsItem) {
  const d = row.data
  return (
    d.childhoodManaged === true &&
    Array.isArray(d.entries) &&
    !d.entries.length &&
    Object.keys(d).every((k) =>
      ['name', 'entries', 'visibility', 'searchable', 'childhoodManaged'].includes(k),
    )
  )
}

export async function loadStudio(): Promise<Studio> {
  if ((await rpc<boolean>('cms_is_admin')) !== true) throw Error('此账号没有管理员权限。')
  const [list, site] = await Promise.all([fetchItems(), readSite()])
  setPreviewStorage(site)
  const members = new Map<string, Person>()
  for (const row of list) {
    if (row.kind === 'child' && !row.deleted_at)
      members.set(row.id, {
        id: row.id,
        name: row.data.name || '未命名',
        published: isLive(row),
        managed: nicknameOnly(row),
      })
  }
  const photos: Photo[] = [],
    trash: Photo[] = []
  for (const row of list) {
    const d = row.data
    if (row.kind !== 'photo' || d.homeOnly === true) continue
    const kids = d.photographerType === 'child'
    const subjects = (Array.isArray(d.subjectIds) ? (d.subjectIds as string[]) : []).flatMap(
      (id) => members.get(id) ?? [],
    )
    const photographer = kids ? members.get(d.photographerId) : undefined
    const photo: Photo = {
      id: row.id,
      cloud: true,
      mediaKey: row.media_key ?? undefined,
      src: '',
      thumb: '',
      category: kids ? 'kids' : 'teacher',
      date: d.takenAt,
      title: d.title ?? '',
      caption: d.story ?? '',
      width: d.width,
      height: d.height,
      child: (kids ? photographer?.name : subjects[0]?.name) ?? '',
      photographerId: d.photographerId,
      photographerLabel: d.photographerLabel,
      photographer,
      creatorId: d.creatorId,
      creator: members.get(d.creatorId),
      subjectIds: d.subjectIds ?? [],
      subjects,
      published: isLive(row),
      pending: row.status === 'draft',
      deleted: !!row.deleted_at,
      trashVersion: row.deleted_at ? row.updated_at : undefined,
      metadata: d,
      downloadAllowed: d.downloadAllowed === true,
    }
    ;(photo.deleted ? trash : photos).push(photo)
  }
  return {
    site,
    rows: new Map(list.map((row) => [key(row), row])),
    people: [...members.values()],
    photos,
    trash,
  }
}

async function nickname(row: CmsItem | undefined, action: 'publish' | 'unpublish') {
  if (!row || !nicknameOnly(row) || row.deleted_at) throw Error('请在原管理系统审核含更多资料的成长档案。')
  let latest = row
  if (action === 'publish') {
    const data = { ...row.data, searchable: true, visibility: 'public' }
    await rpc('cms_save_items', {
      p_items: [{ kind: 'child', id: row.id, expected_updated_at: row.updated_at, data }],
    })
    const result = await client.from('cms_items').select('*').eq('kind', 'child').eq('id', row.id).single()
    if (result.error) throw Error(chineseError(result.error))
    latest = result.data
    if (!nicknameOnly(latest) || latest.data.name !== row.data.name)
      throw Error('档案已有更改，请刷新并重新审核。')
  }
  await rpc('cms_change', {
    p_action: action,
    p_consent: action === 'publish',
    p_targets: [{ kind: 'child', id: latest.id, expected_updated_at: latest.updated_at }],
  })
}

async function editSite(
  site: Site | null,
  action: 'save' | 'publish' | 'unpublish',
  draft?: Partial<Settings>,
) {
  if (!site) throw Error('独立策展尚未安装，请先执行新版增量 SQL。')
  await rpc('childhood_site_write', {
    p_action: action,
    p_version: site.version,
    p_consent: action === 'publish',
    p_draft: draft ? { ...(site.draft ?? emptySettings), ...draft } : null,
  })
}

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}

// Existing CMS stores only renderable WebP derivatives. Retain a migrated
// original separately, never in a path served by the public Edge function.
async function keepOriginal(file: File, hash: string) {
  if ((await storageMode()) === 'oss') {
    await mediaRequest('/object/childhood-originals/' + hash, { method: 'PUT', body: file })
    return
  }
  const bucket = client.storage.from('childhood-originals')
  const { error } = await bucket.upload(hash, file, { upsert: false, contentType: file.type })
  if (!error) return
  if (
    !/duplicate|already exists/i.test(error.message) &&
    String('statusCode' in error && error.statusCode) !== '409'
  )
    throw Error(chineseError(error, '私密原件未保存，请核对存储配额后重试。'))
  const check = await bucket.download(hash)
  if (check.error || (await digest(await check.data.arrayBuffer())) !== hash)
    throw Error('私密原件校验失败，未覆盖已有文件。')
}

async function migrationUpload(item: Upload, people: Person[]) {
  // Local names belong to a separate namespace. Never auto-link a child to
  // an existing, possibly already public, profile with the same display name.
  const localKey = item.child.trim()
    ? 'local-child-' + (await digest(new TextEncoder().encode(item.child.trim()).buffer))
    : undefined
  return uploadOne(item, people, localKey)
}

export async function saveBatch(
  studio: Studio,
  uploads: Upload[],
  progress?: Progress,
  migration?: { settings?: Settings },
  control?: UploadControl,
): Promise<UploadReport> {
  if (migration && !studio.site) throw Error('请先在 Supabase 安装新版策展和私密原件存储，再导入备份。')
  const report: UploadReport = { saved: 0, duplicates: [], failed: [] }
  const people = [...studio.people]
  const mapping = new Map<string, string>()
  for (const [i, item] of uploads.entries()) {
    // Stop only between photographs. No write is left in flight by Pause.
    if (!migration && (control?.pause.aborted || (control?.oneNew && report.saved > 0))) {
      report.queued = uploads.length - i
      report.stopped = 'pause'
      break
    }
    const update: UploadStage = (label, verified, parts) => control?.stage(i + 1, label, verified, parts)
    try {
      update('检查照片是否重复', 0, 0)
      const result = migration
        ? await migrationUpload(item, people)
        : await uploadOne(item, people, undefined, update)
      if (migration) await keepOriginal(item.src, result.checksum)
      const existing = studio.rows.get('photo:' + item.id)
      const duplicate = result.duplicate || existing?.checksum === result.checksum
      if (duplicate) {
        const where = { trash: '回收站', draft: '草稿', published: '已发布', unpublished: '已撤回' }[
          result.duplicateState ?? (existing?.deleted_at ? 'trash' : 'draft')
        ]
        report.duplicates.push(item.title + '（' + where + '，已保留云端记录）')
      } else {
        report.saved++
      }
      if (!migration && (!result.duplicate || result.duplicateState === 'draft'))
        (report.drafts ??= []).push({ id: result.id, origin: duplicate ? 'existing' : 'new' })
      if (!item.deleted && result.duplicateState !== 'trash') mapping.set(item.id, result.id)
    } catch (error) {
      report.failed.push({ id: item.id, message: chineseError(error) })
      if (!migration && error instanceof UploadStop) {
        report.queued = uploads.length - i - 1
        report.stopped = 'service'
        report.stoppedAt = new Date().toISOString()
        break
      }
    }
    progress?.(i + 1, uploads.length)
  }
  if (migration?.settings) {
    try {
      if (report.failed.length) throw Error('照片尚未全部完成。重试后再保存封面与文案。')
      const draft = migration.settings
      const covers = draft.covers.flatMap((id) => mapping.get(id) ?? [])
      if (covers.length !== draft.covers.length) throw Error('部分封面与云端回收站重复，请核对后再迁移设置。')
      await editSite(studio.site, 'save', { ...draft, covers: [...new Set(covers)] })
    } catch (error) {
      report.failed.push({ id: 'settings', message: chineseError(error) })
    }
  }
  return report
}

export async function writeStudio(studio: Studio, change: Change) {
  if ('reset' in change) throw Error('云端档案不支持演示重置。')
  if ('purge' in change) {
    for (const { id, version } of change.purge) {
      const row = studio.rows.get('photo:' + id)
      if (!row?.deleted_at || row.data.homeOnly || !version || row.updated_at !== version)
        throw Error('回收站已变化，请重新核对照片。')
    }
    const { purgeTrash } = await import('./trash')
    return purgeTrash(change.purge, change.onProgress)
  }
  if ('uploads' in change)
    return saveBatch(studio, change.uploads, change.onProgress, undefined, change.control)
  if ('newPerson' in change) {
    await createPerson(change.newPerson, studio.people)
    return
  }
  if ('personId' in change) return nickname(studio.rows.get('child:' + change.personId), change.action)
  if ('settings' in change) return editSite(studio.site, 'save', change.settings)
  if ('siteAction' in change) return editSite(studio.site, change.siteAction)
  const selected = change.ids.map((id) => {
    const row = studio.rows.get('photo:' + id)
    if (!row || row.data.homeOnly) throw Error('档案状态已变化，请刷新后重试。')
    return row
  })
  if ('action' in change) return releasePhotos(selected, change.action)
  return changePhotos(selected, change.patch, studio.people)
}
