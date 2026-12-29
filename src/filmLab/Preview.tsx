import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  Maximize2,
  Minimize2,
  Columns2,
  Maximize,
  Monitor,
  Pause,
  Play,
  Smartphone,
  VolumeX,
} from 'lucide-react'
import { Title } from '../Marks'
import { followCamera, matte, tint } from './monitor'
import { sceneStyle } from '../scene'
import type { Camera } from './framing'
import type { FilmOptions } from '../film'
import { clock, type Clip, type Source } from './clip'
import { frameIssue, readError, readTimeout } from './selection'
import { PhoneScreen } from './PhoneScreen'
import { Audition, Backdrop, screenFor, type Look } from './Backdrop'
import { Handles, Strip } from './Strip'

const StillTitle = memo(Title)
const views = [
  { id: 'full', label: '原幅', Icon: Maximize },
  { id: 'landscape', label: '电脑', ratio: '16:9', Icon: Monitor },
  { id: 'portrait', label: '手机', ratio: '9:16', Icon: Smartphone },
  { id: 'twin', label: '双屏', Icon: Columns2 },
] as const

type PreviewProps = FilmOptions & {
  file: Blob
  large: boolean
  resize: () => void
  video: RefObject<HTMLVideoElement | null>
  play: () => void
  retry: boolean
  local: boolean
  playFrom?: 'start' | 'seam'
  previewBlend?: () => void
  clip: Clip | null
  crop?: Camera
  dimensions?: Pick<Source, 'width' | 'height'>
  locked: boolean
  mark: (side: keyof Clip, seconds: number) => void
  onLoad: (info: Source) => void
  onError: (message: string) => void
}

