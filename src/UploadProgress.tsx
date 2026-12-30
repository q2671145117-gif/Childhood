import { useState, useSyncExternalStore } from 'react'
import { Copy, Pause } from 'lucide-react'
import type { UploadControl, UploadReport } from './types'

// Keep progress ticks confined to the footer. A folder of hundreds of
// photographs must not re-render on every one of the five receipts.
export function uploadRun(total: number, oneNew = false) {
  const controller = new AbortController()
  let value = { position: 1, label: '正在准备', verified: 0, parts: 0, stopping: false, finished: false }
  const listeners = new Set<() => void>()
  function update(patch: Partial<typeof value>) {
    value = { ...value, ...patch }
    for (const f of listeners) f()
  }
  const control: UploadControl = {
    pause: controller.signal,
    oneNew,
    stage: (position, label, verified, parts) => update({ position, label, verified, parts }),
  }
  return {
    total,
    control,
    completed: (done: number) => {
      if (done === total) update({ finished: true })
    },
    read: () => value,
    subscribe(f: () => void) {
      listeners.add(f)
      return () => {
        listeners.delete(f)
      }
    },
    pause() {
      controller.abort()
      update({ stopping: true })
    },
  }
}

// Build a support note from allowlisted labels only. Never include captions,
// object names, URLs, upload IDs, Supabase responses or credentials.
function noteFor(report: UploadReport, time: string) {
  const message = report.failed.at(-1)?.message ?? ''
  const tags = [
    '照片查重',
    '保存草稿',
    '读取存储设置',
    '文件清单',
    '重新核对',
    '展示图',
    '中图',
    '缩略图',
    '虚焦图',
    '背景色图',
    '补传',
    ...(message.includes('写入或回读') ? ['写入或回读'] : ['写入', '回读']),
    '拒绝',
    '暂时限制',
    '连接中断',
    '登录已过期',
    '权限',
    '请求超时',
    '请求过于频繁',
    '存储空间已满',
  ]
  const code = message.match(/\bHTTP [45][0-9]{2}\b/)?.[0]
  const step = [...tags.filter((word) => message.includes(word)), code].filter(Boolean).join(' · ')
  return [
    '小小的镜头 · 私密草稿上传暂停',
    time,
    step || '服务未确认',
    '已保存 ' +
      report.saved +
      '，重复 ' +
      report.duplicates.length +
      '，失败 ' +
      report.failed.length +
      '，未开始 ' +
      (report.queued ?? 0),
  ].join('\n')
}

export function UploadHelp({ report }: { report: UploadReport }) {
  const [copied, setCopied] = useState<'done' | 'manual'>()
  const time = report.stoppedAt
  if (!time) return null
  const note = noteFor(report, time)
  async function copy() {
    try {
      await navigator.clipboard.writeText(note)
      setCopied('done')
    } catch {
      setCopied('manual')
    }
  }
  return (
    <>
      <div className="adm-upload-help">
        <time dateTime={time}>{new Date(time).toLocaleTimeString('zh-CN', { hour12: false })}</time>
        <button type="button" onClick={copy} title="只含时间、步骤、状态和数量">
          <Copy aria-hidden />
          {copied === 'done' ? '已复制排查信息' : '复制排查信息'}
        </button>
      </div>
      {copied === 'manual' && (
        <label>
          请手动复制，已省去照片和账号信息
          <textarea
            aria-label="排查信息"
            readOnly
            rows={5}
            value={note}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}
    </>
  )
}

export function UploadProgress({ run }: { run: ReturnType<typeof uploadRun> }) {
  const { position, label, verified, parts, stopping, finished } = useSyncExternalStore(
    run.subscribe,
    run.read,
  )
  const title = finished ? '正在更新照片库' : '第 ' + position + ' / ' + run.total + ' 张'
  const text = finished ? '正在核对本轮结果' : label + (parts ? ' · 文件 ' + verified + ' / ' + parts : '')
  return (
    <footer className="adm-transfer">
      <div>
        <b role="status">
          {title}
          {stopping && !finished ? ' · 本张结束后暂停' : ''}
        </b>
        <progress
          aria-label="本轮上传进度"
          max={run.total}
          value={finished ? run.total : position - 1 + (parts ? verified / (parts + 1) : 0)}
        />
        <small>{text}</small>
      </div>
      {!finished && position < run.total && (
        <button type="button" disabled={stopping} onClick={run.pause} className="adm-btn">
          <Pause aria-hidden />
          {stopping ? '正在暂停' : '暂停队列'}
        </button>
      )}
    </footer>
  )
}
