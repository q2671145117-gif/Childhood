import { useSyncExternalStore } from 'react'
import { Pause } from 'lucide-react'
import type { UploadControl } from './types'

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
