// 《明天见》 — an original score for the exhibition, in D major.
// One line is two bars of 6/8. The four pitches describe the left hand
// and the suspended chord above it. The tune is [eighth, MIDI pitch].
const D = [50, 57, 64, 66]
const AoverCs = [49, 57, 59, 64]
const Bm = [47, 54, 57, 62]
const G = [43, 50, 59, 66]
const DoverFs = [42, 50, 57, 64]
const Em = [40, 52, 59, 62]
const FsMinor = [42, 49, 57, 64]
const Asus = [45, 52, 59, 62]
const A = [45, 52, 59, 61]

type Phrase = [chord: number[], ...tune: [eighth: number, pitch: number][]]
// prettier-ignore
const lines: Phrase[] = [
  // Morning. The little upward third comes back in each verse.
  [D,       [0.6, 66], [2, 69], [3.5, 71], [5, 69], [8, 64]],
  [AoverCs, [1, 64], [3, 69], [6, 66], [8.5, 64]],
  [Bm,      [0, 62], [2, 66], [3, 69], [6, 73], [7, 71], [9, 69]],
  [G,       [1, 66], [4, 64], [7, 62]],
  [DoverFs, [0, 66], [2, 69], [3.5, 71], [5, 74], [8, 69]],
  [G,       [0, 71], [3, 69], [5, 66], [8, 62], [10, 64]],
  [Em,      [1, 67], [4, 66], [5, 64], [7, 62], [9, 59]],
  [Asus,    [1, 62], [3, 64], [6, 61], [10.5, 64]],

  // A little higher, with the glass answering the keys.
  [G,       [0, 71], [2, 74], [3.5, 76], [5, 74], [8, 69]],
  [D,       [1, 66], [3, 69], [6, 74], [9, 73]],
  [FsMinor, [0, 69], [3, 64], [6, 66], [8, 69], [10, 73]],
  [Bm,      [0, 74], [3, 73], [4, 71], [7, 66]],
  [G,       [1, 71], [3, 74], [5.5, 78], [8, 76], [10, 74]],
  [DoverFs, [0, 69], [2, 66], [5, 64], [7, 69]],
  [Em,      [0, 67], [3, 71], [5, 69], [6.5, 67], [8, 66], [10, 62]],
  [A,       [0, 64], [3, 61], [7, 57]],

  // A pause between photographs.
  [Bm,      [2, 62], [4, 66], [8, 64]],
  [FsMinor, [1, 61], [5, 57]],
  [G,       [0, 59], [3.5, 62], [6, 66], [9, 69]],
  [D,       [1, 64], [4, 62]],
  [Em,      [1, 59], [3, 64], [6, 67], [9, 66]],
  [Bm,      [0, 62], [3, 66], [5, 71], [8, 69]],
  [G,       [1, 67], [3, 66], [6, 62], [8, 59]],
  [A,       [0, 61], [3, 64], [6.5, 69], [10, 64]],

  // Coming home. Leave space for the first phrase to return.
  [D,       [0, 66], [2, 69], [3.5, 71], [5, 69], [8, 64], [10, 66]],
  [AoverCs, [1, 69], [3, 73], [6, 76], [8, 73]],
  [Bm,      [0, 74], [2, 73], [3, 71], [6, 69], [9, 66]],
  [G,       [1, 64], [4, 62], [7, 59]],
  [DoverFs, [0, 66], [2, 69], [3.5, 71], [5, 74], [8, 69]],
  [G,       [0, 71], [3, 69], [5, 66], [8, 64], [10, 62]],
  [Asus,    [1, 64], [3, 69], [6, 66], [8, 64], [10.5, 61]],
  [D,       [0, 62], [3, 69], [6, 74]],
]

export const hz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)

