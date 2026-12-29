import { useLayoutEffect, useRef, useState } from 'react'
import { Camera } from './Marks'
import { PrintDetail, Proof } from './Proof'
import type { Photo } from './types'

// Keep Back, Escape and a visible exit available even if the reader bundle
// never arrives. Do not race a working viewer for its first image. If the
// module fails, the public responsive print is still a usable single frame.
export function ViewerWait({ photo, retry }: { photo?: Photo; retry?: () => void }) {
  const frame = useRef<HTMLDialogElement>(null)
  const [lost, lose] = useState<'print' | 'both'>()
  useLayoutEffect(() => {
    const dialog = frame.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const message = !photo
    ? '正在打开原幅'
    : lost === 'both'
      ? '照片暂时没有载入'
      : lost === 'print'
        ? '暂时只能看到缩略图'
        : '原幅工具暂时没有载入'
  return (
    <dialog
      ref={frame}
      className="viewer-wait"
      aria-label="查看照片"
      onCancel={(event) => {
        event.preventDefault()
        history.back()
      }}
    >
      {!photo || lost === 'both' ? (
        <Camera />
      ) : lost === 'print' ? (
        <Proof photo={photo} alt={photo.title} src={photo.thumb} onError={() => lose('both')} />
      ) : (
        <PrintDetail
          photo={photo}
          alt={photo.title}
          sizes="100vw"
          onError={() => lose(photo.src === photo.thumb ? 'both' : 'print')}
        />
      )}
      <p role="status">{message}</p>
      <div>
        <button onClick={() => history.back()}>返回</button>
        {retry ? (
          <button onClick={retry}>重试打开原幅</button>
        ) : (
          photo && <button onClick={() => location.reload()}>重新加载页面</button>
        )}
      </div>
    </dialog>
  )
}