export function Preview({
  file,
  large,
  resize,
  video,
  play,
  retry,
  local,
  playFrom,
  previewBlend,
  clip,
  crop,
  dimensions,
  locked,
  mark,
  mode,
  intensity,
  onLoad,
  onError,
}: PreviewProps) {
  const [view, setView] = useState<(typeof views)[number]['id']>('landscape')
  const [fallback, inform] = useState(false)
  const single = useCallback(() => {
    setView('portrait')
    inform(true)
  }, [])
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const frame = useRef(0)
  const loading = useRef(0)
  const pendingSeam = useRef(false)
  const scrub = useRef<HTMLInputElement>(null)
  const editing = !!clip
  useEffect(() => {
    // Returning from a rendered copy remounts the scrubber only after
    // the original file has loaded, a render later than the cut itself.
    if (editing && local && !locked) scrub.current?.focus({ preventScroll: true })
  }, [editing, local, locked])
  const [choice, visit] = useState<Look>()
  const scene = screenFor(mode, choice)
  const home = scene === 'cover'
  const gate = useRef<HTMLDivElement>(null)
  const projected = home && view !== 'full'
  useLayoutEffect(() => {
    const screen = gate.current
    if (projected && screen?.parentElement && video.current) return tint(screen, video.current, crop, clip)
  }, [video, projected, crop, clip])
  useLayoutEffect(() => {
    if (video.current && dimensions && crop?.to && clip)
      return followCamera(video.current, dimensions, crop, clip)
  }, [video, dimensions, crop, clip])
  const sensor =
    crop && dimensions
      ? sceneStyle({
          '--film-w': dimensions.width,
          '--film-h': dimensions.height,
          '--crop-w': crop.width,
          '--crop-h': crop.height,
          '--crop-x': crop.x + crop.width / 2,
          '--crop-y': crop.y + crop.height / 2,
          '--matte': matte(crop, dimensions),
        })
      : undefined
  const density = home
    ? 0.55 + intensity * 0.0045
    : (0.16 + intensity * 0.0024) * (scene === 'wall' ? 0.55 : 1)

  // Change the Blob URL before paint so a re-selection cannot briefly
  // show the old picture next to the new file's information.
  useLayoutEffect(() => {
    const player = video.current!
    const url = URL.createObjectURL(file)
    setDuration(0)
    setPlaying(false)
    setTime(0)
    player.defaultMuted = player.muted = true
    player.disableRemotePlayback = player.disablePictureInPicture = true
    player.src = url
    // Some mobile decoders can stall without reporting a media error.
    // Never enable a draft action until the first frame has arrived.
    loading.current = window.setTimeout(() => {
      player.removeAttribute('src')
      player.load()
      setDuration(-1)
      onError(readTimeout)
    }, 20000)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const pause = () => {
      if (motion.matches || document.hidden) {
        pendingSeam.current = false
        player.pause()
      }
    }
    document.addEventListener('visibilitychange', pause)
    motion.addEventListener('change', pause)
    return () => {
      pendingSeam.current = false
      clearTimeout(loading.current)
      document.removeEventListener('visibilitychange', pause)
      motion.removeEventListener('change', pause)
      player.pause()
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(url)
    }
  }, [file, video])

  useEffect(() => {
    const player = video.current!
    if (!playing) return
    function tick() {
      if (player.paused) return
      if (clip && !locked && player.currentTime >= clip.end) player.currentTime = clip.start
      setTime(Math.round(player.currentTime * 10) / 10)
      frame.current = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame.current)
  }, [video, playing, clip, locked])

  function toggle() {
    const player = video.current!
    pendingSeam.current = false
    if (!player.paused) return player.pause()
    if (previewBlend) return previewBlend()
    if (clip && (player.currentTime < clip.start || player.currentTime >= clip.end))
      player.currentTime = clip.start
    play()
  }

  const title =
    duration <= 0 || view === 'full' ? null : home ? (
      <div className="film-title" aria-hidden>
        <StillTitle />
      </div>
    ) : (
      <Backdrop wall={scene === 'wall'} />
    )
  return (
    <div className="film-monitor" data-view={view} data-scene={view === 'full' ? undefined : scene}>
      <div role="group" className="film-views" aria-label="取景预览">
        {views.map(({ id, label, Icon, ...rest }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              inform(false)
              setView(id)
            }}
            aria-pressed={view === id}
          >
            <Icon aria-hidden />
            {label}
            {'ratio' in rest && <small>{rest.ratio}</small>}
          </button>
        ))}
        <button
          className="film-size"
          type="button"
          disabled={!large && (locked || duration <= 0)}
          title={large ? '返回编辑' : '放大预览'}
          aria-label={large ? '返回编辑' : '放大预览'}
          aria-expanded={large}
          onClick={resize}
        >
          {large ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
          <span>{large ? '返回编辑' : '放大'}</span>
        </button>
      </div>
      {fallback && (
        <p className="adm-note" role="status">
          双屏暂不可用，已切换到手机预览。
        </p>
      )}
      {retry && duration > 0 && (
        <p className="adm-note" role="status">
          暂时无法试播，请点画面重试。
        </p>
      )}
      <div className="film-frame">
        <div className="film-screens">
          <div className="film-window" data-paper={(!home && view !== 'full') || undefined}>
            <div className="film-gate" ref={gate} style={sensor} data-cropped={sensor ? '' : undefined}>
              <video
                muted
                playsInline
                disablePictureInPicture
                loop={!clip}
                preload="auto"
                ref={video}
                style={{ opacity: view === 'full' ? 1 : density }}
                onLoadedData={({ currentTarget: player }) => {
                  clearTimeout(loading.current)
                  const { videoWidth: width, videoHeight: height, duration } = player
                  const issue = frameIssue(player)
                  if (issue) {
                    setDuration(-1)
                    return onError(issue)
                  }
                  setDuration(duration)
                  onLoad({ file, width, height, duration, url: player.src })
                  if (clip) {
                    player.currentTime = clip.start
                    return
                  }
                  // On WebKit, starting playback during the first seek can
                  // return the copy to zero instead of showing its final second.
                  if (playFrom === 'seam' && duration > 1) {
                    pendingSeam.current = !document.hidden
                    player.currentTime = duration - 1
                    return
                  }
                  if (
                    !document.hidden &&
                    (playFrom || !matchMedia('(prefers-reduced-motion: reduce)').matches)
                  )
                    void player.play().catch(() => {})
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onSeeking={({ currentTarget }) => setTime(currentTarget.currentTime)}
                onSeeked={({ currentTarget: player }) => {
                  setTime(player.currentTime)
                  if (!pendingSeam.current || player.seeking) return
                  pendingSeam.current = false
                  if (!document.hidden) void player.play().catch(() => {})
                }}
                onEnded={({ currentTarget }) => {
                  if (clip && !locked && !document.hidden) {
                    currentTarget.currentTime = clip.start
                    void currentTarget.play().catch(() => {})
                  }
                }}
                onError={() => {
                  pendingSeam.current = false
                  clearTimeout(loading.current)
                  setPlaying(false)
                  setDuration(-1)
                  onError(readError)
                }}
              />
            </div>
            {title}
          </div>
          {view === 'twin' && duration > 0 && (
            <PhoneScreen
              source={video}
              crop={crop}
              clip={clip}
              home={home}
              density={density}
              unavailable={single}
            >
              {title}
            </PhoneScreen>
          )}
        </div>
        <button
          type="button"
          className="film-transport"
          disabled={locked || duration <= 0}
          aria-label={playing ? '暂停预览' : previewBlend ? '生成并试看' : '静音试播'}
          onClick={toggle}
          aria-describedby="film-clock"
        />
        <span id="film-clock" className="film-caption" role="timer">
          {playing ? <Pause /> : <Play />}
          {previewBlend && !locked
            ? clock(time) + ' · 生成并试看'
            : duration > 0
              ? clock(time) + ' / ' + clock(duration)
              : duration < 0
                ? '读取失败'
                : '读取视频'}
          <VolumeX />
        </span>
        {duration > 0 && mode !== 'home' && view !== 'full' && (
          <Audition mode={mode} look={scene} change={visit} />
        )}
      </div>
      {(local || large) && duration > 0 && (
        <div className={clip ? 'film-scrub film-timeline' : 'film-scrub'}>
          <div className="film-lab-track" aria-hidden>
            {clip && (
              <>
                <Strip file={file} video={video} locked={locked} />
                <span
                  style={{
                    left: (clip.start / duration) * 100 + '%',
                    width: ((clip.end - clip.start) / duration) * 100 + '%',
                  }}
                />
              </>
            )}
            <i style={{ left: Math.min(1, time / duration) * 100 + '%' }} />
          </div>
          <input
            ref={scrub}
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={time}
            aria-label="预览位置"
            aria-valuetext={time.toFixed(1) + ' 秒，共 ' + duration.toFixed(1) + ' 秒'}
            disabled={locked}
            onChange={(e) => {
              const player = video.current!
              pendingSeam.current = false
              player.pause()
              player.currentTime = Math.min(e.target.valueAsNumber, duration - 0.001)
              setTime(player.currentTime)
            }}
          />
          {clip && <Handles clip={clip} duration={duration} locked={locked} mark={mark} />}
        </div>
      )}
    </div>
  )
}
