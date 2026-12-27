import { deadline } from './network'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Clapperboard, Film, Pause, Play, RefreshCw, Upload, VolumeX, X } from 'lucide-react'
import { cloud } from './cloud/environment'
import { filmChanged, localFilmDB, type FilmOptions } from './film'
import type { FilmChange, FilmState } from './cloud/film'
import './filmStudio.css'

const modes = { home: '首页', rooms: '展厅', all: '首页与展厅' }
const defaults: FilmOptions = { mode: 'home', intensity: 50 }
const limits = 'MP4（H.264）或 WebM · 最长 30 秒 · 不超过 15 MB'

function estimate(file: Blob) {
  const traffic = Math.ceil((file.size * 100) / 1e6)
  return `完整加载 100 次约传输 ${traffic} MB。建议使用 2 MB 以内的无声短片。`
}

function fileSize({ size }: Blob) {
  return size < 102400 ? Math.ceil(size / 1024) + ' KB' : (size / 1048576).toFixed(1) + ' MB'
}

async function localStudio(expected?: string, change?: FilmChange) {
  const db = await localFilmDB()
  try {
    const tx = db.transaction(['draft', 'live'], 'readwrite')
    const drafts = tx.objectStore('draft')
    const published = tx.objectStore('live')
    let { version, clip } = (await drafts.get('film')) ?? { version: 'empty', clip: null }
    let live = await published.get('film')
    if (change) {
      if (expected !== version) throw Error('视频已在其他页面更新，请刷新后重新核对。')
      version = crypto.randomUUID()
      if (change instanceof File) {
        clip = { name: version + (change.type === 'video/mp4' ? '.mp4' : '.webm'), file: change }
      } else if (change === 'discard') {
        clip = live ? { name: live.name, file: live.file } : null
      } else if (change === 'unpublish') {
        live = undefined
        await published.delete('film')
      } else {
        if (!clip) throw Error('请先选择视频。')
        live = { ...clip, ...change }
        await published.put(live, 'film')
      }
      await drafts.put({ version, clip }, 'film')
    }
    await tx.done
    return {
      state: {
        version,
        draft: clip?.name ?? null,
        live: live ? { name: live.name, mode: live.mode, intensity: live.intensity } : null,
      },
      file: clip?.file ?? null,
    }
  } finally {
    db.close()
  }
}

