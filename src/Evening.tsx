import { memo, useLayoutEffect, useRef, type PointerEvent } from 'react'
import './evening.css'

function Skiff() {
  return (
    <svg className="skiff" viewBox="0 0 320 184" aria-hidden>
      <defs>
        <linearGradient id="hull-far" x2=".14" y2="1">
          <stop stopColor="#e3a371" />
          <stop offset="1" stopColor="#652c28" />
        </linearGradient>
        <linearGradient id="hull-nose" x2="1" y2=".84">
          <stop stopColor="#fff9cf" />
          <stop offset=".73" stopColor="#ffbf7a" />
          <stop offset="1" stopColor="#f1b26c" />
        </linearGradient>
        <linearGradient id="hull-side" x2=".89" y2=".28">
          <stop stopColor="#833b38" />
          <stop offset=".44" stopColor="#ffd794" />
          <stop offset="1" stopColor="#fff9d8" />
        </linearGradient>
        <g id="hull" strokeWidth=".6" strokeLinejoin="round">
          <path d="M35 49 158 73 273 29 212 109 106 109Z" fill="url(#hull-far)" stroke="#ffdd97" />
          <path d="M74 97 150 7 227 93 207 111Z" stroke="#f5d795" fill="url(#hull-nose)" />
          <path d="M150 7 175 110H210L229 98Z" fill="#b46440" />
          <path d="M35 49 178 92 109 113Z" fill="url(#hull-side)" stroke="#ffe1a6" />
          <path d="M109 113 273 29 217 110Z" fill="url(#hull-nose)" stroke="#f6c58b" />
          <path d="M109 113 170 104 220 107 217 110Z" fill="#82402b" opacity=".4" />
          <path d="M35 49 158 86 273 29M111 110 273 29" stroke="#fff5d4" strokeWidth="1.5" fill="none" />
        </g>
        <clipPath id="rivulets">
          {Array.from({ length: 13 }, (_, i) => (
            <path
              key={i}
              d={'M24 ' + (115 + i * 5) + 'q63 -3 144 0t119 -1v' + (4.4 - i * 0.17) + 'q-65 1 -122 0t-141 0Z'}
            />
          ))}
        </clipPath>
      </defs>
      <g className="wake" strokeLinecap="round" fill="none">
        <path
          d="M65 112Q121 108 256 110M95 114h118M133 117h61M170 121h55"
          stroke="#60303c"
          strokeWidth="3"
          opacity=".7"
        />
        <path
          d="M6 115 104 113M67 121 107 119M204 116 307 113M227 121 268 120M190 127h65M16 130 100 128"
          stroke="#ffe6bd"
          strokeWidth="1.8"
        />
      </g>
      <use href="#hull" />
      <g clipPath="url(#rivulets)" opacity=".45">
        <use href="#hull" transform="translate(-4 180) scale(1.03 -.56)" />
      </g>
    </svg>
  )
}

function Crossing() {
  return (
    <svg className="crossing" viewBox="0 0 330 186" fill="currentColor" aria-hidden>
      {[
        [12, 108, -13, 0.49],
        [47, 79, 5, 0.64],
        [93, 68, 6, 1],
        [128, 88, -7, 0.54],
        [183, 60, 9, 0.76],
        [235, 28, -13, 0.53],
        [279, 21, 8, 0.46],
        [313, 39, 11, 0.37],
      ].map(([x, y, r, s], i) => (
        <g key={i} transform={'translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')'}>
          <g style={{ animationDelay: -i * 0.21 + 's' }}>
            <path d="M-1 1Q-13-12-26-7Q-10-8-2 3L1 4 4 3Q13-11 24-8Q13-14 1 0Z" />
          </g>
        </g>
      ))}
    </svg>
  )
}

