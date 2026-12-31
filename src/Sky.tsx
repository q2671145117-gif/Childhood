import { memo, useEffect, useRef } from 'react'
import './sky.css'

// Only a synthetic light texture is cached. No photograph goes to the worker.
let sky: ImageData | null = null
function Clouds() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    function draw(frame: ImageData) {
      canvas.width = frame.width
      canvas.height = frame.height
      canvas.getContext('2d')?.putImageData(frame, 0, 0)
      canvas.classList.add('painted')
    }
    if (sky) return draw(sky)
    if (!window.Worker) return
    let worker: Worker
    try {
      worker = new Worker(new URL('./sky.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      // Keep the prints, birds and kite available in restricted web views.
      return
    }
    worker.onmessage = ({ data: { data, width, height } }) => {
      sky = new ImageData(data, width, height)
      draw(sky)
      worker.terminate()
    }
    worker.postMessage('paint')
    return () => worker.terminate()
  }, [])
  return <canvas ref={ref} className="fair-clouds" />
}

function Swallows() {
  return (
    <svg className="swallows" aria-hidden viewBox="0 0 194 66" fill="currentColor">
      {[
        [45, 40, 1, -12],
        [100, 15, 0.61, 13],
        [154, 40, 0.8, -6],
      ].map(([x, y, s, r]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s}) rotate(${r})`}>
          <path d="M1 1 Q-6 -7 -24 -9 Q-8 -6 -2 4 L3 4Z" />
          <path d="M0 2Q8 -8 22 -6Q10 -6 3 4L-2 4Z" />
          <path d="M0 0Q-3 0 -2 5L-5 10L0 7L4 10L2 3Q2 0 0 0Z" />
        </g>
      ))}
    </svg>
  )
}
function Kite() {
  return (
    <svg className="fair-kite" viewBox="0 0 165 254" fill="none">
      <path d="M126 58C90 135 160 144 83 179S52 222 5 248" stroke="#965332" strokeWidth="1.2" />
      <path d="M125 7 93 24 126 65 154 25Z" fill="#e99336" />
      <path d="M125 7 93 24 125 26Z" fill="#ffce54" />
      <path d="M126 65 154 25 125 26Z" fill="#f8b240" />
      <path d="M125 7 125 26 154 25Z" fill="#f6db91" />
      <path d="M125 7 126 65M93 24Q122 21 154 25" stroke="#8b502d" opacity=".67" />
      <path
        fill="#d06e4a"
        d="M111 80L120 89L130 85L127 97L119 90L109 94ZM113 110L118 121L131 116L128 127L118 122L109 123Z"
      />
      <path d="M79 172L85 178L96 181L85 186L85 178L79 182Z" fill="#f9b43a" />
    </svg>
  )
}
// Little pairs of winged seeds tumble in the slipstream of the kite.
// They have no animation until the pinwheel is turned.
function Keys() {
  return (
    <div className="kite-seeds">
      {['#f7b640', '#de7549', '#9aa949', '#ffa953'].map((colour) => (
        <svg key={colour} viewBox="0 0 48 28" fill={colour}>
          <path d="M23 23C19 11 14 1 3 2 -2 9 8 18 23 23M24 23C29 11 39 7 46 10 43 20 34 21 24 23" />
          <path d="M3 3Q9 12 23 23 35 14 45 11" stroke="#fff0c8" strokeWidth="1.55" fill="none" />
          <path d="M20 20Q19 27 25 25 30 23 25 20" fill="#9d6229" />
        </svg>
      ))}
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}
export const Weather = memo(function Weather() {
  return (
    <div className="fair-weather" aria-hidden>
      <Swallows />
      <Kite />
      <Keys />
    </div>
  )
})
export const Sky = memo(function Sky() {
  return (
    <div className="fair-sky" aria-hidden="true">
      <Clouds />
    </div>
  )
})
