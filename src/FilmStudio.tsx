import { deadline, abortable } from './network'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Clapperboard, Download, Film, RefreshCw, Repeat2, Scissors, Upload, X } from 'lucide-react'
import { cloud } from './cloud/environment'
import { filmChanged, localFilmDB, type FilmOptions } from './film'
import type { FilmChange, FilmState } from './cloud/film'
import { PhotoMovie, SpliceMovie, type Join } from './montage/Entry'
import { mixed, suggestsPhoto, videos } from './filmLab/formats'
import { useFormat } from './filmLab/useFormat'
import { checkReplacement } from './filmLab/selection'
import { dialogBack } from './filmLab/dialogBack'
import { useLargePreview } from './filmLab/useLargePreview'
import type { Framed } from './filmLab/framing'
import { Cut } from './filmLab/Cut'
import { Preview } from './filmLab/Preview'
import {
  canBlend,
  clock,
  findProfile,
  initialClip,
  markFrame,
  lengthOfClip,
  lighterProfile,
  videoSize,
  maxBytes,
  moveMark,
  videoFile,
  type Source,
  type Profile,
  type Clip,
} from './filmLab/clip'
import './filmStudio.css'

const modes = { home: '首页', rooms: '展厅', all: '首页与展厅' }
const defaults: FilmOptions = { mode: 'home', intensity: 50 }
const limits = 'MP4（H.264）或 WebM · 最长 30 秒 · 不超过 15 MB'

function estimate(file: Blob) {
  const traffic = Math.ceil((file.size * 100) / 1e6)
  return (
    `完整加载 100 次约传输 ${traffic} MB。` + (file.size > 2000000 ? '建议使用 2 MB 以内的无声短片。' : '')
  )
}

function fileSize({ size }: Blob) {
  return videoSize(size)
}

async function localStudio(expected?: string, change?: FilmChange) {
  const db = await localFilmDB()
  const tx = db.transaction(['draft', 'live'], 'readwrite')
  try {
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
  } catch (error) {
    // Some private windows reject Blob writes. Drain the failed
    // transaction too and keep the selected file available for download.
    try {
      tx.abort()
    } catch {
      // Already aborted.
    }
    await tx.done.catch(() => {})
    if (error instanceof DOMException && change instanceof File)
      throw Error('本机草稿未保存。请检查剩余空间，并在允许本地存储的普通窗口重试。')
    throw error
  } finally {
    db.close()
  }
}