// Keep a small pool of wavelets separate from the worker-rendered sea.
// A horizontal finger trail never blocks a vertical scroll or a pinch.
function Ripples() {
  const water = useRef<HTMLDivElement>(null)
  const next = useRef(0)
  const last = useRef(0)
  const glide = useRef<Animation | null>(null)
  function sprinkle(x: number, y: number) {
    const area = water.current!
    const bounds = area.getBoundingClientRect()
    const ring = area.children[next.current++ % area.children.length] as SVGSVGElement
    const depth = (y - bounds.y) / bounds.height
    ring.style.left = x - bounds.x + 'px'
    ring.style.top = y - bounds.y + 'px'
    ring.style.width = (0.6 + depth * 0.9) * Math.min(256, innerWidth * 0.39) + 'px'
    ring.getAnimations().forEach((a) => a.cancel())
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    ring.animate(
      still
        ? [{ opacity: 0.7 }, { opacity: 0 }]
        : [
            { transform: 'scale(.12)', opacity: 0.9 },
            { transform: 'scale(.67)', opacity: 0.72, offset: 0.36 },
            { transform: 'scale(1.21)', opacity: 0 },
          ],
      { duration: still ? 460 : 2050, easing: 'ease-out' },
    )
  }
  function trail(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || !(e.buttons & 1)) return
    if (e.type === 'pointermove' && e.timeStamp - last.current < 165) return
    last.current = e.timeStamp
    sprinkle(e.clientX, e.clientY)
  }
  return (
    <>
      <div className="sea-touch" ref={water} aria-hidden onPointerDown={trail} onPointerMove={trail}>
        {Array.from({ length: 6 }, (_, i) => (
          <svg key={i} viewBox="0 0 200 44" fill="none" strokeLinecap="round">
            <ellipse cx="100" cy="23" rx="97" ry="18" stroke="#542e46" strokeWidth="2.5" opacity=".65" />
            <ellipse
              cx="100"
              cy="21"
              rx="97"
              ry="18"
              stroke="#fff4c7"
              strokeWidth="1.7"
              strokeDasharray="58 7 85 4 42 15"
            />
            <ellipse
              cx="100"
              cy="22"
              rx="67"
              ry="11"
              stroke="#ffdb9f"
              strokeWidth="2"
              strokeDasharray="17 6 61 22"
            />
            <ellipse
              cx="100"
              cy="22"
              rx="33"
              ry="5"
              stroke="#fff6ce"
              strokeWidth="1.5"
              strokeDasharray="36 9"
            />
          </svg>
        ))}
      </div>
      <button
        className="paper-boat"
        aria-label="轻推纸船"
        onClick={(e) => {
          const boat = e.currentTarget.querySelector('svg')!
          const bounds = boat.getBoundingClientRect()
          sprinkle(bounds.x + bounds.width / 2, bounds.y + bounds.height * 0.62)
          if (
            matchMedia('(prefers-reduced-motion: reduce)').matches ||
            glide.current?.playState === 'running'
          )
            return
          glide.current = boat.animate(
            [
              { transform: 'none' },
              { transform: 'translate(-6%, 5%) rotate(-6deg)', offset: 0.08 },
              { transform: 'translate(-28%, -3%) rotate(4deg)', offset: 0.31 },
              { transform: 'translate(-34%, 2%) rotate(-2deg)', offset: 0.46 },
              { transform: 'translate(-20%, -1%) rotate(1deg)', offset: 0.68 },
              { transform: 'none' },
            ].map((frame) => ({ ...frame, easing: 'ease-in-out' })),
            3300,
          )
        }}
      >
        <span>
          <Skiff />
        </span>
      </button>
    </>
  )
}

