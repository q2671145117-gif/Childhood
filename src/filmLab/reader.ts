// A native video keeps a phone recording's display matrix. Some browsers
// discard it on VideoFrame and some cannot paint a detached video at all.
// Attach the paused reader only while seeking in an existing local Blob.
export function createReader() {
  const video = document.createElement('video')
  video.defaultMuted = video.muted = video.playsInline = true
  video.disableRemotePlayback = video.disablePictureInPicture = true
  video.preload = 'auto'
  video.inert = true
  video.setAttribute('aria-hidden', 'true')
  video.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;opacity:0;pointer-events:none'
  return video
}

export function readLocal(video: HTMLVideoElement, url: string) {
  if (!url.startsWith('blob:')) throw Error('请先选择本机视频。')
  document.body.append(video)
  video.src = url
}

export function releaseReader(video: HTMLVideoElement) {
  video.pause()
  video.remove()
  video.removeAttribute('src')
  video.load()
}

export function timestamp(video: HTMLVideoElement) {
  const frame = new VideoFrame(video)
  try {
    // Firefox can report one microsecond for a frame with no usable
    // timestamp. Round to the same millisecond clock as the trim marks.
    return Math.round(frame.timestamp / 1000)
  } finally {
    frame.close()
  }
}
