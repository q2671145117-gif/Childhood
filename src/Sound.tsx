import { useEffect, useRef, useState } from 'react'
import './sound.css'

// A small pentatonic score. Times are in seconds, pitches in MIDI notes.
const phrases = [
  [
    [0, 50],
    [0.26, 57],
    [1.4, 66],
    [2.3, 69],
    [3.2, 76],
  ],
  [
    [0, 47],
    [0.38, 54],
    [1.1, 69],
    [3, 66],
    [3.92, 64],
  ],
  [
    [0, 43],
    [0.34, 50],
    [1, 62],
    [2.7, 69],
    [3.4, 71],
    [4.9, 74],
  ],
  [
    [0, 45],
    [0.2, 52],
    [1, 62],
    [2, 64],
    [2.75, 57],
  ],
  [
    [0, 50],
    [0.27, 57],
    [1, 66],
    [3.8, 64],
    [4.4, 62],
  ],
]

function makeSoundscape() {
  const context = new AudioContext()
  const master = context.createGain()
  master.gain.value = 0
  master.connect(context.destination)

  // Wind in leaves, with a slowly drifting cutoff.
  const wind = context.createBufferSource()
  const buffer = context.createBuffer(1, context.sampleRate * 5, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.55
  wind.buffer = buffer
  wind.loop = true
  const filter = context.createBiquadFilter()
  filter.frequency.value = 620
  const breeze = context.createOscillator()
  const depth = context.createGain()
  depth.gain.value = 310
  breeze.frequency.value = 0.087
  breeze.connect(depth).connect(filter.frequency)
  breeze.start()
  wind.connect(filter).connect(master)
  wind.start()

  function tone(time: number, hz: number, level: number, length: number, endHz = hz) {
    const osc = context.createOscillator()
    const env = context.createGain()
    osc.frequency.setValueAtTime(hz, time)
    osc.frequency.exponentialRampToValueAtTime(endHz, time + length)
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(level, time + 0.023)
    env.gain.exponentialRampToValueAtTime(0.00001, time + length)
    osc.connect(env).connect(master)
    osc.start(time)
    osc.stop(time + length)
  }

  let next = 0.1
  let bar = 0
  function schedule() {
    if (next > context.currentTime + 1) return
    next = Math.max(next, context.currentTime + 0.05)
    for (const [delay, note] of phrases[bar]) {
      const hz = 440 * 2 ** ((note - 69) / 12)
      const start = next + delay
      const amplitude = note < 58 ? 0.21 : 0.14
      tone(start, hz, amplitude, 6.8)
      tone(start, hz * 1.002, amplitude / 3, 5)
      tone(start, hz * 2.003, amplitude / 4, 2)
      tone(start, hz * 3.01, amplitude / 9, 0.75)
    }
    if (bar === 1 || bar === 4) {
      const pitch = 1710 + Math.random() * 420
      tone(next + 5.1, pitch, 0.012, 0.21, pitch * 1.5)
      tone(next + 5.34, pitch * 1.23, 0.009, 0.32, pitch * 0.76)
    }
    next += 7
    bar = (bar + 1) % phrases.length
  }

  let timer: number | undefined
  let fade: number | undefined
  return {
    play(enabled: boolean) {
      clearInterval(timer)
      clearTimeout(fade)
      master.gain.setTargetAtTime(enabled ? 0.16 : 0, context.currentTime, 0.18)
      if (document.hidden) {
        void context.suspend()
      } else if (enabled) {
        void context.resume()
        schedule()
        timer = window.setInterval(schedule, 500)
      } else {
        fade = window.setTimeout(() => void context.suspend(), 1200)
      }
    },
    dispose() {
      clearInterval(timer)
      clearTimeout(fade)
      void context.close()
    },
  }
}

export default function Sound() {
  const audio = useRef<ReturnType<typeof makeSoundscape> | null>(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const onVisibility = () => audio.current?.play(playing)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [playing])
  useEffect(() => () => audio.current?.dispose(), [])
  const label = playing ? '关闭环境音' : '开启环境音'
  return (
    <button
      type="button"
      className="cil-sound"
      title={label}
      aria-label={label}
      aria-pressed={playing}
      onClick={() => {
        audio.current ??= makeSoundscape()
        audio.current.play(!playing)
        setPlaying(!playing)
      }}
    >
      <svg
        aria-hidden="true"
        width="24"
        height="22"
        viewBox="0 0 24 22"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        {[3, 9, 17, 8, 13, 4].map((height, i) => (
          <line
            key={i}
            x1={2 + i * 4}
            x2={2 + i * 4}
            y1={11 - height / 2}
            y2={11 + height / 2}
            style={{ animationDelay: '-' + i * 0.37 + 's' }}
          />
        ))}
      </svg>
    </button>
  )
}
