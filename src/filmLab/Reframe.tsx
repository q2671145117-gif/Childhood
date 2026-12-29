import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { Focus, Minus, Plus, Play, Repeat2, RotateCcw, Scan, X } from 'lucide-react'
import { filmGate } from '../projection'
import { sceneStyle } from '../scene'
import { findProfile, markFrame, type Clip, type Source } from './clip'
import { usePan } from './usePan'
import ShotCheck, { playShot } from './ShotCheck'
import { cameraAt, turnTime, centerOn, type Bounds, type Framing, type Framed, type Size } from './framing'
import './reframe.css'

const formats = [
  ['native', '原比例', '原'],
  ['wide', '横幅', '16 : 9'],
  ['square', '方幅', '1 : 1'],
  ['tall', '竖幅', '9 : 16'],
] as const
type Props = {
  source: Source
  clip: Clip
  player: HTMLVideoElement
  home: boolean
  previous?: Framed
  cancel: () => void
  save: (next?: Framed) => void
}

type Point = { x: number; y: number }

function distance([a, b]: Point[], { width, height }: Source) {
  return Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
}
const scale = (n: number) => Math.max(1, Math.min(2.5, Math.round(n * 100) / 100))

const screens = [
  { width: 512, height: 288 },
  { width: 162, height: 288 },
]

// The home projector may fit the whole picture inside a matte. Otherwise
// each screen crops from the centre. Use exactly the same rectangle for
// the swatches and the optional intersection on the moving viewfinder.
function placement({ width: w, height: h }: Size, box: Bounds, home: boolean) {
  const matte = home ? filmGate(w, h, box.width / box.height) : undefined
  const f = Math.max(w / box.width, h / box.height)
  const width = matte ? matte.width * w : f * box.width
  const height = matte ? matte.height * h : f * box.height
  return { matte, width, height, visibleX: Math.min(1, w / width), visibleY: Math.min(1, h / height) }
}

function CommonArea({ box, home }: { box: Bounds; home: boolean }) {
  const [desk, phone] = screens.map((size) => placement(size, box, home))
  const width = Math.min(desk.visibleX, phone.visibleX)
  const height = Math.min(desk.visibleY, phone.visibleY)
  return (
    <span className="frame-overlap">
      <span style={{ width: width * 100 + '%', height: height * 100 + '%' }} />
    </span>
  )
}

// Draw from one bounded, paused frame. No additional decoders, URLs, image
// extraction or network requests while dragging, zooming or rotating.
function monitor(
  on: HTMLCanvasElement,
  snapshot: HTMLCanvasElement,
  source: Source,
  box: Bounds,
  home: boolean,
) {
  const ctx = on.getContext('2d')
  if (!ctx) throw Error()
  const { width: w, height: h } = on
  const { matte, width, height } = placement(on, box, home)
  const x = matte?.tall ? 0.69 : 0.5
  const y = matte && !matte.tall ? 0.588 : 0.5
  ctx.fillStyle = '#1a2220'
  ctx.fillRect(0, 0, w, h)
  if (matte) {
    ctx.fillStyle = '#846542'
    ctx.fillRect(0, 0, w, h)
    const glow = ctx.createRadialGradient(w * x, h * y, 0, w * x, h * y, Math.max(w, h) * 0.76)
    glow.addColorStop(0, '#ffde93')
    glow.addColorStop(1, '#142431')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1e1e17'
    ctx.fillRect(w * x - width / 2 - 4, h * y - height / 2 - 4, width + 8, height + 8)
  }
  const sx = snapshot.width / source.width,
    sy = snapshot.height / source.height
  ctx.drawImage(
    snapshot,
    box.x * sx,
    box.y * sy,
    box.width * sx,
    box.height * sy,
    w * x - width / 2,
    h * y - height / 2,
    width,
    height,
  )
}

