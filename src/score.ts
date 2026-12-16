import type { Cue } from './cue'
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

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)
const notes = [74, 76, 78, 81, 83, 86, 88, 90]
export function makeSoundscape(context: AudioContext) {
  const gain = (level: number, output: AudioNode) => {
    const node = context.createGain()
    node.gain.value = level
    node.connect(output)
    return node
  }
  const master = gain(0, context.destination)
  const score = gain(1, master)
  const leaves = gain(0, master)
  const sea = gain(0, master)
  let scene = ''
  let active = false
  const air = context.createBuffer(2, context.sampleRate * 7, context.sampleRate)
  for (let channel = 0; channel < air.numberOfChannels; channel++) {
    const samples = air.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.55
  }

  function modulate(param: AudioParam, range: number, speed: number) {
    const lfo = context.createOscillator()
    const depth = context.createGain()
    depth.gain.value = range
    lfo.frequency.value = speed
    lfo.connect(depth).connect(param)
    lfo.start()
  }
  function noise(cutoff: number, bus: AudioNode) {
    const source = context.createBufferSource()
    source.buffer = air
    const filter = context.createBiquadFilter()
    filter.frequency.value = cutoff
    source.connect(filter).connect(bus)
    return { source, filter }
  }

  // A soft gust in leaves, then two tides at different distances.
  const wind = noise(620, leaves)
  wind.source.loop = true
  modulate(wind.filter.frequency, 310, 0.087)
  wind.source.start()
  for (const [frequency, rate, level, rate2] of [
    [320, 0.079, 1.18, 0.141],
    [1270, 0.114, 0.37, 0.193],
  ]) {
    const ebb = gain(level, sea)
    const surf = noise(frequency, ebb)
    surf.source.loop = true
    modulate(ebb.gain, 0.56 * level, rate)
    modulate(ebb.gain, 0.24 * level, rate2)
    modulate(surf.filter.frequency, frequency * 0.59, rate)
    surf.source.start(0, rate * 49)
  }

  function tone(
    time: number,
    frequency: number,
    level: number,
    length: number,
    end = frequency,
    bus: AudioNode = score,
  ) {
    const osc = context.createOscillator()
    const env = gain(0, bus)
    osc.frequency.setValueAtTime(frequency, time)
    osc.frequency.exponentialRampToValueAtTime(end, time + length)
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(level, time + Math.min(0.023, length * 0.08))
    env.gain.exponentialRampToValueAtTime(0.00001, time + length)
    osc.connect(env)
    osc.start(time)
    osc.stop(time + length)
  }
  function brush(
    time: number,
    level: number,
    length: number,
    start: number,
    end: number,
    pan: number,
    to: number,
    attack = 0.14,
  ) {
    const stereo = context.createStereoPanner()
    stereo.pan.setValueAtTime(pan, time)
    stereo.pan.linearRampToValueAtTime(to, time + length)
    stereo.connect(master)
    const env = gain(0, stereo)
    const { source, filter } = noise(start, env)
    filter.type = 'bandpass'
    filter.Q.value = 0.78
    filter.frequency.setValueAtTime(start, time)
    filter.frequency.exponentialRampToValueAtTime(end, time + length)
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(level, time + length * attack)
    env.gain.linearRampToValueAtTime(level * 0.44, time + length * (0.5 + attack / 2))
    env.gain.exponentialRampToValueAtTime(0.0001, time + length)
    source.start(time, Math.random() * 3)
    source.stop(time + length)
  }
  const last = new Map<Cue, number>()
  function playCue(name: Cue, amount: number) {
    if (!active || context.state !== 'running') return
    const t = context.currentTime + 0.004
    if (t - (last.get(name) ?? -1) < (name === 'wind' ? 0.85 : 0.16)) return
    last.set(name, t)
    if (name === 'pigment') {
      // The lightness determines the register. A quieter overtone follows the note like the rim of a glass.
      const f = hz(notes[Math.min(notes.length - 1, Math.max(0, Math.floor(amount * notes.length)))])
      tone(t, f, 0.088, 1.92)
      tone(t, f * 2.008, 0.021, 0.82)
      tone(t, f * 3.71, 0.006, 0.31)
    } else if (name === 'wind') {
      brush(t, 0.71, 1.92, 420, 1830, -0.83, 0.88, 0.33)
      brush(t + 0.36, 0.57, 1.56, 1700, 420, -0.57, 0.84, 0.18)
    } else if (name === 'slide') {
      // Ratchet release, a short glide, then the mount seating.
      brush(t, 0.89, 0.051, 2400, 750, 0.3, 0.31)
      brush(t + 0.011, 0.31, 0.146, 680, 1600, 0.28, 0.2)
      brush(t + 0.105, 0.63, 0.084, 1450, 560, 0.21, 0.2)
      tone(t + 0.106, 283, 0.052, 0.102, 123, master)
    } else {
      const from = amount < 0 ? -0.31 : 0.31
      const seal = name === 'seal'
      if (seal) brush(t, 0.62, 0.064, 1930, 410, 0.01, -0.07)
      brush(t + 0.02, 0.4, 0.42, 830, 2440, from, -from, 0.35)
      brush(t + 0.122, 0.41, seal ? 0.74 : 0.41, 2600, 820, from, -from)
      brush(t + 0.32, 0.32, 0.22, 720, 290, -from, -from)
    }
  }

  let next = 0.1
  let bar = 0
  function schedule() {
    if (next > context.currentTime + 1) return
    next = Math.max(next, context.currentTime + 0.05)
    for (const [delay, note] of phrases[bar]) {
      const frequency = hz(note)
      const start = next + delay
      const amplitude = note < 58 ? 0.21 : 0.14
      tone(start, frequency, amplitude, 6.8)
      tone(start, frequency * 1.002, amplitude / 3, 5)
      tone(start, frequency * 2.003, amplitude / 4, 2)
      tone(start, frequency * 3.01, amplitude / 9, 0.75)
    }
    if ((bar === 1 || bar === 4) && (scene === '' || scene === 'kids')) {
      const pitch = 1710 + Math.random() * 420
      tone(next + 5.1, pitch, 0.012, 0.21, pitch * 1.5)
      tone(next + 5.34, pitch * 1.23, 0.009, 0.32, pitch * 0.76)
    }
    if (scene === 'dates' && (bar === 0 || bar === 3)) {
      const f = hz(bar === 0 ? 81 : 76)
      tone(next + 4.15, f, 0.075, 4.5)
      tone(next + 4.17, f * 1.997, 0.011, 3.7)
    }
    next += 7
    bar = (bar + 1) % phrases.length
  }

  let timer: number | undefined
  let fade: number | undefined
  return {
    scene(page: string) {
      scene = page
      const tide = page === 'future'
      const outside = page === 'kids' || page === ''
      const t = context.currentTime
      sea.gain.setTargetAtTime(tide ? 1 : 0, t, 0.42)
      leaves.gain.setTargetAtTime(tide ? 0 : outside ? 1 : 0.31, t, 0.6)
      score.gain.setTargetAtTime(tide ? 0.74 : page === 'screening' ? 0.89 : 1, t, 0.58)
    },
    play(enabled: boolean) {
      clearInterval(timer)
      clearTimeout(fade)
      active = enabled && !document.hidden
      master.gain.setTargetAtTime(active ? 0.16 : 0, context.currentTime, 0.14)
      if (document.hidden) {
        void context.suspend()
      } else if (active) {
        void context.resume()
        schedule()
        timer = window.setInterval(schedule, 500)
      } else {
        fade = window.setTimeout(() => void context.suspend(), 1050)
      }
    },
    playCue,
    dispose() {
      clearInterval(timer)
      clearTimeout(fade)
    },
  }
}