function Preview({
  file,
  mode,
  intensity,
  onLoad,
  onError,
}: {
  file: Blob
  mode: FilmOptions['mode']
  intensity: number
  onLoad: () => void
  onError: (message: string) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  useEffect(() => {
    const player = video.current!
    const url = URL.createObjectURL(file)
    player.muted = true
    player.src = url
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const pause = () => {
      if (motion.matches || document.hidden) player.pause()
    }
    document.addEventListener('visibilitychange', pause)
    motion.addEventListener('change', pause)
    return () => {
      document.removeEventListener('visibilitychange', pause)
      motion.removeEventListener('change', pause)
      player.pause()
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(url)
    }
  }, [file])

  return (
    <button
      type="button"
      className="film-frame"
      aria-label={playing ? '暂停预览' : '静音试播'}
      onClick={() => {
        const player = video.current!
        if (!duration) return
        if (player.paused) void player.play().catch(() => onError('无法播放，请更换视频。'))
        else player.pause()
      }}
    >
      <video
        muted
        playsInline
        loop
        preload="auto"
        ref={video}
        style={{ opacity: mode === 'rooms' ? 0.16 + intensity * 0.0024 : 0.55 + intensity * 0.0045 }}
        onLoadedMetadata={({ currentTarget: player }) => {
          setDuration(0)
          if (!player.videoWidth || !Number.isFinite(player.duration) || player.duration <= 0)
            onError('请选用有完整时长信息的视频。')
          else if (player.duration > 30) onError('视频超过 30 秒，请先剪短。')
        }}
        onLoadedData={({ currentTarget: player }) => {
          if (!player.videoWidth || !(player.duration > 0 && player.duration <= 30)) return
          setDuration(player.duration)
          onLoad()
          if (!document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches)
            void player.play().catch(() => {})
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => onError('浏览器无法播放这段视频，请更换文件或转为 H.264 MP4。')}
      />
      <span className="film-caption">
        {playing ? <Pause /> : <Play />}
        {duration > 0 ? duration.toFixed(1) + ' 秒' : '读取视频'}
        <VolumeX />
      </span>
    </button>
  )
}

function FilmEditor({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [state, setState] = useState<FilmState | null>(null)
  const [saved, setSaved] = useState<Blob | null>(null)
  const [selected, setSelected] = useState<File | null>(null)
  const [ready, setReady] = useState(false)
  const [options, setOptions] = useState(defaults)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const file = selected ?? saved
  const live = state?.live
  const changed =
    state?.draft !== live?.name || options.mode !== live?.mode || options.intensity !== live?.intensity

  async function update(change?: FilmChange) {
    if (request.current || (change && !state)) return
    const task = new AbortController()
    request.current = task
    const signal = deadline(90000, task.signal)
    setBusy(
      !change
        ? '正在读取…'
        : change instanceof File
          ? cloud
            ? `正在上传并校验 ${fileSize(change)}…`
            : '正在保存草稿…'
          : '正在更新…',
    )
    setError('')
    setNotice('')
    setConsent(false)
    try {
      let next: FilmState
      let preview: Blob | null = null
      if (cloud) {
        const api = await import('./cloud/film')
        next = change ? await api.changeFilm(state!, change, signal) : await api.readFilm(signal)
        if (next.draft) {
          // Re-check admin permission and metadata even on refresh, but keep
          // an already verified local copy of the same immutable object.
          if (next.draft === state?.draft && (change || ready || selected)) preview = saved
          else if (change instanceof File) preview = change
        }
      } else {
        const local = await localStudio(state?.version, change)
        next = local.state
        preview = change && state?.draft === next.draft ? saved : local.file
      }
      if (task.signal.aborted) return
      setState(next)
      setSelected(null)
      if (preview !== file) setReady(false)
      setSaved(preview)
      if (!(change instanceof File)) {
        setOptions(next.live ? { mode: next.live.mode, intensity: next.live.intensity } : defaults)
      }
      if (change) {
        if (change instanceof File) setNotice('草稿已保存，确认发布后生效。')
        else if (change === 'discard') setNotice('已放弃草稿。')
        else {
          filmChanged()
          setNotice(change === 'unpublish' ? '已撤回，网站恢复原有背景。' : '背景视频已发布。')
        }
      }
      if (cloud && next.draft && !preview) {
        setBusy('正在读取私密预览…')
        const api = await import('./cloud/film')
        const blob = await api.previewFilm(next.draft, signal)
        if (!task.signal.aborted) setSaved(blob)
      }
    } catch (e) {
      if (!task.signal.aborted)
        setError(
          e instanceof Error && /[\u3400-\u9fff]/.test(e.message)
            ? e.message
            : '操作未确认，请刷新核对视频。',
        )
    } finally {
      if (request.current === task) {
        request.current = null
        setBusy('')
      }
    }
  }

  useEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    void update()
    return () => {
      request.current?.abort()
      request.current = null
      sheet.close()
    }
  }, [])

  function choose(newFile: File | null) {
    if (busy) return
    setNotice('')
    setError('')
    setConsent(false)
    if (selected) {
      setReady(false)
      setSelected(null)
    }
    if (newFile && (!newFile.size || !['video/mp4', 'video/webm'].includes(newFile.type)))
      return setError('请选择 MP4 或 WebM 视频。')
    if (newFile && newFile.size > 15 * 1024 * 1024) return setError('视频超过 15 MB，请先压缩。')
    setReady(false)
    setSelected(newFile)
  }
  function adjust(changes: Partial<FilmOptions>) {
    setConsent(false)
    setNotice('')
    setOptions({ ...options, ...changes })
  }

  return (
    <dialog
      className="film-studio"
      ref={dialog}
      aria-label="背景视频"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <h2>背景视频</h2>
        <span>{cloud ? (live ? '已发布' : '未发布') : '本机演示'}</span>
        <button type="button" aria-label="刷新视频" disabled={!!busy} onClick={() => update()}>
          <RefreshCw />
        </button>
        <button type="button" aria-label="关闭" disabled={!!busy} onClick={close}>
          <X />
        </button>
      </header>
      <div className="adm-body">
        <input
          hidden
          ref={input}
          type="file"
          accept="video/mp4,video/webm,.mp4,.webm"
          aria-label="选择背景视频"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) choose(file)
          }}
        />
        {state && (
          <div className="film-workspace">
            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                const video = event.dataTransfer.files[0]
                if (video) choose(video)
              }}
            >
              {file ? (
                <Preview
                  file={file}
                  mode={options.mode}
                  intensity={options.intensity}
                  onLoad={() => setReady(true)}
                  onError={(message) => {
                    setReady(false)
                    setError(message)
                  }}
                />
              ) : (
                <button
                  className="film-frame film-drop"
                  aria-label="选择背景视频"
                  type="button"
                  disabled={!!busy}
                  onClick={() => input.current?.click()}
                >
                  <Film />
                  <strong>选择背景视频</strong>
                  <span>也可将视频拖到这里</span>
                </button>
              )}
              <div className="film-meta">
                <span>
                  {selected
                    ? '本机试播'
                    : state.draft
                      ? state.draft === live?.name
                        ? '正在展示'
                        : '私密草稿'
                      : '静音循环播放'}
                  {file && ' · ' + fileSize(file)}
                </span>
                {file && (
                  <button type="button" disabled={!!busy} onClick={() => input.current?.click()}>
                    <Upload /> 更换视频
                  </button>
                )}
              </div>
              <p className="adm-note">{limits}</p>
              {cloud && file && <p className="adm-note">{estimate(file)}</p>}
            </div>
            <div className="film-options">
              <div>
                <b>展示位置</b>
                <div className="film-modes" role="group" aria-label="展示位置">
                  {(Object.keys(modes) as FilmOptions['mode'][]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!!busy}
                      aria-pressed={mode === options.mode}
                      onClick={() => adjust({ mode })}
                    >
                      {modes[mode]}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <b>画面强度</b>
                <output>{options.intensity}%</output>
                <input
                  type="range"
                  aria-label="画面强度"
                  min={0}
                  max={100}
                  disabled={!!busy}
                  value={options.intensity}
                  onChange={(event) => adjust({ intensity: event.target.valueAsNumber })}
                />
                <span>轻柔</span>
                <span>明亮</span>
              </label>
              <div className="adm-note">
                {!cloud && <p>仅存于当前浏览器，请勿上传真实儿童资料。</p>}
                {live && state.draft !== live.name && <p>新草稿发布前，访客仍看到原视频。</p>}
                {cloud && <p>网页静音播放，访客仍能获取文件中的原声与拍摄信息。</p>}
              </div>
            </div>
          </div>
        )}
        <div aria-live="polite" className="film-notice">
          {error ? <p role="alert">{error}</p> : busy || notice}
          {error && !state && cloud && (
            <a
              target="_blank"
              rel="noreferrer"
              href="https://github.com/q2671145117-gif/Childhood/blob/main/docs/film.md"
            >
              查看背景视频配置步骤
            </a>
          )}
        </div>
      </div>
      <footer>
        {selected ? (
          <>
            <button type="button" className="adm-btn" disabled={!!busy} onClick={() => choose(null)}>
              取消选择
            </button>
            <button
              type="button"
              className="adm-btn adm-primary"
              disabled={!!busy || !ready}
              onClick={() => update(selected)}
            >
              {cloud ? '上传为草稿' : '保存草稿'}
            </button>
          </>
        ) : (
          <>
            {live && (
              <button type="button" disabled={!!busy} onClick={() => update('unpublish')}>
                撤回发布
              </button>
            )}
            {state?.draft && state.draft !== live?.name && (
              <button type="button" disabled={!!busy} onClick={() => update('discard')}>
                放弃草稿
              </button>
            )}
            {state?.draft && changed && (
              <>
                <label className="adm-inline">
                  <input
                    type="checkbox"
                    checked={consent}
                    disabled={!!busy || !ready}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  {cloud ? '已核对视频及公开授权' : '确认在本机展示'}
                </label>
                <button
                  type="button"
                  className="adm-btn adm-primary"
                  disabled={!!busy || !ready || !consent}
                  onClick={() => update(options)}
                >
                  发布背景
                </button>
              </>
            )}
            {(!state?.draft || !changed) && (
              <button type="button" className="adm-btn film-done" disabled={!!busy} onClick={close}>
                完成
              </button>
            )}
          </>
        )}
      </footer>
    </dialog>
  )
}

export default function FilmStudio({ disabled }: { disabled: boolean }) {
  const [host, setHost] = useState<Element | null>(null)
  return (
    <>
      <button type="button" disabled={disabled} onClick={(e) => setHost(e.currentTarget.closest('.admin'))}>
        <Clapperboard /> 背景视频
      </button>
      {host && createPortal(<FilmEditor close={() => setHost(null)} />, host)}
    </>
  )
}
