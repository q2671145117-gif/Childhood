import { useLayoutEffect, useRef, useState } from 'react'
import { Check, Clapperboard, Download, Images, Redo2, Undo2, X } from 'lucide-react'
import { dialogBack } from '../filmLab/dialogBack'
import { useLargePreview } from '../filmLab/useLargePreview'
import { videoSize } from '../filmLab/clip'
import { abortable, deadline } from '../network'
import { dimensions, hold, limit, shift, start, type Focus, type Print, type Settings } from './sequence'
import { develop, formats, release } from './prints'
import { Stage } from './Stage'
import { Strip } from './Strip'
import { usePlayhead } from './usePlayhead'
import { Takes, type Take } from './takes'
import './workshop.css'

export type Desk = { reel: Takes; take?: Take; film?: File }
export const prepare = (): Desk => ({ reel: new Takes(release) })
type Props = { desk: Desk; prior: File | null; close: (file?: File) => void }
const looks = [
  ['halo', '全幅', '保留整张照片，四周铺开照片里的颜色。'],
  ['window', '满屏', '逐张拖动取景，慢慢推近或拉远。'],
  ['paper', '相纸', '一张张落在窗边，树影随风轻轻晃动。'],
  ['reel', '胶卷', '沿着齿孔逐格走片，竖屏时向上放映。'],
] as const
const shapes = [
  ['wide', '横屏', '16:9'],
  ['tall', '竖屏', '9:16'],
  ['square', '方形', '1:1'],
] as const
type Pending = { label: string; percent?: number }
export default function Workshop({ desk, prior, close }: Props) {
  const { reel } = desk
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const run = useRef<AbortController | null>(null)
  const [prints, set] = useState<Print[]>(desk.take?.prints ?? [])
  const [settings, change] = useState<Settings>(
    desk.take?.settings ?? { style: 'halo', shape: 'wide', seconds: 8, compact: false },
  )
  const [job, report] = useState<Pending>()
  const [result, deliver] = useState<File | undefined>(desk.film)
  const [url, download] = useState<string>()
  const [note, hint] = useState('')
  const [confirm, ask] = useState(false)
  const [over, enter] = useState(false)
  const view = usePlayhead(prints, settings, desk.take)
  const { seconds, shape, style, compact } = settings
  const { index } = view
  const blocked = !!job || confirm
  const n = prints.length
  const [w, h] = dimensions(shape, compact ? 540 : 720)
  const available =
    typeof VideoEncoder === 'function' &&
    typeof VideoFrame === 'function' &&
    typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function'
  const { undo, redo } = reel.labels
  const monitor = useLargePreview(dialog, reel, !!n && !blocked, { body: '.mt-work', button: '.mt-float' })

  useLayoutEffect(() => {
    const box = dialog.current!
    box.showModal()
    return () => {
      run.current?.abort()
      run.current = null
      box.close()
    }
  }, [])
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
  const take = () => ({ prints, settings, at: view.at.current, index })
  function undoStep(back: boolean) {
    if (blocked || monitor.large || run.current) return
    const next = reel.step(take(), back)
    if (!next) return
    view.seek(next.at, next.index)
    set(next.prints)
    change(next.settings)
    invalidate()
  }
  function adjust(patch: Partial<Settings>) {
    if (blocked || (Object.keys(patch) as (keyof Settings)[]).every((key) => patch[key] === settings[key]))
      return
    const label = patch.style ? '画面' : patch.shape ? '画幅' : patch.seconds ? '时长' : '尺寸'
    reel.remember(take(), label, patch.seconds ? 'time' : '')
    if (patch.seconds) view.seek((view.at.current * patch.seconds) / seconds)
    if (patch.style === 'window') view.show(index)
    change({ ...settings, ...patch })
    invalidate()
  }
  function refocus(i: number, focus: Focus) {
    if (blocked || !prints[i]) return
    const prior = prints[i].focus
    if (prior.x === focus.x && prior.y === focus.y && prior.zoom === focus.zoom) return
    reel.remember(take(), '取景', 'focus-' + i)
    set(prints.map((p, k) => (i === k ? { ...p, focus } : p)))
    invalidate()
  }
  function move(from: number, to: number) {
    if (blocked || from === to) return
    reel.remember(take(), '调序')
    set(shift(prints, from, to))
    view.show(to)
    invalidate()
  }
  function remove() {
    if (blocked) return
    reel.remember(take(), '移出')
    const remaining = prints.filter((_, i) => i !== index)
    set(remaining)
    view.show(hold(index, 0, Math.max(0, n - 2)), remaining.length)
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
    view.run(false)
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
          ? '已选 8 张，请先移出一张。'
          : '最多 8 张，还可以添加 ' + (limit - n) + ' 张。请重新选择。',
      )
    const task = new AbortController()
    run.current = task
    view.run(false)
    hint('')
    const batch: Print[] = []
    let index = 0
    try {
      for (const file of picked) {
        index++
        report({ label: '正在显影 ' + index + ' / ' + picked.length })
        const print = await develop(file, task.signal)
        batch.push(print)
        task.signal.throwIfAborted()
      }
      const list = prints.concat(batch)
      const duration = n ? Math.max(start(list.length), seconds) : Math.max(8, list.length * 3)
      if (n || undo || redo) reel.remember(take(), '添加')
      reel.imported(list)
      set(list)
      view.show(n, list.length, duration)
      invalidate()
      change({ ...settings, seconds: duration })
      if (!n) {
        view.seek(0)
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) view.run(true)
      }
    } catch (error) {
      batch.forEach(release)
      if (run.current === task)
        hint(
          task.signal.aborted
            ? '已停止读取。'
            : '第 ' +
                index +
                ' 张没能加入。' +
                (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
                  ? error.message.replace(/[。！]$/, '')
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
    if (!n || blocked || run.current || document.hidden) return
    const task = new AbortController()
    run.current = task
    hint('')
    view.run(false)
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
      const { compose } = await abortable(import('./output'), deadline(15000, task.signal))
      const file = await compose(prints, settings, task.signal, update)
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
    view.run(false)
    input.current?.click()
  }
  return (
    <dialog
      ref={dialog}
      className="montage"
      data-wide={monitor.large || undefined}
      aria-label="照片成片"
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
        <h2>照片成片</h2>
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
        <button type="button" aria-label="关闭照片成片" disabled={!!job} onClick={leave}>
          <X />
        </button>
      </div>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept={formats}
        aria-label="选择本机照片"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ''
          void add(files)
        }}
      />
      {!n ? (
        <div className="mt-start">
          <button className="mt-open" type="button" disabled={blocked} onClick={choose}>
            <span className="mt-sample" aria-hidden>
              <i />
              <i />
              <i>
                <b />
                <b />
              </i>
            </span>
            <strong>
              <Images />
              选择照片
            </strong>
            <span>一次选 1 到 8 张，也可以拖到这里</span>
          </button>
          <p>原照片只在本机处理。成片可以先下载，或带回背景视频试播。</p>
        </div>
      ) : (
        <div className="mt-work">
          <div className="mt-watch">
            <Stage
              prints={prints}
              settings={settings}
              frozen={blocked}
              control={view}
              refocus={refocus}
              large={monitor.large}
              toggle={monitor.toggle}
            />
          </div>
          <div className="mt-edit">
            <fieldset disabled={blocked}>
              <legend>画面</legend>
              <div className="mt-looks">
                {looks.map(([id, title]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={id === style}
                    onClick={() => adjust({ style: id })}
                  >
                    <i aria-hidden data-look={id} />
                    {title}
                  </button>
                ))}
              </div>
              <p>{looks.find(([id]) => id === style)?.[2]}</p>
            </fieldset>
            <fieldset disabled={blocked}>
              <legend>画幅</legend>
              <div className="mt-shapes">
                {shapes.map(([id, name, ratio]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={shape === id}
                    onClick={() => adjust({ shape: id })}
                  >
                    {name} <span>{ratio}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="mt-length">
              <span>
                总时长 <output>{seconds} 秒</output>
              </span>
              <input
                type="range"
                min={start(n)}
                max={30}
                step={1}
                aria-label="总时长"
                value={seconds}
                disabled={blocked}
                onChange={(e) => adjust({ seconds: e.currentTarget.valueAsNumber })}
              />
            </label>
            <label className="mt-quality">
              <input
                type="checkbox"
                checked={compact}
                disabled={blocked}
                onChange={(e) => adjust({ compact: e.target.checked })}
              />
              小尺寸{' '}
              <span>
                {w} × {h}
              </span>
            </label>
          </div>
          <Strip
            prints={prints}
            active={index}
            blocked={blocked}
            pick={choose}
            inspect={(i) => view.show(i)}
            move={move}
            remove={remove}
          />
        </div>
      )}
      <div className="mt-foot">
        {confirm ? (
          <>
            <span role="status">
              {prior
                ? '仍试播上一版。编排保留到更换、保存或关闭视频。'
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
            <span role="status" data-warning={!!note || undefined}>
              {note ||
                (!available
                  ? '当前浏览器只能预览，生成短片请用支持本机编码的浏览器。'
                  : result
                    ? '已生成 ' + videoSize(result.size) + ' · 尚未上传'
                    : n
                      ? '仅在本机生成，不会自动上传。'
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
                  disabled={!available || view.lost}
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
