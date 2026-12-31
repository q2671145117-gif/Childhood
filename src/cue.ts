// The header owns a single player across rooms. A cue never starts it.
export type Cue = 'paper' | 'seal' | 'slide' | 'wind' | 'pigment' | 'departure' | 'mist' | 'wish'
type Listener = (name: Cue, amount: number) => void
let listener: Listener | undefined
export function listen(player: Listener) {
  listener = player
  return () => {
    if (listener === player) listener = undefined
  }
}
export function cue(name: Cue, amount = 0) {
  listener?.(name, amount)
}
