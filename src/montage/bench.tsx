import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Clapperboard, Download, Redo2, Undo2, X } from 'lucide-react'
import { dialogBack } from '../filmLab/dialogBack'
import { useLargePreview } from '../filmLab/useLargePreview'
import { videoSize } from '../filmLab/clip'

import { limit, type Shape } from './sequence'
import type { Takes, Take } from './takes'
import './workshop.css'

export type Desk<Frame extends { id: number }, Options> = {
  reel: Takes<Frame, Options>
  take?: Take<Frame, Options>
  film?: File
}
export type EditorProps<D> = { desk: D; prior: File | null; close: (file?: File) => void }
export const shapes = [
  ['wide', '横屏', '16:9'],
  ['tall', '竖屏', '9:16'],
  ['square', '方形', '1:1'],
] as const satisfies readonly (readonly [Shape, string, string])[]
type Pending = { label: string; percent?: number }

type Studio<F extends { id: number }, S> = EditorProps<Desk<F, S>> & {
  n: number
  take: () => Take<F, S>
  restore: (take: Take<F, S>) => void
  pause: () => void
  formats: string
  load: (files: File[], stop: AbortSignal, update: (index: number) => void) => Promise<void>
  make: (stop: AbortSignal, update: (percent: number) => void) => Promise<File>
  video?: boolean
  warning?: string
  caption?: string
  lost: boolean
}