export const Evening = memo(function Evening({ active }: { active: boolean }) {
  const view = useRef<HTMLDivElement>(null)
  const upper = useRef<HTMLCanvasElement>(null)
  const lower = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const area = view.current!,
      sky = upper.current!,
      sea = lower.current!
    if (!window.Worker) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let job: Worker | undefined
    let resize: number | undefined, handle: number | undefined
    let aspect = 0,
      last = 0,
      dt = 0
    let pixels: Uint8ClampedArray<ArrayBuffer> | undefined
    let inView = true
    const put = (
      canvas: HTMLCanvasElement,
      buffer: Uint8ClampedArray<ArrayBuffer>,
      width: number,
      height: number,
    ) => {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      canvas.getContext('2d', { alpha: false })?.putImageData(new ImageData(buffer, width, height), 0, 0)
      canvas.classList.add('ready')
    }
    function schedule() {
      clearTimeout(handle)
      if (
        !pixels ||
        reduce.matches ||
        document.hidden ||
        !inView ||
        area.closest('.reading') ||
        document.querySelector('.top.expanded')
      )
        return
      handle = window.setTimeout(
        () => {
          if (!pixels || !job) return
          const now = performance.now()
          dt += Math.min(100, now - last) * 0.001
          last = now
          job.postMessage({ surface: pixels, t: dt }, { transfer: [pixels.buffer] })
          pixels = undefined
        },
        Math.max(0, 50 - (performance.now() - last)),
      )
    }
    function paint() {
      const w = area.clientWidth,
        h = area.clientHeight
      const next = w / h
      if (!w || !h || Math.abs(aspect - next) < 0.055) return
      aspect = next
      const tall = next < 0.94
      const horizon = tall ? 0.413 : 0.632
      const sun = tall ? 0.675 : 0.741
      const elevation = tall ? 0.105 : 0.16
      area.style.setProperty('--waterline', horizon * 100 + '%')
      area.style.setProperty('--sun-x', sun * 100 + '%')
      area.style.setProperty('--sun-y', (horizon - elevation) * 100 + '%')
      const scale = Math.min(devicePixelRatio, 1.65, 1550 / w, 1050 / h)
      const settings = {
        width: Math.ceil(scale * w),
        height: Math.ceil(scale * h * horizon),
        aspect,
        sun,
        horizon,
        elevation,
      }
      const waterScale = Math.min(devicePixelRatio, 1.3, 1130 / w, 840 / h)
      const water = { width: Math.ceil(w * waterScale), height: Math.ceil(h * waterScale * (1 - horizon)) }
      job?.terminate()
      clearTimeout(handle)
      pixels = undefined
      let worker: Worker
      try {
        worker = new Worker(new URL('./dusk.worker.ts', import.meta.url), { type: 'module' })
      } catch {
        // Some embedded browsers only allow the CSS backdrop.
        return
      }
      job = worker
      worker.onmessage = ({ data }) => {
        if (worker !== job) return
        if (data.preview) {
          put(sky, data.top, data.preview.width, data.preview.height)
          put(sea, data.surface, data.preview.waterWidth, data.preview.waterHeight)
          return
        }
        if (data.top) return put(sky, data.top, settings.width, settings.height)
        put(sea, data.surface, water.width, water.height)
        pixels = data.surface
        schedule()
      }
      const surface = new Uint8ClampedArray(water.width * water.height * 4)
      last = performance.now()
      worker.postMessage(
        { settings, water, surface, t: dt, first: !sky.width || !sky.classList.contains('ready') },
        { transfer: [surface.buffer] },
      )
    }
    const observer = new ResizeObserver(() => {
      clearTimeout(resize)
      resize = window.setTimeout(paint, 240)
    })
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      schedule()
    })
    const watch = new MutationObserver(schedule)
    watch.observe(area.parentElement!, { attributeFilter: ['class'] })
    const nav = document.querySelector('.top')
    if (nav) watch.observe(nav, { attributeFilter: ['class'] })
    observer.observe(area)
    visibility.observe(area)
    document.addEventListener('visibilitychange', schedule)
    reduce.addEventListener('change', schedule)
    paint()
    return () => {
      clearTimeout(resize)
      clearTimeout(handle)
      job?.terminate()
      watch.disconnect()
      observer.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', schedule)
      reduce.removeEventListener('change', schedule)
    }
  }, [])
  return (
    <div className="evening" ref={view} inert={!active}>
      <canvas className="eventide" ref={upper} aria-hidden />
      <canvas className="tide" ref={lower} aria-hidden />
      <Crossing />
      <Ripples />
    </div>
  )
})
