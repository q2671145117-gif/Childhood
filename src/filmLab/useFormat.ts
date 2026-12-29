import { useEffect, useState } from 'react'
import { inspectVideo } from '../../supabase/functions/childhood-film/format'
import { maxBytes } from './clip'

// A playable phone recording can still be HEVC or a fragmented MP4. Check
// exactly what the upload service accepts after local playback succeeds.
// Never read a long or oversized source into memory just to trim it.
export function useFormat(file: File | null) {
  const [result, setResult] = useState<{ file: File; issue: string }>()
  useEffect(() => {
    if (!file || file.size > maxBytes) {
      setResult(undefined)
      return
    }
    let reader: FileReader | undefined = new FileReader()
    const release = () => {
      if (!reader) return
      reader.onload = reader.onerror = null
      reader.abort()
      reader = undefined
    }
    const failed = () => {
      release()
      setResult({ file, issue: '无法读取这个文件，请重新选择。' })
    }
    reader.onerror = failed
    reader.onload = () => {
      const data = reader?.result
      release()
      if (!(data instanceof ArrayBuffer)) return failed()
      try {
        inspectVideo(new Uint8Array(data), file.type)
        setResult({ file, issue: '' })
      } catch {
        setResult({
          file,
          issue:
            file.type === 'video/mp4'
              ? '此 MP4 无法直接上传，需要标准 H.264 视频。'
              : '此 WebM 无法直接上传，需要完整时长和视频轨道。',
        })
      }
    }
    try {
      reader.readAsArrayBuffer(file)
    } catch {
      failed()
    }
    return release
  }, [file])
  if (!file || file.size > maxBytes) return ''
  return result?.file === file ? result.issue : null
}
