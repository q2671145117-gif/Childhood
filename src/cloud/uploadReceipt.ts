// Only immutable display files use this policy. Never replay a draft write,
// a publication, an original, a deletion or a user-chosen URL.
const steps = [
  'write',
  'read',
  'write-denied',
  'read-denied',
  'write-rejected',
  'read-rejected',
  'write-limited',
  'read-limited',
] as const
type Step = (typeof steps)[number]

export class MediaFailure extends Error {
  readonly status: number
  readonly step?: Step
  readonly retryAfter: boolean
  constructor(message: string, response?: Response) {
    super(message)
    this.status = response?.status ?? 0
    const hint = response?.headers.get('X-Childhood-Media')
    this.step = steps.find((s) => s === hint)
    this.retryAfter = !!response?.headers.has('Retry-After')
  }
  get temporary() {
    return (
      !this.retryAfter &&
      !this.step?.includes('-') &&
      [0, 408, 500, 502, 503, 504, 520, 522, 523, 524, 546].includes(this.status)
    )
  }
  get pause() {
    return this.status === 0 || this.status >= 500 || [401, 403, 408, 429].includes(this.status)
  }
}

export class UploadStop extends Error {}

const labels = {
  'display.webp': '展示图',
  'medium.webp': '中图',
  'thumb.webp': '缩略图',
  'focus.webp': '虚焦图',
  'ambient.webp': '背景色图',
}
export const printLabel = (file: string) => labels[file as keyof typeof labels] ?? '照片文件'

function describe(error: unknown, file: string, recovered: boolean) {
  if (!(error instanceof MediaFailure)) return error
  const kind = printLabel(file)
  if (!error.pause) return Error(kind + ' · ' + error.message)
  if ([401, 403, 429].includes(error.status)) return new UploadStop(kind + ' · ' + error.message)
  const step = error.step
  const status = error.status ? '（HTTP ' + error.status + '）' : '（连接中断）'
  const stage = step?.startsWith('read') ? '回读' : step?.startsWith('write') ? '写入' : '写入或回读'
  if (step?.endsWith('limited'))
    return new UploadStop(kind + ' · 存储服务暂时限制' + stage + status + '。请稍后再试。')
  if (step?.endsWith('denied'))
    return new UploadStop(
      kind +
        ' · 存储服务拒绝' +
        stage +
        status +
        '。请检查 OSS 的' +
        (stage === '回读' ? '读取' : '写入') +
        '权限与服务状态。',
    )
  if (step?.endsWith('rejected'))
    return new UploadStop(kind + ' · 存储服务未接受' + stage + status + '。请先检查 OSS 设置。')
  return new UploadStop(kind + ' · ' + (recovered ? '补传后仍未确认' : '未能确认') + stage + status + '。')
}

type Delivery = {
  file: string
  put: (alternate: boolean) => Promise<void>
  list: (alternate: boolean) => Promise<ReadonlySet<string>>
  update: (text: string) => void
  canSendAgain: () => boolean
  wait: () => Promise<void>
}

export async function deliverPrint({ file, put, list, update, canSendAgain, wait }: Delivery) {
  for (const alternate of [false, true]) {
    if (alternate) update('补传' + printLabel(file))
    try {
      await put(alternate)
      return
    } catch (error) {
      if (!(error instanceof MediaFailure) || !error.temporary) throw describe(error, file, alternate)
      // A lost reply does not imply a lost object. Check the exact receipt
      // even after the last attempt, before reporting an unresolved print.
      update('核对' + printLabel(file) + '是否已保存')
      await wait()
      let receipt: ReadonlySet<string>
      try {
        receipt = await list(!alternate)
      } catch (checkError) {
        if (checkError instanceof UploadStop) throw checkError
        const message = checkError instanceof MediaFailure ? checkError.message : '已停止补传。'
        throw new UploadStop(printLabel(file) + ' · 未能重新核对已保存的文件。' + message)
      }
      if (receipt.has(file)) return
      if (alternate || !canSendAgain()) throw describe(error, file, alternate)
    }
  }
}

export async function checkPrints(
  list: (alternate: boolean) => Promise<ReadonlySet<string>>,
  update: (text: string) => void,
  wait: () => Promise<void>,
) {
  for (const alternate of [false, true]) {
    try {
      return await list(alternate)
    } catch (error) {
      if (error instanceof UploadStop) throw error
      if (error instanceof MediaFailure && error.temporary && !alternate) {
        update('重新核对已保存的文件')
        await wait()
        continue
      }
      throw new UploadStop(
        '无法核对照片文件清单。' + (error instanceof MediaFailure ? error.message : '请稍后再试。'),
      )
    }
  }
  throw new UploadStop('未能核对照片文件清单。')
}
