import { deadline } from '../network'
import type { Progress, TrashReview, TrashTarget } from '../types'
import { chineseError, client } from './client'
import { cloud } from './environment'

const unavailable = '云端永久删除尚未启用。你仍可以恢复照片。'
const invalid = '无法核对删除清单，请刷新回收站后重新选择。'

async function request(body: object, signal: AbortSignal) {
  if (!cloud) throw Error(unavailable)
  const { data, error } = await client.auth.getSession()
  if (error || !data.session?.access_token) throw Error('请重新登录管理员账号。')
  const response = await fetch(new URL('/functions/v1/childhood-trash', cloud.url), {
    method: 'POST',
    headers: {
      apikey: cloud.key,
      Authorization: 'Bearer ' + data.session.access_token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  }).catch(() => {
    throw Error('清理服务未响应，请核对部署或网络连接。')
  })
  if (response.status === 404) throw Error(unavailable)
  const result = await response.json().catch(() => null)
  if (!response.ok) throw Error(chineseError({ status: response.status, message: result?.error }))
  return result
}

function validate(items: TrashTarget[]) {
  if (
    !items.length ||
    items.length > 30 ||
    new Set(items.map((x) => x.id)).size !== items.length ||
    items.some((x) => !x.id || !x.version)
  )
    throw Error(invalid)
}

export async function previewTrash(items: TrashTarget[], signal: AbortSignal): Promise<TrashReview[]> {
  validate(items)
  const { data, error } = await client
    .rpc('childhood_trash_preview', {
      p_items: items.map(({ id, version }) => ({ id, expected_updated_at: version })),
    })
    .abortSignal(signal)
  if (error) throw Error(error.code === 'PGRST202' ? unavailable : chineseError(error, invalid))
  if (!Array.isArray(data) || data.length !== items.length) throw Error(invalid)
  const review = items.map(({ id, version }, index) => {
    const row = data[index]
    if (
      row?.id !== id ||
      typeof row.stamp !== 'string' ||
      !/^[0-9a-f]{64}$/.test(row.stamp) ||
      !Number.isSafeInteger(row.files) ||
      row.files < 1 ||
      !Number.isSafeInteger(row.shared) ||
      row.shared < 0 ||
      typeof row.pending !== 'boolean'
    )
      throw Error(invalid)
    return { id, version, stamp: row.stamp, files: row.files, shared: row.shared, pending: row.pending }
  })
  if ((await request({ preview: true }, signal))?.ready !== true) throw Error(unavailable)
  return review
}

// Keep the original review even after a conflict. Never retry a destructive
// request automatically or move to another photo after an uncertain outcome.
export async function purgeTrash(items: TrashReview[], onProgress?: Progress) {
  validate(items)
  if (items.some(({ stamp }) => !stamp || !/^[0-9a-f]{64}$/.test(stamp))) throw Error(invalid)
  let done = 0
  for (const { id, version, stamp } of items) {
    try {
      const result = await request(
        { id, expected_updated_at: version, stamp, confirm: true },
        deadline(120000),
      )
      if (result?.ok !== true || result.id !== id) throw Error('未收到删除确认。')
    } catch (e) {
      const detail = chineseError(e, '未收到删除确认。')
      throw Error(`已确认删除 ${done} / ${items.length} 张，操作已停止。${detail}请刷新核对后再试。`)
    }
    done++
    onProgress?.(done, items.length)
  }
}