// Both local film editors keep the same cancellation, focus, download and
// handoff contract. An edit never authorises uploading or publication.
export function useBench<F extends { id: number }, S>({
  desk,
  prior,
  close,
  n,
  take,
  restore,
  pause,
  formats,
  load,
  make,
  video = false,
  warning,
  caption,
  lost,
}: Studio<F, S>) {
  const name = video ? '拼接视频' : '照片成片'
  const unit = video ? '段' : '张'
  const { reel } = desk
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const run = useRef<AbortController | null>(null)
  const [job, report] = useState<Pending>()
  const [result, deliver] = useState<File | undefined>(desk.film)
  const [url, download] = useState<string>()
  const [note, hint] = useState('')
  const [confirm, ask] = useState(false)
  const [over, enter] = useState(false)
  const blocked = !!job || confirm
  const available =
    typeof VideoEncoder === 'function' &&
    typeof VideoFrame === 'function' &&
    typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function'
  const { undo, redo } = reel.labels
  const monitor = useLargePreview(dialog, reel, !!n && !blocked, { body: '.mt-work', button: '.mt-float' })

  useLayoutEffect(() => {
    const box = dialog.current!
    // State now owns this edit. Keeping a second snapshot here could pin
    // removed video files even after they leave the undo stack.
    desk.take = undefined
    desk.film = undefined
    box.showModal()
    return () => {
      run.current?.abort()
      run.current = null
      box.close()
    }
  }, [desk])
  useLayoutEffect(() => {
    if (!result) return
    const href = URL.createObjectURL(result)
    download(href)
    return () => URL.revokeObjectURL(href)
  }, [result])
  useLayoutEffect(() => {
    const group = dialog.current!
    const action = blocked ? '.mt-exit' : result ? '.mt-deliver' : n ? '.mt-clock button' : '.mt-open'
    if (
      !blocked &&
      group.contains(document.activeElement) &&
      document.activeElement !== group &&
      !document.activeElement?.matches(':disabled')
    )
      return
    group.querySelector<HTMLElement>(action)?.focus({ preventScroll: true })
  }, [blocked, result, !!n])

  function invalidate() {
    if (result) deliver(undefined)
    hint('')
  }
  function undoStep(back: boolean) {
    if (blocked || monitor.large || run.current) return
    const next = reel.step(take(), back)
    if (!next) return
    restore(next)
    invalidate()
  }
  function returnToStudio(movie?: File) {
    if (movie || prior) {
      reel.separate()
      desk.take = take()
      desk.film = result
    }
    close(movie)
  }
  function leave() {
    if (monitor.large) return monitor.dismiss()
    pause()
    if (job) {
      run.current?.abort()
      return
    }
    if (prior && result === prior) return returnToStudio()
    if (n || undo || redo) {
      ask(!confirm)
      return
    }
    close()
  }

  async function add(picked: File[]) {
    if (blocked || monitor.large || run.current || !picked.length) return
    if (n + picked.length > limit)
      return hint(
        n === limit
          ? '已选 8 ' + unit + '，请先移出一' + unit + '。'
          : '最多 8 ' + unit + '，还可以添加 ' + (limit - n) + ' ' + unit + '。请重新选择。',
      )
    const task = new AbortController()
    run.current = task
    pause()
    hint('')
    let index = 0
    try {
      await load(picked, task.signal, (at) => {
        index = at
        report({ label: (video ? '正在读取 ' : '正在显影 ') + index + ' / ' + picked.length })
      })
      if (run.current === task) invalidate()
    } catch (error) {
      if (run.current === task)
        hint(
          task.signal.aborted
            ? '已停止读取。'
            : '第 ' +
                index +
                ' ' +
                unit +
                '没能加入。' +
                (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
                  ? error.message.replace(/[。！]$/, '')
                  : video
                    ? '请尝试其他视频或照片'
                    : '请尝试其他照片') +
                (picked.length > 1 ? '。这次所选均未加入。' : '。'),
        )
    } finally {
      if (run.current === task) {
        run.current = null
        report(undefined)
      }
    }
  }

  async function render() {
    if (!n || blocked || warning || lost || run.current || document.hidden) return
    const task = new AbortController()
    run.current = task
    hint('')
    pause()
    const hidden = () => {
      if (document.hidden) task.abort('hidden')
    }
    const update = (percent: number) =>
      report({
        label: percent === 99 ? '正在核对成片…' : '正在生成 ' + percent + '%',
        percent,
      })
    update(0)
    document.addEventListener('visibilitychange', hidden)
    try {
      const file = await make(task.signal, update)
      task.signal.throwIfAborted()
      deliver(file)
    } catch (error) {
      if (run.current !== task) return
      if (task.signal.aborted)
        hint(
          task.signal.reason === 'hidden'
            ? '页面离开前台，已停止生成。可以直接重试。'
            : '已停止生成，取景和顺序都保留了。',
        )
      else
        hint(
          error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
            ? error.message
            : '没能生成短片。请检查网络或尝试小尺寸。',
        )
    } finally {
      document.removeEventListener('visibilitychange', hidden)
      if (run.current === task) {
        run.current = null
        report(undefined)
      }
    }
  }

  const choose = () => {
    pause()
    input.current?.click()
  }
  function panel(children: ReactNode) {
    return (
      <dialog
        ref={dialog}
        className={video ? 'montage splice' : 'montage'}
        data-wide={monitor.large || undefined}
        aria-label={name}
        data-empty={!n || undefined}
        onPointerDownCapture={(e) => {
          if (e.isPrimary) reel.separate()
        }}
        onKeyDownCapture={(e) => {
          const key = e.key.toLowerCase()
          if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
            e.stopPropagation()
            e.preventDefault()
            undoStep(key === 'z' && !e.shiftKey)
          } else if (!e.repeat) reel.separate()
        }}
        {...dialogBack(leave, () => returnToStudio())}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!blocked && !monitor.large) enter(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) enter(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          enter(false)
          void add(Array.from(e.dataTransfer.files))
        }}
        data-over={over || undefined}
      >
        <div className="mt-title">
          <Clapperboard aria-hidden />
          <h2>{name}</h2>
          <span>本机制作 · 静音循环</span>
          {(!!n || !!undo || !!redo) && (
            <div className="mt-revise">
              <button
                type="button"
                aria-label={'撤销' + (undo ?? '')}
                title={'撤销' + (undo ?? '') + '（Ctrl Z）'}
                disabled={!undo || blocked}
                onClick={() => undoStep(true)}
              >
                <Undo2 />
              </button>
              <button
                type="button"
                aria-label={'重做' + (redo ?? '')}
                title={'重做' + (redo ?? '') + '（Ctrl Shift Z）'}
                disabled={!redo || blocked}
                onClick={() => undoStep(false)}
              >
                <Redo2 />
              </button>
            </div>
          )}
          <button type="button" aria-label={'关闭' + name} disabled={!!job} onClick={leave}>
            <X />
          </button>
        </div>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept={formats}
          aria-label={video ? '选择本机视频和照片' : '选择本机照片'}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? [])
            e.currentTarget.value = ''
            void add(files)
          }}
        />
        {children}
        <div className="mt-foot">
          {confirm ? (
            <>
              <span role="status">
                {prior
                  ? '仍试播上一版。编排保留到更换、保存或关闭视频。'
                  : video
                    ? '退出会丢弃这次剪辑，原文件不受影响。'
                    : '退出会丢弃这次剪辑，原照片不受影响。'}
              </span>
              <button type="button" className="mt-exit" onClick={() => ask(false)}>
                继续编辑
              </button>
              <button type="button" className="adm-btn" onClick={() => returnToStudio()}>
                {prior ? '返回试播' : '丢弃并退出'}
              </button>
            </>
          ) : job ? (
            <>
              <span role="status">{job.label}</span>
              <progress max="100" value={job.percent} aria-label="短片制作进度" />
              <button type="button" className="mt-exit adm-btn" onClick={() => run.current?.abort()}>
                {job.percent === undefined ? '停止读取' : '停止生成'}
              </button>
            </>
          ) : (
            <>
              <span role="status" data-warning={!!note || !!warning || undefined}>
                {note ||
                  warning ||
                  (!available
                    ? '这里只能预览。请换个浏览器生成短片。'
                    : result
                      ? '已生成 ' + videoSize(result.size) + ' · 尚未上传'
                      : n
                        ? caption || '仅在本机生成，不会自动上传。'
                        : video
                          ? '支持 MP4、MOV、WebM 和照片'
                          : '支持 JPG、PNG、WebP 等')}
              </span>
              {result ? (
                <>
                  <a className="adm-btn" href={url} download={result.name}>
                    <Download />
                    下载成片
                  </a>
                  <button
                    type="button"
                    className="mt-deliver adm-btn adm-primary"
                    onClick={() => returnToStudio(result)}
                  >
                    <Check />
                    带回试播
                  </button>
                </>
              ) : (
                n > 0 && (
                  <button
                    type="button"
                    className="mt-create adm-btn adm-primary"
                    onClick={render}
                    disabled={!available || lost || !!warning}
                  >
                    <Clapperboard />
                    生成短片
                  </button>
                )
              )}
            </>
          )}
        </div>
      </dialog>
    )
  }

  return { panel, blocked, monitor, choose, invalidate, hint, job, add }
}
