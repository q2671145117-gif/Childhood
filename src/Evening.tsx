import { memo, useLayoutEffect, useRef, type PointerEvent } from 'react'
import './evening.css'

const motion = '(prefers-reduced-motion: reduce)'
const voyage = 'evening-voyage'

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
        <radialGradient id="keel-shadow">
          <stop stopColor="#52253c" stopOpacity=".85" />
          <stop offset="1" stopColor="#612a32" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="boat-light">
          <stop stopColor="#fffdee" />
          <stop offset=".26" stopColor="#ffe594" stopOpacity=".77" />
          <stop offset=".65" stopColor="#ffba42" stopOpacity=".32" />
          <stop offset="1" stopColor="#ff8f1f" stopOpacity="0" />
        </radialGradient>
        <g id="hull" strokeWidth=".6" strokeLinejoin="round">
          <path d="M35 49 158 73 273 29 212 109 106 109Z" fill="url(#hull-far)" stroke="#ffdd97" />
          <path d="M74 97 150 7 227 93 207 111Z" stroke="#f5d795" fill="url(#hull-nose)" />
          <path d="M150 7 175 110H210L229 98Z" fill="#a95539" />
          <path d="M150 7 143 98 172 101Z" fill="#fff5bf" opacity=".34" />
          <path d="M150 7 174 106M150 7 78 95" fill="none" stroke="#fff8dd" strokeWidth="1.5" />
          <path d="M35 49 178 92 109 113Z" fill="url(#hull-side)" stroke="#ffe1a6" />
          <path d="M109 113 273 29 217 110Z" fill="url(#hull-nose)" stroke="#f6c58b" />
          <path d="M109 113 170 104 220 107 217 110Z" fill="#82402b" opacity=".4" />
          <path d="M35 49 158 86 273 29M111 110 273 29" stroke="#fff5d4" strokeWidth="1.5" fill="none" />
        </g>
        {[0, 1].map((row) => (
          <clipPath key={row} id={'rivulets-' + row}>
            {Array.from({ length: 7 }, (_, i) => (
              <path
                key={i}
                d={
                  'M24 ' +
                  (115 + i * 10 + row * 5) +
                  'q63 -3 144 0t119 -1v' +
                  (4.7 - i * 0.32) +
                  'q-65 1 -122 0t-141 0Z'
                }
              />
            ))}
          </clipPath>
        ))}
      </defs>
      <ellipse cx="160" cy="115" rx="122" ry="13" fill="url(#keel-shadow)" />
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
      {[0, 1].map((row) => (
        <g key={row} clipPath={'url(#rivulets-' + row + ')'} opacity=".56">
          <g className={'skiff-reflection stroke-' + row}>
            <use href="#hull" transform="translate(-4 182) scale(1.03 -.59)" />
          </g>
        </g>
      ))}
      <g className="caught-sun">
        <ellipse cx="152" cy="72" rx="103" ry="83" fill="url(#boat-light)" />
        <ellipse cx="163" cy="120" rx="134" ry="15" fill="url(#boat-light)" />
        <path
          d="M67 120 158 118 220 119 270 115M85 125 140 124M158 128 214 126"
          fill="none"
          stroke="#fffcec"
          strokeWidth="2"
        />
        <path d="M150-11Q151 6 165 7Q151 8 150 25Q149 8 135 7Q149 6 150-11Z" fill="#fffef0" />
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
  const vessel = useRef<HTMLButtonElement>(null)
  const next = useRef(0)
  const last = useRef(0)
  const press = useRef<{ x: number; y: number } | null>(null)
  function sprinkle(x: number, y: number, width = 0, delay = 0) {
    const area = water.current!
    const bounds = area.getBoundingClientRect()
    const ring = area.children[next.current++ % area.children.length] as SVGSVGElement
    const depth = (y - bounds.y) / bounds.height
    ring.style.left = x - bounds.x + 'px'
    ring.style.top = y - bounds.y + 'px'
    ring.style.width = (width || (0.6 + depth * 0.9) * Math.min(256, innerWidth * 0.39)) + 'px'
    ring.getAnimations().forEach((a) => a.cancel())
    const still = matchMedia(motion).matches
    ring.animate(
      still
        ? [{ opacity: 0.7 }, { opacity: 0 }]
        : [
            { transform: 'scale(.12)', opacity: 0.9 },
            { transform: 'scale(.67)', opacity: 0.72, offset: 0.36 },
            { transform: 'scale(1.21)', opacity: 0 },
          ],
      { id: voyage, delay, duration: still ? 460 : 2050, easing: 'ease-out' },
    )
  }
  // Set off towards the place the visitor touched. With a tap on the boat,
  // cross the sunset instead. In portrait the letter overhangs the water,
  // so measure its lower edge before charting the short outward leg.
  function sail(x?: number, y?: number) {
    const boat = vessel.current!
    const hull = boat.querySelector('.skiff')!.getBoundingClientRect()
    const startX = hull.x + hull.width / 2
    const startY = hull.y + hull.height * 0.61
    sprinkle(startX, startY)
    if (boat.hasAttribute('data-sailing') || matchMedia(motion).matches) return
    const area = water.current!
    const sea = area.getBoundingClientRect()
    const tall = sea.height > sea.bottom / 2
    const sun = parseFloat(getComputedStyle(area).getPropertyValue('--sun-x')) * sea.width * 0.01
    const turn = sun + (tall ? 0.06 : -0.067) * sea.width
    const border = hull.width * 0.53
    const left = border + (tall ? 0 : 0.57 * sea.width)
    const ceiling = tall
      ? area.closest('.future')!.querySelector('.envelope')!.getBoundingClientRect().bottom +
        hull.height * 0.66
      : sea.top + hull.height * 0.23
    const dx = Math.min(sea.right - border, Math.max(left, x ?? turn)) - startX
    const dy =
      Math.min(sea.bottom - hull.height * 0.5, Math.max(ceiling, y ?? startY - sea.height * 0.12)) - startY
    const duration = 5300
    function course(t: number) {
      const phase = t * Math.PI
      const progress = Math.sin(phase) ** 2
      const bob = (0.045 * Math.sin(6 * phase) - 0.04 * Math.sin(2 * phase)) * hull.height
      const tilt = 5 * Math.sign(dx || 1) * Math.sin(6 * phase) * (1 - t)
      return { x: dx * progress, y: dy * progress + bob, tilt }
    }
    boat.setAttribute('data-sailing', '')
    const trip = boat.animate(
      Array.from({ length: 41 }, (_, i) => {
        const { x, y, tilt } = course(i / 40)
        return { transform: `translate(${x}px, ${y}px) rotate(${tilt}deg)` }
      }),
      { id: voyage, duration },
    )
    trip.oncancel = trip.onfinish = () => boat.removeAttribute('data-sailing')
    // A wake stays in the water where it was made, not on the moving hull.
    for (const t of [0.18, 0.34, 0.53, 0.76]) {
      const { x, y } = course(t)
      sprinkle(startX + x, startY + y, hull.width * 1.28, t * duration)
    }
    boat
      .querySelector('.caught-sun')!
      .animate(
        [
          { opacity: 0 },
          { opacity: 1, offset: 0.26 },
          { opacity: 0.38, offset: 0.5 },
          { opacity: 0.86, offset: 0.72 },
          { opacity: 0 },
        ],
        { id: voyage, duration, easing: 'ease-in-out' },
      )
  }
  function trail(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || !(e.buttons & 1)) return
    if (e.type === 'pointerdown') press.current = { x: e.clientX, y: e.clientY }
    else if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8)
      press.current = null
    if (e.type === 'pointermove' && e.timeStamp - last.current < 165) return
    last.current = e.timeStamp
    sprinkle(e.clientX, e.clientY)
  }
  return (
    <>
      <div
        className="sea-touch"
        ref={water}
        aria-hidden
        onPointerDown={trail}
        onPointerMove={trail}
        onPointerCancel={() => (press.current = null)}
        onPointerLeave={() => (press.current = null)}
        onPointerUp={(e) => {
          if (e.isPrimary && e.button === 0 && press.current) sail(e.clientX, e.clientY)
          press.current = null
        }}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <svg key={i} viewBox="0 0 200 44" fill="none" strokeLinecap="round">
            <g fill="#fff6cb" transform={i % 2 ? 'translate(200 0) scale(-1 1)' : undefined}>
              <path d="M35 1Q35 8 44 9Q35 9 34 17Q34 10 25 9Q34 8 35 1M161 24Q162 30 169 31Q162 31 161 38Q160 31 153 31Q160 30 161 24" />
              <circle cx="49" cy="5" r="1.6" />
              <circle cx="149" cy="34" r="1.7" />
            </g>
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
        ref={vessel}
        className="paper-boat"
        aria-label="轻推纸船"
        aria-keyshortcuts="ArrowLeft ArrowRight"
        onClick={() => sail()}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          if (!event.repeat) sail(event.key === 'ArrowLeft' ? 0 : innerWidth)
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
    const reduce = matchMedia(motion)
    const nav = document.querySelector('.top')
    let job: Worker | undefined
    let resize: number | undefined, handle: number | undefined
    let aspect = 0,
      last = 0,
      dt = 0
    let pixels: Uint8ClampedArray<ArrayBuffer> | undefined
    let inView = true
    let deferred = false
    const covered = () => document.hidden || !inView || !!nav?.classList.contains('expanded')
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
      canvas.classList.toggle('ready', true)
    }
    function moor() {
      for (const animation of area.getAnimations({ subtree: true })) {
        if (animation.id === voyage) animation.cancel()
      }
    }
    function schedule() {
      clearTimeout(handle)
      const hidden = covered()
      if (!hidden && deferred) paint()
      const resting = hidden || area.inert
      area.toggleAttribute('data-resting', resting)
      if (resting || reduce.matches) {
        moor()
        return
      }
      if (!pixels) return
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
      // Resizes also arrive behind the phone menu or in a background tab.
      // Build just the final horizon when it can actually be seen.
      deferred = covered()
      if (deferred) return
      const w = area.clientWidth,
        h = area.clientHeight
      const next = w / h
      const tall = next <= 0.94
      // Crossing the envelope's layout breakpoint changes the horizon
      // immediately even when the two aspect ratios are nearly identical.
      if (!w || !h || (Math.abs(aspect - next) < 0.055 && aspect <= 0.94 === tall)) return
      if (aspect) moor()
      aspect = next
      const horizon = tall ? 0.413 : 0.632
      const sun = tall ? 0.675 : 0.741
      const elevation = tall ? 0.105 : 0.16
      area.style.setProperty('--waterline', horizon * 100 + '%')
      area.style.setProperty('--sun-x', sun * 100 + '%')
      area.style.setProperty('--sun-y', (horizon - elevation) * 100 + '%')
      if (!window.Worker) return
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
    watch.observe(area, { attributeFilter: ['inert'] })
    watch.observe(area.parentElement!, { attributeFilter: ['class'] })
    if (nav) watch.observe(nav, { attributeFilter: ['class'] })
    observer.observe(area)
    visibility.observe(area)
    document.addEventListener('visibilitychange', schedule)
    reduce.addEventListener('change', schedule)
    paint()
    return () => {
      clearTimeout(resize)
      clearTimeout(handle)
      moor()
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
      <div className="evening-flare" aria-hidden />
      <div className="tide-lights" aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <Crossing />
      <Ripples />
    </div>
  )
})
