import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

type Film = { url: string; name: string; format: string; size: string }
type Result = Film | 'unsupported' | 'failed' | 'stopped' | number
type Maker = (signal: AbortSignal, progress: (n: number) => void) => Promise<Blob | null>

// The URL belongs to this composition alone. A change of stamp, page or
// format releases it and invalidates even a delayed import or codec result.
export function useMovie(subject: unknown, option: unknown) {
  const [result, update] = useState<Result>()
  const task = useRef<AbortController | null>(null)
  const address = useRef('')
  const progress = typeof result === 'number' ? result : undefined
  const busy = progress !== undefined
  const file = typeof result === 'object' ? result : undefined
  const supported =
    typeof VideoEncoder === 'function' && typeof VideoFrame === 'function' && result !== 'unsupported'

  useLayoutEffect(() => {
    update(undefined)
    return () => {
      const old = task.current
      task.current = null
      old?.abort()
      if (address.current) URL.revokeObjectURL(address.current)
      address.current = ''
    }
  }, [subject, option])

  const stop = useCallback(() => task.current?.abort(), [])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [stop])

  async function create(name: string, root: Element, make: Maker) {
    if (task.current) return stop()
    if (file) {
      const link = document.createElement('a')
      link.href = file.url
      link.download = file.name
      root.append(link)
      link.click()
      link.remove()
      return
    }
    const request = new AbortController()
    task.current = request
    update(0)
    const cancelled = () => {
      if (task.current === request) {
        task.current = null
        update('stopped')
      }
    }
    request.signal.addEventListener('abort', cancelled)
    try {
      const video = await make(request.signal, (n) => {
        if (task.current === request) update(n)
      })
      if (task.current !== request || request.signal.aborted) return
      if (!video) return update('unsupported')
      const ext = video.type === 'video/mp4' ? 'mp4' : 'webm'
      address.current = URL.createObjectURL(video)
      update({
        url: address.current,
        name: name + '.' + ext,
        format: ext === 'mp4' ? 'MP4' : 'WebM',
        size: (video.size / 1048576).toFixed(1) + ' MB',
      })
    } catch {
      if (!request.signal.aborted) update('failed')
    } finally {
      request.signal.removeEventListener('abort', cancelled)
      if (task.current === request) task.current = null
    }
  }
  return {
    busy,
    progress,
    file,
    supported,
    create,
    stop,
    result,
    label: busy ? '取消生成' : file ? '下载 ' + file.format : result === 'failed' ? '重新生成' : '生成短片',
  }
}
