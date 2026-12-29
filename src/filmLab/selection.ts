import { createReader, readLocal, releaseReader } from './reader'

export const readTimeout = '视频读取超时。请重新选片，或在本机转为 H.264 MP4。'
export const readError = '浏览器无法读取或定位这段视频。请更换浏览器，或在本地转为 H.264 MP4。'

export function frameIssue(player: HTMLVideoElement) {
  if (!player.videoWidth || !player.videoHeight) return '未找到视频画面，请选择带有画面的视频。'
  if (!Number.isFinite(player.duration) || player.duration <= 0) return '请选用有完整时长信息的视频。'
  return ''
}

// Only replacements of an unsaved selection need a second reader. Keep
// the original player, cut, playhead and download URL until a frame arrives.
export function checkReplacement(file: File, done: (issue: string) => void) {
  const reader = createReader()
  const url = URL.createObjectURL(file)
  const timer = window.setTimeout(() => finish(readTimeout), 20000)
  let closed = false
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    reader.onerror = reader.onloadeddata = null
    releaseReader(reader)
    URL.revokeObjectURL(url)
  }
  function finish(issue: string) {
    if (closed) return
    close()
    done(issue)
  }
  reader.onerror = () => finish(readError)
  reader.onloadeddata = () => finish(frameIssue(reader))
  readLocal(reader, url)
  return close
}
