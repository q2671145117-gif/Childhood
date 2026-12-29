import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Download, Pause, Play, RotateCw } from 'lucide-react'
import { cue } from '../cue'
import { colorName, type Drop } from '../pigment'
import { sceneStyle } from '../scene'
import { glass, patterns, type Shape } from './glass'
import { wallpaper } from './wallpaper'
import './prism.css'

const shapes = Object.keys(patterns) as Shape[]
const fileName = '小小的镜头-万花筒.png'

export default function Prism({ palette, close }: { palette: Drop[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const surface = useRef<HTMLCanvasElement>(null)
  const brass = useRef<HTMLButtonElement>(null)
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [shape, select] = useState<Shape>('bloom')
  const [active, choose] = useState(0)
  const [auto, play] = useState(!motion.matches)
  const [unavailable, disable] = useState(false)
  const [saving, wait] = useState(false)
  const [png, setImage] = useState('')
  const [failed, fail] = useState(false)
  const phase = useRef(0.63)
  const spin = useRef(0)
  const other = useRef<undefined | { id: number; cx: number; cy: number; x: number; y: number; at: number }>(
    undefined,
  )
  const moved = useRef(false)
  const request = useRef<() => void>(() => {})
  const animate = useRef(auto)
  const drawn = useRef(false)
  const revision = useRef(0)
  const clearPrint = () => {
    revision.current++
    if (png) setImage('')
    if (failed) fail(false)
  }
  const tone = palette[active]
  const colors = [...palette.slice(active), ...palette.slice(0, active)].map((p) => p.hex).slice(0, 5)
  const key = colors.join(' ')
  const kick = (direction: number) => {
    clearPrint()
    if (motion.matches) {
      phase.current += direction * 1.45
      spin.current = 0
    } else spin.current = direction * 5.5
    request.current()
    cue('pigment', tone.L)
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    brass.current?.focus({ preventScroll: true })
    const rest = () => {
      if (motion.matches) {
        play(false)
        spin.current = 0
      }
    }
    motion.addEventListener('change', rest)
    return () => {
      el.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
      motion.removeEventListener('change', rest)
    }
  }, [motion])
  useEffect(
    () => () => {
      if (png) URL.revokeObjectURL(png)
    },
    [png],
  )
  useLayoutEffect(() => {
    animate.current = auto
    if (!auto) spin.current = 0
    request.current()
  }, [auto])
  useLayoutEffect(() => {
    const canvas = surface.current!
    const barrel = brass.current!
    let frame = 0,
      last = 0,
      frameCost = 0
    let draw: ReturnType<typeof glass> | undefined
    // Hold just the last painted frame for the short change of mirrors.
    // The photograph itself never enters either canvas.
    let fade: HTMLCanvasElement | undefined
    const start = performance.now()
    if (drawn.current && !motion.matches && !document.hidden) {
      fade = document.createElement('canvas')
      fade.width = canvas.width
      fade.height = canvas.height
      fade.getContext('2d')?.drawImage(canvas, 0, 0)
    }
    function clearFade() {
      if (fade) fade.width = fade.height = 0
      fade = undefined
    }
    function stop() {
      cancelAnimationFrame(frame)
      frame = 0
      last = 0
    }
    function render(now: number) {
      frame = 0
      if (document.hidden || !draw) return
      const dt = last ? Math.max(0, Math.min(0.076, (now - last) / 1000)) : 0
      if (dt && dt < (frameCost > 16 ? 0.05 : 0.032)) {
        frame = requestAnimationFrame(render)
        return
      }
      last = now
      if (!other.current) {
        phase.current += dt * (spin.current + (animate.current ? 0.28 : 0))
        spin.current *= Math.exp(-3.8 * dt)
        if (Math.abs(spin.current) < 0.035) spin.current = 0
      }
      const begin = performance.now()
      draw(phase.current)
      drawn.current = true
      if (fade) {
        const elapsed = (now - start) / 400
        if (elapsed >= 1 || motion.matches) clearFade()
        else {
          const ctx = canvas.getContext('2d')!
          ctx.globalAlpha = (1 - Math.max(0, elapsed)) ** 2
          ctx.drawImage(fade, 0, 0, canvas.width, canvas.height)
          ctx.globalAlpha = 1
        }
      }
      frameCost = 0.72 * frameCost + 0.28 * (performance.now() - begin)
      barrel.style.setProperty('--turn', phase.current * 0.35 + 'rad')
      if (fade || (!other.current && (spin.current || animate.current))) frame = requestAnimationFrame(render)
      else last = 0
    }
    function queue() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(render)
    }
    request.current = queue
    const fit = () => {
      const w = canvas.clientWidth
      if (!w) return
      const diameter = Math.ceil(Math.min(1240, Math.max(320, w * devicePixelRatio)))
      if (draw && canvas.width === diameter) return
      canvas.width = canvas.height = diameter
      try {
        draw = glass(canvas, key.split(' '), shape)
        stop()
        render(performance.now())
      } catch {
        disable(true)
      }
    }
    const visibility = () => {
      spin.current = 0
      other.current = undefined
      if (document.hidden) stop()
      else queue()
    }
    const resize = new ResizeObserver(fit)
    resize.observe(canvas)
    document.addEventListener('visibilitychange', visibility)
    fit()
    return () => {
      stop()
      clearFade()
      request.current = () => {}
      document.removeEventListener('visibilitychange', visibility)
      resize.disconnect()
    }
  }, [key, shape, motion])
  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    spin.current = 0
    moved.current = false
    other.current = {
      id: e.pointerId,
      cx: left + width / 2,
      cy: top + height / 2,
      x: e.clientX,
      y: e.clientY,
      at: e.timeStamp,
    }
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const p = other.current
    if (!p || p.id !== e.pointerId) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!moved.current && Math.hypot(dx, dy) < 4) return
    if (!moved.current) clearPrint()
    moved.current = true
    const x = p.x - p.cx,
      y = p.y - p.cy
    // A swipe straight through the optical centre has no well-defined
    // angle. Read that gesture as a horizontal turn instead.
    const radius = x * x + y * y
    const change =
      Math.max(-0.34, Math.min(0.34, radius < 2450 ? dx * 0.009 : (x * dy - y * dx) / radius)) * 1.82
    phase.current += change
    if (!motion.matches)
      spin.current =
        0.44 * spin.current +
        0.56 * Math.max(-7, Math.min(7, (1000 * change) / Math.max(7, e.timeStamp - p.at)))
    Object.assign(p, { x: e.clientX, y: e.clientY, at: e.timeStamp })
    request.current()
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    const p = other.current
    if (!p || p.id !== e.pointerId) return
    if (e.timeStamp - p.at > 115 || e.type === 'pointercancel') spin.current = 0
    other.current = undefined
    request.current()
  }
  async function save() {
    if (saving) return
    spin.current = 0
    play(false)
    fail(false)
    wait(true)
    setImage('')
    const id = ++revision.current
    try {
      const blob = await wallpaper(colors, shape, phase.current)
      if (!dialog.current?.open || document.hidden || id !== revision.current) return
      const url = URL.createObjectURL(blob)
      setImage(url)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      dialog.current.append(link)
      link.click()
      link.remove()
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return createPortal(
    <dialog
      className="prism"
      ref={dialog}
      aria-labelledby="prism-title"
      style={sceneStyle({ '--glow': tone.hex })}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          kick(e.key === 'ArrowLeft' ? -1 : 1)
          e.preventDefault()
          e.stopPropagation()
        }
      }}
    >
      <div className="prism-world" data-spinning={auto || undefined}>
        <div className="prism-dust" aria-hidden />
        <header className="prism-tools">
          <button onClick={close} aria-label="回到拾色">
            <ArrowLeft />
            拾色
          </button>
          <button onClick={save} aria-busy={saving} disabled={saving || unavailable}>
            <Download />
            {saving ? '制图中…' : '保存壁纸'}
          </button>
        </header>
        <div className="prism-stage">
          <div className="prism-titles">
            <h2 id="prism-title">万花筒</h2>
            <em lang="en">Kaleidoscope</em>
          </div>
          <div className="prism-field">
            <button
              ref={brass}
              className="prism-lens"
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
              aria-label="转动万花筒"
              aria-describedby="prism-guide"
              aria-keyshortcuts="ArrowLeft ArrowRight"
              onClick={(e) => {
                if (!e.detail || !moved.current) kick(1)
              }}
            >
              <i aria-hidden />
              <canvas ref={surface} aria-hidden />
              <span aria-hidden />
            </button>
            {unavailable && <p role="alert">这台设备暂时无法绘制图案</p>}
          </div>
          <div className="prism-dyes">
            <h3 key={tone.hex}>
              {colorName(tone)} <small>{tone.hex}</small>
            </h3>
            <div role="group" aria-label="选择主色">
              {palette.map((drop, i) => (
                <button
                  key={drop.hex}
                  aria-label={'主色选为' + colorName(drop) + ' ' + drop.hex}
                  aria-pressed={active === i}
                  onClick={() => {
                    if (active !== i) clearPrint()
                    choose(i)
                    cue('pigment', drop.L)
                  }}
                >
                  <i style={{ backgroundColor: drop.hex }} />
                </button>
              ))}
            </div>
          </div>
          <p className="prism-guide" id="prism-guide">
            轻点或拖动，转一转镜筒
          </p>
        </div>
        <div className="prism-rail" role="group" aria-label="调节镜筒">
          <button
            aria-label={auto ? '暂停转动' : '自动转动'}
            onClick={() => {
              clearPrint()
              play(!auto)
            }}
            title={auto ? '暂停转动' : '自动转动'}
          >
            {auto ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          {shapes.map((s) => (
            <button
              key={s}
              aria-pressed={shape === s}
              onClick={() => {
                if (s !== shape) clearPrint()
                select(s)
                cue('pigment', tone.L)
              }}
            >
              {patterns[s].name}
            </button>
          ))}
          <button aria-label="换个角度" title="换个角度" onClick={() => kick(1)}>
            <RotateCw />
          </button>
        </div>
        {(failed || png) && (
          <div className="prism-saved" role="status">
            {failed ? (
              '生成壁纸失败，请重试'
            ) : (
              <a href={png} download={fileName}>
                壁纸已生成，点此重新下载
              </a>
            )}
            <button
              aria-label="关闭提示"
              onClick={() => {
                setImage('')
                fail(false)
              }}
            >
              ×
            </button>
          </div>
        )}
      </div>
    </dialog>,
    document.body,
  )
}
