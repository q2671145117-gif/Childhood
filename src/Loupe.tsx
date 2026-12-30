import { useLayoutEffect, useRef, useState, type RefObject, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { aperture, glass, paper, defaultPower, type Inspection, type Spot, type Extent } from './lensGeometry'
import './loupe.css'

export type Lens = {
  follow: (spot: Spot, touch: boolean) => void
  nudge: (x: number, y: number) => void
  adjust: (step: number) => void
  resize: (stage: Extent) => void
}

// A loupe borrows the pixels already on the light table. Keep the full
// composition on screen. Never ask for a file, a readback or a download.
export function Loupe({
  lens,
  track,
  start,
  close,
}: {
  lens: RefObject<Lens | null>
  track: RefObject<HTMLDivElement | null>
  start: Inspection
  close: () => void
}) {
  const [power, setPower] = useState(defaultPower)
  const rim = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const paperView = useRef<HTMLCanvasElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const layers = track.current?.querySelector('[data-slot="0"] > div')
    const canvas = paperView.current!
    const mount = rim.current!
    const cursor = mark.current!
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!layers || !ctx) {
      close()
      return
    }
    let stage = { width: track.current!.clientWidth, height: track.current!.clientHeight }
    let at: Spot = start
    let held = start.touch
    let magnification = defaultPower
    let available: number | undefined
    let image: HTMLImageElement | undefined
    let frame = 0
    function paint() {
      frame = 0
      if (!image || !image.complete || !image.naturalWidth || !image.isConnected || !ctx) return
      const source = { width: image.naturalWidth, height: image.naturalHeight }
      available ??= controls.current?.offsetTop ?? stage.height
      const pos = glass(stage, source, at, held, magnification, available)
      const { cx, cy, radius, u, v, x, y } = pos
      at = { x, y }
      const diameter = 2 * radius
      const size = Math.round(diameter * aperture * Math.min(2.5, devicePixelRatio || 1))
      if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size
      const scale = (size * magnification) / (diameter * aperture)
      const w = pos.width * scale
      const h = pos.height * scale
      ctx.fillStyle = '#141611'
      ctx.fillRect(0, 0, size, size)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, size / 2 - u * w, size / 2 - v * h, w, h)
      mount.style.width = mount.style.height = diameter + 'px'
      mount.style.transform = 'translate3d(' + (cx - radius) + 'px,' + (cy - radius) + 'px,0)'
      mount.style.setProperty('--shine', (30 * x) / stage.width - 15 + 'deg')
      cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
      cursor.hidden = Math.hypot(x - cx, y - cy) <= radius + 12
      if (!mount.hasAttribute('data-ready')) mount.dataset.ready = ''
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    function expose() {
      // Keep the small proof in the glass until a larger layer has loaded.
      // A cross-origin print can be drawn even when pixel access is blocked.
      for (const img of layers!.querySelectorAll('img')) if (img.complete && img.naturalWidth) image = img
      schedule()
    }
    lens.current = {
      resize(next) {
        // Reproject the same point of the photograph into the new matte.
        if (image?.naturalWidth) {
          const source = { width: image.naturalWidth, height: image.naturalHeight }
          const prior = paper(stage, source)
          const after = paper(next, source)
          at = {
            x: after.left + ((at.x - prior.left) * after.width) / prior.width,
            y: after.top + ((at.y - prior.top) * after.height) / prior.height,
          }
        } else at = { x: next.width / 2, y: next.height / 2 }
        stage = next
        available = undefined
        schedule()
      },
      adjust(step) {
        magnification = Math.max(1.5, Math.min(5, Math.round((magnification + step) * 10) / 10))
        setPower(magnification)
        schedule()
      },
      follow(spot, touch) {
        at = spot
        held = touch
        schedule()
      },
      nudge(x, y) {
        if (!image) return
        const sheet = paper(stage, { width: image.naturalWidth, height: image.naturalHeight })
        at = { x: at.x + x * sheet.width, y: at.y + y * sheet.height }
        schedule()
      },
    }
    layers.addEventListener('load', expose, true)
    expose()
    done.current?.focus({ preventScroll: true })
    return () => {
      layers.removeEventListener('load', expose, true)
      cancelAnimationFrame(frame)
      lens.current = null
      canvas.width = canvas.height = 0
      const dialog = layers.closest('dialog')
      if (
        start.pinned &&
        dialog?.open &&
        (document.activeElement === document.body || document.activeElement?.closest('.optics'))
      )
        dialog.focus({ preventScroll: true })
    }
  }, [start, lens, track])
  return (
    <div className="optics" data-pinned={start.pinned || undefined}>
      <div className="optics-spot" hidden ref={mark} aria-hidden>
        <i />
      </div>
      <div className="optics-body" ref={rim} aria-hidden>
        <div className="optics-ring">
          <div className="optics-knurl" />
          <div className="optics-glass">
            <canvas ref={paperView} />
          </div>
          <i />
          <span>{power}×</span>
        </div>
      </div>
      {start.pinned && (
        <div className="optics-controls" ref={controls}>
          <button
            type="button"
            ref={done}
            className="optics-close"
            onClick={close}
            aria-label="收起放大镜"
            aria-description="在照片上拖动或按方向键移动，按加减号调整倍数"
            title="收起放大镜（Esc）"
          >
            <X size={17} strokeWidth={1.6} />
            <span>收起</span>
          </button>
          <div className="optics-dial" style={{ '--position': (power - 1.5) / 3.5 } as CSSProperties}>
            <button
              type="button"
              aria-label="降低放大镜倍数"
              onClick={() => lens.current?.adjust(-0.5)}
              disabled={power <= 1.5}
            >
              −
            </button>
            <label>
              <i aria-hidden />
              <b aria-hidden>{power.toFixed(1)}×</b>
              <input
                type="range"
                min="1.5"
                max="5"
                step="0.1"
                value={power}
                aria-label="放大镜倍数"
                aria-valuetext={power + ' 倍'}
                onChange={(e) => lens.current?.adjust(e.currentTarget.valueAsNumber - power)}
              />
            </label>
            <button
              type="button"
              aria-label="提高放大镜倍数"
              onClick={() => lens.current?.adjust(0.5)}
              disabled={power >= 5}
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
