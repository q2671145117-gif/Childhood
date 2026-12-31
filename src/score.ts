import { original, type Mix } from './mix'
import type { Cue } from './cue'
import { hz, tomorrow } from './tomorrow'

const notes = [74, 76, 78, 81, 83, 86, 88, 90]
export function makeSoundscape(context: AudioContext, mix: Mix = original) {
  const gain = (level: number, output: AudioNode) => {
    const node = context.createGain()
    node.gain.value = level
    node.connect(output)
    return node
  }
  const master = gain(0, context.destination)
  const keys = gain(mix.music / 100, master)
  const effects = gain(mix.sound / 100, master)
  const score = gain(1, keys)
  const leaves = gain(0, effects)
  const sea = gain(0, effects)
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
    bus: AudioNode = effects,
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
    stereo.connect(effects)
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
    if (!active || !mix.sound || context.state !== 'running') return
    const t = context.currentTime + 0.004
    const gap =
      name === 'wish' ? 0.38 : name === 'departure' ? 2.2 : name === 'wind' || name === 'mist' ? 0.85 : 0.16
    if (t - (last.get(name) ?? -Infinity) < gap) return
    last.set(name, t)
    if (name === 'pigment') {
      // The lightness determines the register. A quieter overtone follows the note like the rim of a glass.
      const f = hz(notes[Math.min(notes.length - 1, Math.max(0, Math.floor(amount * notes.length)))])
      tone(t, f, 0.088, 1.92)
      tone(t, f * 2.008, 0.021, 0.82)
      tone(t, f * 3.71, 0.006, 0.31)
    } else if (name === 'departure') {
      // Two soft station bells borrow the upward third from 明天见.
      // Only sound the departure, so long journeys leave the music alone.
      for (const [delay, note] of [
        [0, 78],
        [0.24, 81],
      ]) {
        const f = hz(note)
        tone(t + delay, f, 0.055, 2.12)
        tone(t + delay, f * 2.004, 0.012, 1.5)
        tone(t + delay, f * 2.99, 0.004, 0.62)
      }
      for (const dt of [0.51, 0.65, 1.16, 1.29]) {
        brush(t + dt, 0.37, 0.155, 880, 190, -0.23, 0.17)
        tone(t + dt, 137, 0.021, 0.14, 75)
      }
    } else if (name === 'wish') {
      // A little falling constellation. The second note glides in the same
      // direction as the trail, over the pentatonic colours of 明天见.
      const x = Math.max(0, Math.min(1, amount))
      const degree = Math.min(4, Math.floor(x * 5))
      const pan = (x - 0.5) * 1.28
      const end = pan + (x < 0.5 ? 0.32 : -0.32)
      const stereo = context.createStereoPanner()
      stereo.pan.setValueAtTime(pan, t)
      stereo.pan.linearRampToValueAtTime(end, t + 0.68)
      stereo.connect(effects)
      const high = hz(notes[degree + 2])
      const low = hz(notes[degree])
      tone(t, high, 0.039, 1.55, high, stereo)
      tone(t, high * 2.01, 0.005, 0.47, high * 2, stereo)
      tone(t + 0.14, low, 0.027, 1.9, low, stereo)
      brush(t, 0.23, 0.88, 1820, 640, pan, end, 0.22)
    } else if (name === 'mist') {
      brush(t, 0.39, 1.64, 520, 1050, -0.12, 0.17, 0.28)
      brush(t + 0.08, 0.17, 1.04, 2400, 920, -0.09, 0.08, 0.28)
    } else if (name === 'wind') {
      brush(t, 0.71, 1.92, 420, 1830, -0.83, 0.88, 0.33)
      brush(t + 0.36, 0.57, 1.56, 1700, 420, -0.57, 0.84, 0.18)
    } else if (name === 'slide') {
      // Ratchet release, a short glide, then the mount seating.
      brush(t, 0.89, 0.051, 2400, 750, 0.3, 0.31)
      brush(t + 0.011, 0.31, 0.146, 680, 1600, 0.28, 0.2)
      brush(t + 0.105, 0.63, 0.084, 1450, 560, 0.21, 0.2)
      tone(t + 0.106, 283, 0.052, 0.102, 123, effects)
    } else {
      const from = amount < 0 ? -0.31 : 0.31
      const seal = name === 'seal'
      if (seal) brush(t, 0.62, 0.064, 1930, 410, 0.01, -0.07)
      brush(t + 0.02, 0.4, 0.42, 830, 2440, from, -from, 0.35)
      brush(t + 0.122, 0.41, seal ? 0.74 : 0.41, 2600, 820, from, -from)
      brush(t + 0.32, 0.32, 0.22, 720, 290, -from, -from)
    }
  }

  const music = tomorrow(context, score)
  // Share the original stereo air buffer. The opened window gets two
  // distances of rain and a few drops along the sill. The extra source only
  // runs between choosing rain and the end of its crossfade.
  let shower: { source: AudioBufferSourceNode; fader: GainNode } | undefined
  let nextDrip = 0
  let nextChirp = 0
  let nextCall = context.currentTime + 20
  function place() {
    const t = context.currentTime
    const room = mix.ambience === 'room'
    const coast = room ? scene === 'future' : mix.ambience === 'surf'
    const outside = scene === '' || scene === 'kids'
    const rain = mix.ambience === 'rain'
    const night = mix.ambience === 'night'
    const airLevel = coast ? 0 : rain ? 0.17 : night ? 0.09 : room ? (outside ? 0.22 : 0.11) : 0.47
    sea.gain.setTargetAtTime(coast ? 0.62 : 0, t, 0.65)
    leaves.gain.setTargetAtTime(airLevel, t, 0.72)
    score.gain.setTargetAtTime(scene === 'future' ? 0.8 : scene === 'screening' ? 0.89 : 1, t, 0.58)
    if (rain && !shower) {
      const fader = gain(0, effects)
      const { source, filter } = noise(3450, fader)
      filter.type = 'bandpass'
      filter.Q.value = 0.52
      source.loop = true
      source.start(t, 1.7)
      fader.gain.setTargetAtTime(0.155, t, 0.42)
      shower = { source, fader }
    } else if (!rain && shower) {
      shower.fader.gain.setTargetAtTime(0, t, 0.15)
      shower.source.stop(t + 0.9)
      shower = undefined
    }
  }
  function adjust(next: Mix) {
    const t = context.currentTime
    const previous = mix
    mix = next
    if (mix.music !== previous.music) keys.gain.setTargetAtTime(mix.music / 100, t, 0.025)
    if (mix.sound !== previous.sound) effects.gain.setTargetAtTime(mix.sound / 100, t, 0.025)
    if (mix.ambience !== previous.ambience) {
      nextDrip = t + 0.22
      nextChirp = t + 0.45
      nextCall = t + (mix.ambience === 'leaves' ? 0.6 : 19)
      place()
    }
  }
  const schedule = () => {
    music(scene)
    if (!mix.sound) return
    const now = context.currentTime
    if (mix.ambience === 'rain' && now + 0.55 > nextDrip) {
      const at = Math.max(nextDrip, now + 0.03)
      const x = Math.random() * 1.42 - 0.71
      const f = 1050 + Math.random() * 1880
      brush(at, 0.11, 0.092, f * 1.36, f, x, x, 0.05)
      tone(at + 0.008, f * 0.57, 0.009, 0.108, f * 0.82)
      nextDrip = at + 0.26 + Math.random() * 0.93
    }
    if (mix.ambience === 'night' && now + 0.55 > nextChirp) {
      const at = Math.max(nextChirp, now + 0.032)
      const pitch = 2810 + Math.random() * 250
      const count = Math.random() > 0.45 ? 4 : 3
      const stereo = context.createStereoPanner()
      stereo.pan.value = Math.random() * 1.3 - 0.65
      stereo.connect(effects)
      for (let i = 0; i < count; i++)
        tone(at + i * 0.059, pitch, i === 0 ? 0.002 : 0.0036, 0.056, pitch * 1.063, stereo)
      nextChirp = at + 0.88 + Math.random() * 2.08
    }
    if (now + 0.65 < nextCall) return
    const at = Math.max(nextCall, now + 0.035)
    const grove = mix.ambience === 'leaves'
    if (grove || (mix.ambience === 'room' && (scene === '' || scene === 'kids'))) {
      const pitch = 1710 + Math.random() * 420
      const volume = grove ? 0.012 : scene === 'kids' ? 0.006 : 0.0038
      tone(at, pitch, volume, 0.21, pitch * 1.5)
      tone(at + 0.24, pitch * 1.23, volume * 0.86, 0.32, pitch * 0.76)
    }
    nextCall = at + (grove ? 6 + Math.random() * 8 : 28 + Math.random() * 19)
  }
  let first = true
  let timer: number | undefined
  let fade: number | undefined
  return {
    scene(page: string) {
      scene = page
      place()
    },
    adjust,
    meter() {
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      analyser.maxDecibels = -28
      analyser.minDecibels = -89
      analyser.smoothingTimeConstant = 0.74
      master.connect(analyser)
      return { analyser, detach: () => master.disconnect(analyser) }
    },
    play(enabled: boolean) {
      clearInterval(timer)
      clearTimeout(fade)
      active = enabled && !document.hidden
      if (document.hidden) {
        master.gain.setValueAtTime(0, context.currentTime)
        void context.suspend().catch(() => undefined)
      } else if (active) {
        master.gain.setTargetAtTime(0.235, context.currentTime, first ? 0.48 : 0.27)
        first = false
        schedule()
        timer = window.setInterval(schedule, 400)
      } else {
        master.gain.setTargetAtTime(0, context.currentTime, 0.065)
        fade = window.setTimeout(() => void context.suspend().catch(() => undefined), 530)
      }
    },
    playCue,
    dispose() {
      clearInterval(timer)
      clearTimeout(fade)
    },
  }
}