export default function Reframe({ source, player, clip, home, previous, cancel, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const snapshot = useRef<HTMLCanvasElement>(null)
  const desktop = useRef<HTMLCanvasElement>(null)
  const pocket = useRef<HTMLCanvasElement>(null)
  const { aim, side, adjust, first, head, tail, camera, box, shift, restore, roundTrip, loop } = usePan(
    source,
    previous,
  )
  const [take, inspect] = useState<number | null>(null)
  const [common, setCommon] = useState(false)
  const checking = take !== null
  const guides = useRef<HTMLSpanElement>(null)
  const watch = useRef<HTMLButtonElement>(null)
  const [ready, show] = useState(false)
  const [busy, lock] = useState(false)
  const [issue, warn] = useState('')
  const job = useRef<AbortController | null>(null)
  const hands = useRef(new Map<number, Point>())
  const start = useRef<{ aim: Framing; anchor: Point; distance: number } | null>(null)
  const { width: w, height: h } = source
  const untouched = box.width === w && box.height === h
  const focus = centerOn(source, aim)
  const percent = (u: number) => Number((u * 100).toFixed(3)) + '%'
  function check() {
    hands.current.clear()
    start.current = null
    warn('')
    inspect(player.currentTime)
    player.currentTime = clip.start
    if (player.paused) playShot(player)
  }
  function finish() {
    if (take === null) return
    player.pause()
    inspect(null)
    player.currentTime = take
    requestAnimationFrame(() => watch.current?.focus({ preventScroll: true }))
  }
  function drawShot() {
    const copy = snapshot.current!
    const ctx = copy.getContext('2d', { alpha: false })
    if (!ctx || !player.videoWidth || player.src !== source.url) throw Error()
    const moving = cameraAt(camera, clip, player.currentTime)
    ctx.drawImage(player, 0, 0, copy.width, copy.height)
    guides.current!.style.translate =
      percent((moving.x - box.x) / box.width) + ' ' + percent((moving.y - box.y) / box.height)
    for (const display of [desktop.current!, pocket.current!]) monitor(display, copy, source, moving, home)
  }
  function adjustTo(next: Framing) {
    if (job.current) return
    adjust(next)
    if (ready) warn('')
  }
  function zoom(value: number) {
    adjustTo({ ...focus, zoom: scale(value) })
  }

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    player.pause()
    const copy = snapshot.current!
    const others = [desktop.current!, pocket.current!]
    others.forEach((canvas, i) => {
      canvas.width = screens[i].width
      canvas.height = screens[i].height
    })
    const fail = () => {
      show(false)
      warn('读不到这一帧，请返回剪辑，移动预览位置再试。')
    }
    const grab = () => {
      if (el.hasAttribute('data-checking') || player.seeking || player.readyState < 2) return
      if (player.src !== source.url || player.videoWidth !== w || player.videoHeight !== h) return fail()
      const f = Math.min(1, 1600 / Math.max(w, h))
      try {
        copy.width = Math.round(w * f)
        copy.height = Math.round(h * f)
        const ctx = copy.getContext('2d', { alpha: false })
        if (!ctx) return fail()
        ctx.drawImage(player, 0, 0, copy.width, copy.height)
        show(true)
        warn('')
      } catch {
        fail()
      }
    }
    let timer = 0
    const expectFrame = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (player.seeking || player.readyState < 2) fail()
      }, 6000)
    }
    player.addEventListener('seeking', expectFrame)
    expectFrame()
    let update = 0
    const settle = () => {
      cancelAnimationFrame(update)
      update = requestAnimationFrame(() => {
        update = requestAnimationFrame(grab)
      })
    }
    player.addEventListener('seeked', settle)
    player.addEventListener('loadeddata', settle)
    player.addEventListener('error', fail)
    for (const canvas of [copy, ...others]) canvas.addEventListener('contextlost', fail)
    settle()
    return () => {
      cancelAnimationFrame(update)
      clearTimeout(timer)
      job.current?.abort()
      player.pause()
      player.removeEventListener('seeking', expectFrame)
      player.removeEventListener('seeked', settle)
      player.removeEventListener('loadeddata', settle)
      player.removeEventListener('error', fail)
      for (const canvas of [copy, ...others]) {
        canvas.removeEventListener('contextlost', fail)
        canvas.width = canvas.height = 0
      }
      el.close()
    }
  }, [source, player, w, h])
  useLayoutEffect(() => {
    hands.current.clear()
    start.current = null
    if (side === 'still') return
    const mark = side === 'end' && roundTrip ? turnTime(clip) : markFrame(clip, side)
    if (Math.abs(player.currentTime - mark) < 0.001 && !player.seeking) return
    show(false)
    warn('')
    player.currentTime = mark
  }, [player, clip.start, clip.end, side, roundTrip])
  useLayoutEffect(() => {
    if (checking || !ready) return
    guides.current!.style.removeProperty('translate')
    try {
      for (const display of [desktop.current!, pocket.current!])
        monitor(display, snapshot.current!, source, box, home)
    } catch {
      show(false)
      warn('这台设备无法预览，请返回剪辑。')
    }
  }, [ready, source, aim, home, checking])

  async function confirm() {
    if (job.current || !ready) return
    player.pause()
    if (untouched) return save()
    const probe = new AbortController()
    job.current = probe
    lock(true)
    warn('')
    const profile = await findProfile(box, probe.signal).catch(() => null)
    if (probe.signal.aborted) return
    job.current = null
    lock(false)
    if (profile) save({ aim: first, box: camera, profile })
    else warn('当前设备无法输出这个尺寸，请换一种比例或缩放大小。')
  }

  function at(e: PointerEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.x) / r.width, y: (e.clientY - r.y) / r.height }
  }
  function begin(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || hands.current.size >= 2 || !ready || busy) return
    const pt = at(e)
    e.currentTarget.setPointerCapture(e.pointerId)
    hands.current.set(e.pointerId, pt)
    if (hands.current.size === 2) {
      const a = [...hands.current.values()]
      start.current = {
        aim: focus,
        anchor: { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 },
        distance: Math.max(1, distance(a, source)),
      }
      return
    }
    const inside =
      pt.x * w >= box.x &&
      pt.x * w <= box.x + box.width &&
      pt.y * h >= box.y &&
      pt.y * h <= box.y + box.height
    const next = inside ? focus : centerOn(source, { ...focus, cx: pt.x, cy: pt.y })
    start.current = { aim: next, anchor: pt, distance: 0 }
    if (!inside) adjustTo(next)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const grip = start.current
    if (!grip || !hands.current.has(e.pointerId)) return
    const p = at(e)
    hands.current.set(e.pointerId, p)
    const a = [...hands.current.values()]
    const mid = a.length === 2 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } : p
    adjustTo({
      ...grip.aim,
      cx: grip.aim.cx + mid.x - grip.anchor.x,
      cy: grip.aim.cy + mid.y - grip.anchor.y,
      zoom:
        grip.distance && a.length === 2
          ? scale((grip.aim.zoom * distance(a, source)) / grip.distance)
          : grip.aim.zoom,
    })
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    if (!hands.current.delete(e.pointerId)) return
    const finger = [...hands.current.values()][0]
    start.current = finger ? { aim: focus, anchor: finger, distance: 0 } : null
  }
  function keys(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    const stride = e.shiftKey ? 10 : 1
    const x = (Math.max(1, Math.round(w * 0.008)) * stride) / w,
      y = (Math.max(1, Math.round(h * 0.008)) * stride) / h
    if (e.key === 'Home') adjustTo({ ...aim, cx: 0.5, cy: 0.5 })
    else if (e.key === '+' || e.key === '=') zoom(aim.zoom + 0.05)
    else if (e.key === '-') zoom(aim.zoom - 0.05)
    else if (e.key === 'ArrowLeft') adjustTo({ ...focus, cx: focus.cx - x })
    else if (e.key === 'ArrowRight') adjustTo({ ...focus, cx: focus.cx + x })
    else if (e.key === 'ArrowUp') adjustTo({ ...focus, cy: focus.cy - y })
    else if (e.key === 'ArrowDown') adjustTo({ ...focus, cy: focus.cy + y })
    else return
    e.preventDefault()
  }
  return (
    <dialog
      ref={dialog}
      className="frame-room"
      data-checking={checking || undefined}
      aria-labelledby="framing-heading"
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (checking) finish()
        else cancel()
      }}
      onDrop={(e) => e.preventDefault()}
      onDragOver={(e) => e.preventDefault()}
    >
      <header>
        <h2 id="framing-heading">调整取景</h2>
        <span className="frame-resolution">
          原片 {w} × {h}
        </span>
        <div className="frame-route" role="group" aria-label="运镜">
          <button
            type="button"
            aria-pressed={side === 'still'}
            title="全程使用当前构图"
            disabled={busy || checking}
            onClick={() => shift('still')}
          >
            固定
          </button>
          <button
            type="button"
            aria-pressed={side === 'start'}
            title="设定运镜起点"
            disabled={busy || checking}
            onClick={() => shift('start')}
          >
            开头
          </button>
          <i aria-hidden>{roundTrip ? '↔' : '→'}</i>
          <button
            type="button"
            aria-pressed={side === 'end'}
            title={roundTrip ? '设定运镜折返点' : '设定运镜终点'}
            disabled={busy || checking}
            onClick={() => shift('end')}
          >
            {roundTrip ? '中点' : '结尾'}
          </button>
        </div>
        <button type="button" aria-label="取消取景" onClick={cancel}>
          <X />
        </button>
      </header>
      <div className="adm-body">
        <div className="frame-image">
          <button
            type="button"
            className="frame-board"
            style={sceneStyle({ '--shape': w / h })}
            disabled={!ready || busy}
            aria-label={checking ? '暂停或继续试看' : '取景框'}
            aria-describedby={checking ? 'frame-guidance' : 'frame-guidance frame-position'}
            aria-keyshortcuts={checking ? undefined : 'ArrowUp ArrowDown ArrowLeft ArrowRight Home'}
            title={checking ? '暂停或继续试看' : '拖动取景框或双指缩放，方向键微调，Home 居中'}
            onClick={(e) => {
              if (checking) return playShot(player)
              if (!e.detail) adjustTo({ ...aim, cx: 0.5, cy: 0.5 })
            }}
            onPointerDown={checking ? undefined : begin}
            onPointerMove={move}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onPointerUp={end}
            onKeyDown={checking ? undefined : keys}
          >
            <canvas aria-hidden ref={snapshot} />
            <span
              className="frame-guides"
              ref={guides}
              aria-hidden
              style={{
                left: percent(box.x / w),
                top: percent(box.y / h),
                width: percent(box.width / w),
                height: percent(box.height / h),
              }}
            >
              <i />
              <i />
              <i />
              <i />
              {common && <CommonArea box={box} home={home} />}
            </span>
            {camera.to && !checking && (
              <svg className="frame-path" aria-hidden data-loop={roundTrip || undefined}>
                <line
                  x1={percent((head.x + box.width / 2) / w)}
                  y1={percent((head.y + box.height / 2) / h)}
                  x2={percent((tail.x + box.width / 2) / w)}
                  y2={percent((tail.y + box.height / 2) / h)}
                />
                <circle
                  cx={percent((head.x + box.width / 2) / w)}
                  cy={percent((head.y + box.height / 2) / h)}
                  r="4.5"
                  data-active={side === 'start' || undefined}
                />
                <circle
                  cx={percent((tail.x + box.width / 2) / w)}
                  cy={percent((tail.y + box.height / 2) / h)}
                  r="4.5"
                  data-active={side === 'end' || undefined}
                />
              </svg>
            )}
          </button>
        </div>
        <div className="frame-options">
          <div className="frame-examples">
            <figure>
              <canvas ref={desktop} aria-label="电脑构图" />
              <figcaption>电脑</figcaption>
            </figure>
            <figure>
              <canvas ref={pocket} aria-label="手机构图" />
              <figcaption>手机</figcaption>
            </figure>
            <button
              type="button"
              aria-pressed={common}
              className="frame-common"
              aria-describedby="frame-common-help"
              title="标出电脑与手机小样都能看到的范围"
              onClick={() => setCommon(!common)}
            >
              <Scan aria-hidden /> 双屏可见区
            </button>
          </div>
          <span id="frame-common-help" className="nonvisual">
            {home ? '首页' : '展厅'}
            的横竖屏小样都能看到黄框里的部分。实际范围随屏幕比例变化，辅助线不会出现在副本中。
          </span>
          <p id="frame-guidance" className="adm-note">
            {common && !checking
              ? (home ? '首页' : '展厅') + '横竖屏小样都能看见黄框内的景物。'
              : checking
                ? '拖动时间轴查看取景。这里只试播画面，不含首尾淡化。'
                : untouched
                  ? '选择比例或放大，再拖动白框取景。'
                  : side === 'still'
                    ? '拖动白框取景。想运镜，分别调整开头和结尾。'
                    : roundTrip
                      ? '从开头移到中点再返回。原片保持正放。'
                      : side === 'start'
                        ? '拖动白框定好起点，再点「结尾」调整终点。'
                        : camera.to
                          ? '黄线是运镜路线。点「固定」可停在当前构图。'
                          : '拖动白框定好终点，镜头会从开头缓缓移来。'}
          </p>
          {checking ? (
            <ShotCheck
              player={player}
              clip={clip}
              draw={drawShot}
              fail={() => {
                finish()
                warn('暂时无法试看，请调整取景后重试。')
              }}
            />
          ) : (
            <>
              <span className="nonvisual" aria-live="polite" id="frame-position">
                {side === 'still' ? '固定' : side === 'start' ? '开头' : roundTrip ? '中点' : '结尾'}，
                中心横向 {Math.round(focus.cx * 100)}%，纵向 {Math.round(focus.cy * 100)}%。回车居中。
              </span>
              <div role="group" className="frame-formats" aria-label="画幅比例">
                {formats.map(([id, label, value]) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!ready || busy}
                    aria-pressed={aim.aspect === id}
                    onClick={() => adjustTo({ ...focus, aspect: id })}
                  >
                    <span
                      className="frame-silhouette"
                      aria-hidden
                      data-aspect={id}
                      style={id === 'native' ? { aspectRatio: w / h } : undefined}
                    />
                    {id === 'native' ? label : value}
                  </button>
                ))}
              </div>
              <div className="frame-zoom">
                <button
                  type="button"
                  aria-label="缩小取景倍率"
                  disabled={!ready || busy || aim.zoom <= 1}
                  onClick={() => zoom(aim.zoom - 0.05)}
                >
                  <Minus />
                </button>
                <input
                  type="range"
                  aria-label="取景倍率"
                  aria-valuetext={aim.zoom.toFixed(2) + ' 倍'}
                  min="1"
                  max="2.5"
                  step=".01"
                  disabled={!ready || busy}
                  value={aim.zoom}
                  onChange={(e) => zoom(e.target.valueAsNumber)}
                />
                <button
                  type="button"
                  aria-label="放大取景倍率"
                  disabled={!ready || busy || aim.zoom >= 2.5}
                  onClick={() => zoom(aim.zoom + 0.05)}
                >
                  <Plus />
                </button>
                <span>{aim.zoom.toFixed(2)}×</span>
              </div>
              <div className="frame-info">
                <span>
                  取景 {box.width} × {box.height}
                </span>
                <button ref={watch} type="button" disabled={!ready || busy} onClick={check}>
                  <Play aria-hidden />
                  试看整段
                </button>
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => adjustTo({ ...aim, cx: 0.5, cy: 0.5 })}
                >
                  <Focus />
                  居中
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <footer>
        {issue && <span role="alert">{issue}</span>}
        {checking ? (
          <button type="button" disabled={busy} className="adm-btn frame-back" onClick={finish}>
            返回取景
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            className="frame-reset"
            onClick={() => {
              restore()
              if (ready) warn('')
            }}
          >
            <RotateCcw />
            恢复原构图
          </button>
        )}
        {!checking && side !== 'still' && (
          <button
            type="button"
            className="frame-loop"
            disabled={busy}
            aria-label="往返运镜"
            title="画框移到中点再返回开头，适合循环播放"
            aria-pressed={roundTrip}
            onClick={() => loop(!roundTrip)}
          >
            <Repeat2 aria-hidden /> 往返
          </button>
        )}
        <button type="button" className="adm-btn adm-primary" onClick={confirm} disabled={!ready || busy}>
          {busy ? '核对中…' : camera.to ? '应用运镜' : '应用取景'}
        </button>
      </footer>
    </dialog>
  )
}