function FilmEditor({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [state, setState] = useState<FilmState | null>(null)
  const [saved, setSaved] = useState<Blob | null>(null)
  const [localFile, setSelected] = useState<File | null>(null)
  // Mark only the exact files composed in this instance. An unrelated
  // selection with the same name cannot inherit the privacy notice.
  const composed = useRef(new WeakMap<File, 'photos' | 'clips'>())
  const join = useRef<Join>(null)
  const origin = localFile ? composed.current.get(localFile) : undefined
  // A refresh must not silently rebase an upload onto a newer private draft.
  // Switch just the monitor for inspection. The original and the cut stay
  // in memory, and neither the review nor the refresh performs a write.
  const [replacement, replace] = useState<'pending' | 'watch' | 'approved' | null>(null)
  const checking = replacement === 'watch'
  const selected = checking ? null : localFile
  const video = useRef<HTMLVideoElement>(null)
  const [retryUrl, setRetryUrl] = useState('')
  const rendering = useRef<AbortController | null>(null)
  const [source, setSource] = useState<Source | null>(null)
  const [output, setCopy] = useState<File | null>(null)
  const copy = checking ? null : output
  // Remember only immutable copies made in this dialog. A refreshed or
  // replaced draft can't inherit the previous clip's privacy assurance.
  const [silentCopies, setSilentCopies] = useState<string[]>([])
  const [baseProfile, setProfile] = useState<Profile | null>()
  const [clip, setClip] = useState<Clip | null>(null)
  const [framing, setFraming] = useState<Framed>()
  const profile = (clip && framing?.profile) || baseProfile
  const [smooth, setSmooth] = useState(false)
  const [compact, setCompact] = useState(false)
  const light = profile && clip ? lighterProfile(profile, lengthOfClip(clip, smooth)) : null
  const delivery = (compact && light) || profile
  const [review, setReview] = useState<{ clip: Clip; duration: number; from?: 'start' | 'seam' } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [options, setOptions] = useState(defaults)
  const [consent, setConsent] = useState(false)
  const [operation, setOperation] = useState<{ message: string; reading: boolean }>()
  const [incoming, setIncoming] = useState<File | null>(null)
  const busy = incoming ? '正在读取新视频…' : operation?.message
  const reading = !!incoming || !!operation?.reading
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const file = copy ?? selected ?? saved
  const composedFilm = !!selected && composed.current.has(selected)
  const sanitized =
    composedFilm || !!copy || (!selected && !!state?.draft && silentCopies.includes(state.draft))
  const current = source?.file === file ? source : null
  const editDuration = current?.duration ?? review?.duration
  const restriction =
    file && file.size > maxBytes
      ? '视频超过 15 MB。'
      : current && current.duration > 30
        ? '视频超过 30 秒。'
        : file?.type === 'video/quicktime'
          ? 'MOV 需要先转换格式。'
          : ''
  const format = useFormat(cloud && selected && current && !restriction ? (copy ?? selected) : null)
  const limit = restriction || format
  const ready = !!current && limit === ''
  const generating = progress !== null
  const locked = !!busy || generating
  const monitor = useLargePreview(dialog, file, !!current && !locked)
  const warning =
    !clip && limit ? limit + (error || (profile && !copy ? '请先用「本机剪辑」生成静音副本。' : '')) : ''
  const live = state?.live
  const changed =
    state?.draft !== live?.name || options.mode !== live?.mode || options.intensity !== live?.intensity

  async function update(change?: FilmChange) {
    if (request.current || rendering.current || checking || (change && !state)) return
    if (change && replacement === 'pending') return
    if (change instanceof File && (change !== file || !ready || clip)) return
    const task = new AbortController()
    request.current = task
    const signal = deadline(90000, task.signal)
    setOperation({
      reading: !change,
      message: !change
        ? '正在读取…'
        : change instanceof File
          ? cloud
            ? `正在上传并校验 ${fileSize(change)}…`
            : '正在保存草稿…'
          : '正在更新…',
    })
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
        preview = state?.draft === next.draft && saved ? saved : local.file
      }
      if (task.signal.aborted) return
      setState(next)
      setSilentCopies((known) => {
        const active = known.filter((name) => name === next.draft || name === next.live?.name)
        if (change instanceof File && (change === copy || composed.current.has(change)) && next.draft)
          active.push(next.draft)
        return active
      })
      setSaved(preview)
      if (!change && selected) {
        if (!next.draft) replace(null)
        else if (state?.draft !== next.draft || replacement) replace('pending')
        setNotice(
          state?.version !== next.version
            ? '其他页面已更新视频，本机选片与剪辑已保留。'
            : '已刷新，本机选片与剪辑已保留。',
        )
      } else {
        replace(null)
        setSelected(null)
        setFraming(undefined)
        setCopy(null)
        setReview(null)
        setSmooth(false)
        setClip(null)
        if (preview !== file) setSource(null)
        if (!(change instanceof File) && (change || state?.version !== next.version)) {
          setOptions(next.live ? { mode: next.live.mode, intensity: next.live.intensity } : defaults)
        }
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
        setOperation({ message: '正在读取私密预览…', reading: !change })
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
        setOperation(undefined)
      }
    }
  }

  // Escape cancels a read before it can exit the underlying cut. Don't
  // treat a write that may already have reached storage as cancellable.
  function cancelRead() {
    if (incoming) return setIncoming(null)
    if (!operation?.reading) return
    request.current?.abort()
    request.current = null
    setOperation(undefined)
    setNotice('已停止读取，可点「刷新视频」重试。')
  }

  useLayoutEffect(() => {
    const sheet = dialog.current!
    sheet.showModal()
    void update()
    return () => {
      request.current?.abort()
      request.current = null
      rendering.current?.abort()
      rendering.current = null
      sheet.close()
    }
  }, [])

  // A button can disappear after a file pick, save or cancellation. Keep
  // keyboard navigation in the sheet without moving an existing focus.
  useLayoutEffect(() => {
    const sheet = dialog.current!
    if (monitor.large) return
    if (reading || generating) {
      sheet.querySelector<HTMLButtonElement>('footer button')?.focus({ preventScroll: true })
      return
    }
    if (operation) return
    const active = document.activeElement
    if (active && active !== sheet && sheet.contains(active) && !active.matches(':disabled')) return
    if (file && !current && !error) return
    const target = state
      ? '.film-drop button, .film-transport:enabled, .film-meta button:enabled, footer button:enabled'
      : 'header button'
    sheet.querySelector<HTMLButtonElement>(target)?.focus({ preventScroll: true })
  }, [monitor.large, operation, reading, generating, current, file, error, state, checking, !!clip])

  useEffect(() => {
    // The footer stays in view on short screens. Bring a failed read or
    // save into the same viewport without moving keyboard focus.
    if (error) dialog.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
  }, [error])

  function pick(files: FileList | null) {
    if (!files?.length || locked || checking) return
    if (files.length > 1 || (!localFile && suggestsPhoto(files[0]))) {
      if (!localFile && join.current) return join.current.start(Array.from(files))
      return setError('当前选片已保留。请先点「取消选择」，再一起拖入视频和照片。')
    }
    choose(files[0])
  }
  function choose(newFile: File | null) {
    if ((locked && !incoming) || checking) return
    setIncoming(null)
    setNotice('')
    setConsent(false)
    const next = newFile && videoFile(newFile)
    if (newFile && !next)
      return setError('请选择 MP4、WebM 或 MOV 视频。' + (selected ? '当前选片未变。' : ''))
    setError('')
    if (next && selected && (current || clip || copy)) {
      video.current?.pause()
      setIncoming(next)
      return
    }
    select(next)
  }

  useLayoutEffect(() => {
    if (!incoming) return
    return checkReplacement(incoming, (issue) => {
      setIncoming(null)
      if (issue) setError(issue + '当前选片未变。')
      else select(incoming)
    })
  }, [incoming])

  function select(next: File | null) {
    setClip(null)
    setFraming(undefined)
    setCopy(null)
    setReview(null)
    setSmooth(false)
    setProfile(undefined)
    setCompact(false)
    setSource(null)
    setSelected(next)
    replace(next && replacement ? 'pending' : null)
    if (!next && replacement) setOptions(live ? { mode: live.mode, intensity: live.intensity } : defaults)
  }

  function inspectDraft(step: 'pending' | 'watch' | 'approved') {
    setError('')
    setNotice('')
    setConsent(false)
    setSource(null)
    replace(step)
    dialog.current?.querySelector('.adm-body')?.scrollTo(0, 0)
  }

  function returnToSource(trim: boolean) {
    setSource(null)
    setCopy(null)
    setClip(trim && review ? review.clip : null)
    if (!trim) {
      setFraming(undefined)
      setSmooth(false)
      setReview(null)
    }
    setError('')
    setNotice('')
  }

  // The source itself stays a File reference, including for large inputs.
  // A browser without WebCodecs can still submit an ordinary in-limit clip.
  useEffect(() => {
    if (!selected || current?.file !== selected) return
    const probe = new AbortController()
    void findProfile(current, probe.signal).then(
      (next) => {
        if (!probe.signal.aborted) setProfile(next)
      },
      () => {
        if (!probe.signal.aborted) setProfile(null)
      },
    )
    return () => probe.abort()
  }, [selected, current])

  function edit(next: Clip | null) {
    const player = video.current
    player?.pause()
    if (player && next && (player.currentTime < next.start || player.currentTime >= next.end))
      player.currentTime = next.start
    setError('')
    setNotice('')
    setSmooth(false)
    setReview(null)
    setFraming(undefined)
    setClip(next)
  }

  function mark(side: keyof Clip, seconds: number) {
    const player = video.current
    if (!clip || !player || !current || locked) return
    const next = moveMark(clip, side, seconds, current.duration)
    if (!canBlend(next)) setSmooth(false)
    player.pause()
    const time = markFrame(next, side)
    if (Math.abs(player.currentTime - time) > 0.001) player.currentTime = time
    setClip(next)
    setError('')
    setNotice('')
  }

  // A playback policy rejection isn't a decode error. The same element can
  // already be showing a different file when a manual play request settles.
  function playPreview() {
    const player = video.current
    if (!player || locked) return
    const url = player.src
    setRetryUrl('')
    void player.play().catch((e) => {
      if (
        e.name !== 'AbortError' &&
        player === video.current &&
        player.src === url &&
        player.paused &&
        !player.error
      )
        setRetryUrl(url)
    })
  }

  function watchSeam() {
    const player = video.current
    if (!player || locked || !current) return
    if (clip && smooth) return void render('seam')
    player.muted = true
    player.currentTime = Math.max(clip?.start ?? 0, (clip?.end ?? current.duration) - 1)
    playPreview()
  }

  async function render(from?: 'start' | 'seam') {
    const player = video.current
    if (request.current) return
    if (!player || !delivery || !clip || !selected || rendering.current || current?.file !== selected) return
    const task = new AbortController()
    rendering.current = task
    player.pause()
    const frame = player.closest('.film-frame') ?? player
    frame.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    setProgress(0)
    setError('')
    setNotice('')
    // Cover the lazy import and codec probe too. The renderer takes over
    // visibility handling once encoding starts.
    let interrupted = false
    const hide = () => {
      if (document.hidden) {
        interrupted = true
        task.abort()
      }
    }
    document.addEventListener('visibilitychange', hide)
    try {
      // The encoder lives in a separate chunk. Stop must work even if the
      // first request for that chunk is still waiting on a slow connection.
      const { renderClip } = await abortable(
        import('./filmLab/render').catch(() => {
          throw Error('未能加载剪辑工具，请检查网络后重试。原片与选段已保留。')
        }),
        deadline(15000, task.signal),
        '剪辑工具加载超时，请检查网络后重试。',
      )
      // Probe the smaller resolution on demand. An encoder may reject
      // one size even when it supports the original configuration.
      if (delivery === light) {
        const checked = await abortable(
          VideoEncoder.isConfigSupported(light.config),
          deadline(6000, task.signal),
        ).catch(() => null)
        if (!checked?.supported) throw Error('这台设备无法生成轻量副本，请选「清晰」后重试。')
      }
      document.removeEventListener('visibilitychange', hide)
      const result = await renderClip(
        player,
        clip,
        delivery,
        task.signal,
        setProgress,
        smooth,
        framing?.box,
        current,
      )
      if (task.signal.aborted) return
      setReview({ clip, duration: current.duration, from })
      setClip(null)
      setCopy(result)
      setSource(null)
    } catch (e) {
      if (rendering.current !== task) return
      if (interrupted) setError('切到后台已停止剪辑，请保持此页打开再试。')
      else if (task.signal.aborted) setNotice('已停止剪辑，原片未变。')
      else
        setError(
          e instanceof Error && /[\u3400-\u9fff]/.test(e.message)
            ? e.message
            : '未能生成副本，请换用其他浏览器或先在本机剪好。',
        )
    } finally {
      document.removeEventListener('visibilitychange', hide)
      if (rendering.current === task) {
        rendering.current = null
        setProgress(null)
      }
    }
  }

  function adjust(changes: Partial<FilmOptions>) {
    setConsent(false)
    setNotice('')
    setOptions({ ...options, ...changes })
  }

  const seamButton = (
    <button
      className="film-seam"
      type="button"
      title={smooth ? '生成静音副本，从最后一秒开始循环试看' : '从最后一秒开始，试看首尾衔接'}
      onClick={watchSeam}
      disabled={locked}
    >
      <Repeat2 /> {smooth ? '生成并看接缝' : '看接缝'}
    </button>
  )

  return (
    <dialog
      className="film-studio"
      data-large={monitor.large || undefined}
      ref={dialog}
      aria-label="背景视频"
      {...dialogBack(() => {
        if (monitor.large) monitor.dismiss()
        else if (reading) cancelRead()
        else if (rendering.current) rendering.current.abort()
        else if (clip) edit(null)
        else if (checking) inspectDraft('pending')
        else if (!busy) close()
      }, close)}
    >
      <header>
        <h2>背景视频</h2>
        <span>{cloud ? (live ? '已发布' : '未发布') : '本机演示'}</span>
        <button type="button" aria-label="刷新视频" disabled={locked || checking} onClick={() => update()}>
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
          accept={localFile ? videos : mixed}
          multiple={!localFile}
          aria-label="选择背景视频"
          onChange={(event) => {
            pick(event.target.files)
            event.target.value = ''
          }}
        />
        {state && (
          <div className="film-workspace">
            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                if (monitor.large || checking) return
                pick(event.dataTransfer.files)
              }}
            >
              {file ? (
                <Preview
                  file={file}
                  large={monitor.large}
                  resize={monitor.toggle}
                  mode={options.mode}
                  intensity={options.intensity}
                  video={video}
                  play={playPreview}
                  retry={!locked && current?.url === retryUrl}
                  local={!!selected && !!current}
                  previewBlend={
                    clip && smooth
                      ? () => {
                          if (monitor.large) monitor.dismiss()
                          void render('start')
                        }
                      : undefined
                  }
                  playFrom={copy ? review?.from : undefined}
                  clip={clip}
                  crop={clip && current?.file === selected ? framing?.box : undefined}
                  dimensions={current ?? undefined}
                  locked={locked}
                  mark={mark}
                  onLoad={setSource}
                  onError={(message) => {
                    if (monitor.large) monitor.dismiss()
                    rendering.current?.abort()
                    setClip(null)
                    setSource(null)
                    setConsent(false)
                    setError(message)
                  }}
                />
              ) : (
                <div className="film-frame film-drop">
                  <button
                    aria-describedby="film-drop-guide"
                    type="button"
                    disabled={!!busy}
                    onClick={() => input.current?.click()}
                  >
                    <Film aria-hidden />
                    <strong>选择背景视频</strong>
                  </button>
                  <span id="film-drop-guide">
                    {typeof VideoEncoder === 'function'
                      ? '可从长片选段，也可拖入视频和照片拼接'
                      : '也可将视频拖到这里'}
                  </span>
                </div>
              )}
              <div className="film-meta">
                {clip ? (
                  <>
                    {seamButton}
                    <span className="film-interval">
                      {clock(clip.start)} – {clock(clip.end)}
                    </span>
                  </>
                ) : (
                  <span>
                    {copy
                      ? '静音副本'
                      : selected
                        ? '本机试播'
                        : state.draft
                          ? state.draft === live?.name
                            ? '正在展示'
                            : '私密草稿'
                          : '静音循环播放'}
                    {file && ' · ' + fileSize(file)}
                  </span>
                )}
                {(!localFile || origin === 'photos') && (
                  <PhotoMovie
                    file={localFile}
                    visible={!checking && !clip && !copy}
                    disabled={locked}
                    pause={() => video.current?.pause()}
                    useFilm={(movie) => {
                      composed.current.set(movie, 'photos')
                      choose(movie)
                    }}
                  />
                )}
                {origin !== 'photos' && (
                  <SpliceMovie
                    file={origin === 'clips' ? localFile : null}
                    initial={!origin && localFile ? localFile : undefined}
                    handle={join}
                    visible={!checking && !clip && !copy && (!localFile || origin === 'clips' || !!current)}
                    disabled={locked}
                    pause={() => video.current?.pause()}
                    useFilm={(movie) => {
                      composed.current.set(movie, 'clips')
                      choose(movie)
                    }}
                  />
                )}
                {(copy || composedFilm) && current && (
                  <a download={(copy ?? selected)!.name} href={current.url}>
                    <Download /> {copy ? '下载副本' : '下载成片'}
                  </a>
                )}
                {file && !checking && (
                  <button type="button" disabled={locked} onClick={() => input.current?.click()}>
                    <Upload /> 更换视频
                  </button>
                )}
              </div>
              {format === null && !clip ? (
                <p role="status" className="adm-note">
                  正在本机核对视频格式…
                </p>
              ) : warning ? (
                <p role="alert">{warning}</p>
              ) : copy ? (
                <p aria-live="polite" className="film-verified">
                  {review && current ? (
                    <>
                      <span>已生成 {current.duration.toFixed(1)} 秒静音副本</span>
                      <button type="button" disabled={locked} onClick={() => returnToSource(false)}>
                        恢复原片
                      </button>
                      <button type="button" disabled={locked} onClick={watchSeam}>
                        <Repeat2 /> 看接缝
                      </button>
                    </>
                  ) : (
                    '静音副本已生成，请确认画面后再保存草稿。'
                  )}
                </p>
              ) : (
                !clip && !checking && <p className="adm-note">{limits}</p>
              )}
              {cloud && file && ready && !clip && !checking && <p className="adm-note">{estimate(file)}</p>}
            </div>
            {checking ? (
              <div className="film-options" role="status">
                <b>核对新草稿</b>
                <p>正在预览其他页面保存的视频。你的选片和剪辑仍在本机。</p>
                <p className="adm-note">
                  核对后会回到你的选片。只有再点「替换草稿」才会保存，新视频仍需单独发布。
                </p>
              </div>
            ) : clip && profile && editDuration ? (
              <Cut
                clip={clip}
                framing={framing}
                home={options.mode !== 'rooms'}
                onFraming={(choice) => {
                  setFraming(choice)
                  setError('')
                  setNotice('')
                }}
                source={current}
                video={video}
                duration={editDuration}
                profile={profile}
                light={light}
                compact={compact}
                onCompact={(value) => {
                  setError('')
                  setNotice('')
                  setCompact(value)
                }}
                smooth={smooth}
                onSmooth={(active) => {
                  video.current?.pause()
                  setError('')
                  setNotice('')
                  setSmooth(active)
                }}
                rendering={progress !== null}
                locked={!current || locked}
                mark={mark}
              />
            ) : (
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
                  {cloud && !selected && !sanitized && (
                    <p>直接上传会保留原声与拍摄信息，网页静音也无法隐藏。</p>
                  )}
                  {selected && !sanitized && current && profile === null && (
                    <p>此浏览器不支持生成副本。请在本机剪短、去掉声音与拍摄信息后选片。</p>
                  )}
                  {sanitized && <p>已去掉声音与拍摄信息，请核对画面中的人物与授权。</p>}
                </div>
              </div>
            )}
          </div>
        )}
        <div aria-live="polite" className="film-notice">
          {!warning && error ? <p role="alert">{error}</p> : busy || notice}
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
        {reading ? (
          <button key="cancel-read" type="button" className="adm-btn" onClick={cancelRead}>
            取消读取
          </button>
        ) : checking ? (
          <>
            <button type="button" onClick={() => inspectDraft('pending')}>
              暂不替换
            </button>
            <button
              type="button"
              className="adm-btn adm-primary"
              disabled={!ready}
              onClick={() => inspectDraft('approved')}
            >
              已核对，返回选片
            </button>
          </>
        ) : clip ? (
          progress !== null ? (
            <>
              <div className="film-progress">
                <p>
                  {progress >= 96
                    ? '正在核对副本…'
                    : smooth && progress >= 80
                      ? `正在叠合首尾 ${progress}%`
                      : `正在生成 ${progress}%`}
                </p>
                <progress max={100} value={progress} aria-label="生成进度" />
              </div>
              <button type="button" className="adm-btn" onClick={() => rendering.current?.abort()}>
                停止生成
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={!!busy} onClick={() => edit(null)}>
                返回原片
              </button>
              {seamButton}
              <button
                type="button"
                className="adm-btn adm-primary"
                disabled={!current || !!busy}
                onClick={() => render()}
              >
                生成静音副本
              </button>
            </>
          )
        ) : selected ? (
          <>
            <button type="button" className="film-cancel" disabled={!!busy} onClick={() => choose(null)}>
              取消选择
            </button>
            {!sanitized && ready && (
              <span id="film-original-note" className="film-original-note">
                直接{cloud ? '上传' : '保存'}会保留原声与拍摄信息。
              </span>
            )}
            {copy ? (
              <button
                type="button"
                className="adm-btn"
                disabled={!!busy}
                onClick={() => returnToSource(true)}
              >
                返回剪辑
              </button>
            ) : current && profile && current.duration >= 0.1 ? (
              <button
                type="button"
                className="adm-btn film-trim"
                disabled={!!busy}
                onClick={() => {
                  const player = video.current!
                  const opening = !player.paused && player.currentTime < 8
                  edit(initialClip(current.duration, opening ? 0 : player.currentTime))
                }}
              >
                <Scissors /> 本机剪辑
              </button>
            ) : null}
            {replacement === 'pending' ? (
              <button
                type="button"
                className="adm-btn adm-primary"
                disabled={!!busy || !saved}
                onClick={() => inspectDraft('watch')}
              >
                核对新草稿
              </button>
            ) : (
              <button
                type="button"
                className="adm-btn adm-primary"
                disabled={!!busy || !ready}
                aria-describedby={!sanitized && ready ? 'film-original-note' : undefined}
                onClick={() => update(copy ?? selected)}
              >
                {replacement === 'approved' ? '替换草稿' : cloud ? '上传为草稿' : '保存草稿'}
              </button>
            )}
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