export function tomorrow(ctx: BaseAudioContext, out: AudioNode) {
  function level(volume: number, target: AudioNode) {
    const gain = ctx.createGain()
    gain.gain.value = volume
    gain.connect(target)
    return gain
  }

  // Small reflections in a stereo room. The diffuse tail loses its high
  // frequencies first. No recordings, samples or external music requests.
  const room = ctx.createConvolver()
  const tail = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 2.8), ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = tail.getChannelData(c)
    let reflection = 0
    for (let i = Math.floor(ctx.sampleRate * 0.026); i < data.length; i++) {
      const t = i / data.length
      reflection += (Math.random() - 0.5 - reflection) * (0.49 - 0.4 * t)
      const falloff = (1 - t) * (1 - t)
      data[i] = reflection * falloff * falloff
    }
  }
  room.buffer = tail
  room.connect(level(0.405, out))
  const ensemble = level(1.9, out)
  ensemble.connect(room)

  // A soft hammer and two very slightly unequal strings. Separate envelopes
  // let the attack melt away while the lower harmonics keep ringing.
  function wave(...partials: number[]) {
    const imaginary = new Float32Array([0, ...partials])
    return ctx.createPeriodicWave(new Float32Array(imaginary.length), imaginary, {
      disableNormalization: true,
    })
  }
  const felt = wave(1, 0.19, 0.048, -0.027, 0.007)
  const touch = wave(0, 0.42, -0.31, 0.16, 0.13, 0.052, -0.075, -0.079, 0.04, 0.02, -0.033, 0.012)
  const body = wave(0, 1, -0.45, 0.13)
  const silk = wave(1, 0.125, 0.06, 0.026)
  function pan(position: number) {
    const channel = ctx.createStereoPanner()
    channel.pan.value = position
    channel.connect(ensemble)
    return channel
  }
  const low = pan(-0.25)
  const high = pan(0.13)
  const left = pan(-0.65)
  const right = pan(0.65)

  // A very quiet answer, one dotted eighth later. Roll off high partials
  // and let the reflection reach the opposite side of the room.
  const reflection = ctx.createDelay()
  reflection.delayTime.value = 0.661
  const veil = ctx.createBiquadFilter()
  veil.frequency.value = 1420
  high.connect(reflection).connect(veil).connect(level(0.091, left))

  function voice(
    bus: AudioNode,
    shape: PeriodicWave,
    time: number,
    f: number,
    volume: number,
    attack: number,
    decay: number,
  ) {
    const source = ctx.createOscillator()
    const env = level(0, bus)
    source.setPeriodicWave(shape)
    source.frequency.value = f
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(volume, time + attack)
    env.gain.exponentialRampToValueAtTime(volume * 0.001, time + attack + decay)
    source.connect(env)
    source.start(time)
    source.stop(time + attack + decay)
  }
  function piano(t: number, n: number, power: number, bass = false) {
    const f = hz(n)
    const volume = power * (n > 71 ? 0.83 : 1)
    const length = 7.25 - (n - 48) * 0.108
    const side = bass ? low : high
    voice(side, felt, t, f, volume, 0.012, length)
    voice(bass ? high : low, silk, t + 0.005, f * 1.0014, volume * 0.31, 0.023, length * 1.3)
    voice(side, body, t, f * 1.0011, volume * 0.23, 0.01, length * 0.36)
    voice(side, touch, t, f * 1.0031, volume * 0.68, 0.006, bass ? 0.61 : 0.38)
  }
  function shimmer(t: number, n: number, power: number) {
    const f = hz(n)
    voice(left, silk, t, f, power, 0.078, 3.5)
    voice(right, silk, t + 0.022, f * 2.004, power * 0.2, 0.037, 1.3)
    voice(right, silk, t + 0.67, f, power * 0.31, 0.17, 3)
  }

  // Schedule in audio time. A delayed animation frame cannot change the
  // rhythm. After a long suspension continue the phrase without a backlog.
  let next = 0
  let phrase = 0
  return function schedule(scene: string) {
    if (next > ctx.currentTime + 0.9) return
    const start = Math.max(next, ctx.currentTime + 0.055)
    const i = phrase % lines.length
    const [chord, ...melody] = lines[i]
    const quiet = i >= 16 && i < 24
    const beat = 60 / (i % 8 === 7 ? 124 : quiet ? 130 : 136)
    const time = (tick: number) => start + tick * beat + (tick % 3 === 1 ? 0.019 : 0)
    const strength = quiet ? 0.8 : i >= 8 && i < 16 ? 1.04 : 0.94
    for (const [j, note] of chord.entries()) {
      // A slowly opening halo fills the space between piano notes.
      const f = hz(note)
      const v = (j === 0 ? 0.037 : 0.031) * strength
      voice(left, silk, start, f * 0.9972, v, 1.85, 8.2)
      voice(right, silk, start + 0.08, f * 1.0028, v, 2.08, 8.2)
    }
    piano(start, chord[0], 0.145 * strength, true)
    piano(time(1.18), chord[1], 0.099 * strength, true)
    if (!quiet && i !== lines.length - 1) {
      if (i % 4 !== 3) piano(time(4.36), chord[2], 0.064, true)
      piano(time(7.08), chord[1], 0.071, true)
      if (i % 4 === 1) piano(time(9.1), chord[3], 0.046, true)
    }
    for (const [tick, n] of melody) {
      const dynamics = tick % 3 === 0 ? 1 : tick >= 8 ? 0.79 : 0.9
      piano(time(tick) + 0.017, n, 0.165 * strength * dynamics)
    }
    const answer = i % 4 === 0 || (i >= 8 && i < 16 && i % 2 === 0)
    if (answer || (scene === 'dates' && i % 4 === 2)) {
      const note = chord[2] + 12
      voice(right, silk, time(1.7), hz(note) * 0.999, 0.009, beat * 4.38, 3.8)
      shimmer(time(6.08), note, 0.04)
      shimmer(time(9.6), note + 7, 0.026)
    }
    next = start + 12 * beat
    phrase++
  }
}
