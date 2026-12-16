// Only a mounted, explicitly enabled soundscape receives the gestures.
// No samples, AudioContext or network requests are needed when silent.
export type Cue = 'paper' | 'seal' | 'slide' | 'wind' | 'pigment'
type Listener = (name: Cue, amount: number) => void
let listener: Listener | undefined
export function listen(play: Listener) {
  listener = play
  return () => {
    if (listener === play) listener = undefined
  }
}
export function cue(name: Cue, amount = 0) {
  listener?.(name, amount)
}
