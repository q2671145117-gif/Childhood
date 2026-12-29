import { client, chineseError } from './client'
import { cloud } from './environment'
import { filmName, validClip, type FilmClip, type FilmOptions } from '../film'

export type FilmState = { version: string; draft: string | null; live: FilmClip | null }
export type FilmChange = 'discard' | 'unpublish' | FilmOptions | File

const unconfirmed = '视频设置未确认，请刷新后核对。'

function checked(value: FilmState): FilmState {
  if (
    typeof value?.version !== 'string' ||
    !value.version ||
    (value.draft !== null && (typeof value.draft !== 'string' || !filmName.test(value.draft))) ||
    (value.live !== null && (!value.draft || !validClip(value.live)))
  )
    throw Error(unconfirmed)
  return value
}

async function edge(route: string, signal: AbortSignal, upload?: { version: string; file: File }) {
  const { data, error } = await client.auth.getSession()
  if (!cloud || error || !data.session) throw Error('请重新登录管理员账号。')
  const headers = new Headers({ apikey: cloud.key, Authorization: 'Bearer ' + data.session.access_token })
  if (upload) {
    headers.set('Content-Type', upload.file.type)
    headers.set('x-film-version', upload.version)
  }
  const response = await fetch(cloud.url + '/functions/v1/childhood-film/' + route, {
    method: upload ? 'POST' : 'GET',
    headers,
    body: upload?.file,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (response.ok) return response
  await response.body?.cancel()
  if (response.status === 401 || response.status === 403) throw Error('请重新登录管理员账号。')
  if (response.status === 409) throw Error('视频设置已变动或尚未启用 OSS，请刷新后核对。')
  if (response.status === 415)
    throw Error('请选择 30 秒以内的 H.264 MP4 或 WebM，或用「本机剪辑」生成静音副本。')
  if (response.status === 413) throw Error('视频不能超过 15 MB。')
  if (response.status === 402 || response.status === 429)
    throw Error('服务额度或请求受限，请稍后刷新视频再试。')
  if (upload && response.status >= 500) throw Error('未能确认草稿已保存，请先刷新视频核对，避免重复上传。')
  throw Error(chineseError(response, '无法读取或上传视频，请核对视频服务配置。'))
}

export async function readFilm(signal: AbortSignal) {
  const { data, error } = await client.rpc('childhood_film_read').abortSignal(signal)
  if (error?.code === 'PGRST202') throw Error('云端尚未安装背景视频服务，请先完成配置。')
  if (error) throw Error(chineseError(error))
  return checked(data)
}

export async function previewFilm(name: string, signal: AbortSignal) {
  if (!filmName.test(name)) throw Error('视频已变更，请刷新。')
  const response = await edge('preview/' + name, signal)
  const type = 'video/' + name.split('.').pop()
  const size = Number(response.headers.get('content-length'))
  if (
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';')[0] !== type ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > 15 * 1024 * 1024
  ) {
    await response.body?.cancel()
    throw Error('视频预览不完整，请刷新重试。')
  }
  const file = await response.blob()
  if (!file.size || file.size > 15 * 1024 * 1024 || (size && size !== file.size) || file.type !== type)
    throw Error('视频预览不完整，请刷新重试。')
  return file
}

export async function changeFilm(state: FilmState, change: FilmChange, signal: AbortSignal) {
  const { version, draft, live } = state
  if (change instanceof File) {
    const response = await edge('upload', signal, { version, file: change })
    const next = checked(await response.json())
    if (!next.draft || next.draft === draft || next.version === version || next.live?.name !== live?.name)
      throw Error(unconfirmed)
    return next
  }
  const publishing = typeof change !== 'string'
  const { data, error } = await client
    .rpc('childhood_film_write', {
      p_action: publishing ? 'publish' : change,
      p_version: version,
      p_consent: publishing,
      ...(publishing && { p_mode: change.mode, p_intensity: change.intensity }),
    })
    .abortSignal(signal)
  if (error) throw Error(chineseError(error))
  const next = checked(data)
  if (
    next.version === version ||
    (change === 'discard' && next.draft !== (live?.name ?? null)) ||
    (change === 'unpublish' && (next.live || next.draft !== draft)) ||
    (publishing &&
      (next.live?.name !== draft ||
        next.live?.mode !== change.mode ||
        next.live?.intensity !== change.intensity))
  )
    throw Error(unconfirmed)
  return next
}
