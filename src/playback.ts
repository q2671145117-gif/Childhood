import { listen } from './cue'
import { original, silent, type Mix } from './mix'
import type { makeSoundscape } from './score'

export type Playback = 'off' | 'waiting' | 'starting' | 'playing' | 'failed'
const muteKey = 'childhood.sound.muted'
let muted = false
function remember(value: boolean) {
  muted = value
  try {
    if (value) localStorage.setItem(muteKey, '1')
    else localStorage.removeItem(muteKey)
  } catch {
    // In private browsers the switch still works for the current visit.
  }
}

export function player(update: (state: Playback) => void) {
  let page = ''
  let mix = original
  let context: AudioContext | undefined
  let space: ReturnType<typeof makeSoundscape> | undefined
  let state: Playback = 'off'
  let wanted = false
  let attempt = 0
  let deadline = 0
  let disposed = false
  try {
    muted = localStorage.getItem(muteKey) === '1'
  } catch {
    // Storage may be disabled.
  }
  const show = (value: Playback) => {
    state = value
    update(value)
  }
  function cancel() {
    attempt++
    clearTimeout(deadline)
  }
  function close() {
    cancel()
    space?.dispose()
    space = undefined
    if (context) {
      context.onstatechange = null
      void context.close().catch(() => undefined)
      context = undefined
    }
  }
  function stop() {
    wanted = false
    if (space) {
      cancel()
      space.play(false)
    } else close()
    show('off')
  }
  function device() {
    if (context) return context
    const ctx = new AudioContext()
    context = ctx
    ctx.onstatechange = () => {
      if (ctx !== context || !wanted || document.hidden) return
      // Calls, headphones and iOS audio sessions can interrupt a running tab.
      if (ctx.state !== 'running' && state === 'playing') show('waiting')
      if (ctx.state === 'running' && state === 'waiting' && space) {
        space.play(true)
        show('playing')
      }
    }
    return ctx
  }

  async function start(manual = false) {
    if (disposed || document.hidden || !window.AudioContext) return
    cancel()
    const id = attempt
    const failed = () => {
      if (id !== attempt) return
      close()
      if (manual) wanted = false
      show(manual ? 'failed' : 'waiting')
      if (manual) deadline = window.setTimeout(() => show('off'), 4800)
    }
    if (manual) {
      show('starting')
      deadline = window.setTimeout(failed, 9000)
    }
    try {
      const ctx = device()
      // Resume synchronously in the activation event, before any network wait.
      // Some browsers leave an automatic resume pending instead of rejecting it.
      const running = ctx.resume()
      if (!manual) show('waiting')
      await running
      if (id !== attempt || state === 'playing') return
      const { makeSoundscape } = await import('./score')
      if (id !== attempt) return
      if (ctx.state !== 'running') return failed()
      clearTimeout(deadline)
      space ??= makeSoundscape(ctx, mix)
      space.scene(page)
      space.play(true)
      if (muted) remember(false)
      show('playing')
    } catch {
      failed()
    }
  }

  function interaction(event: Event) {
    if (!event.isTrusted || document.hidden || state === 'starting' || state === 'playing') return
    if (
      event.target instanceof Element &&
      event.target.closest('.cil-sound, .cil-levels, .record-deck, [href="#/admin"]')
    )
      return
    if (
      event instanceof KeyboardEvent &&
      (event.metaKey || event.altKey || event.ctrlKey || event.key === 'Escape')
    )
      return
    if (event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse') return
    if (wanted) {
      // A device can report 'running' before its pending resume settles.
      // Retry inside the gesture. Only the latest request may attach a score.
      void start()
    } else if (!page && !muted && !context && window.AudioContext && state === 'off') {
      // A tap while the picture is developing may be the only gesture we
      // receive. Unlock the output then, leaving it silent until the reveal.
      try {
        void device()
          .resume()
          .catch(() => undefined)
        // A failed or abandoned cover must not hold the output indefinitely.
        deadline = window.setTimeout(close, 30000)
      } catch {
        // An ordinary opening attempt is still possible after the reveal.
      }
    }
  }
  function visibility() {
    if (!wanted) {
      if (document.hidden && context && !space) close()
      return
    }
    if (document.hidden) {
      cancel()
      if (space) space.play(false)
      else close()
      show('waiting')
    } else void start()
  }
  function preference(event: StorageEvent) {
    if (event.key !== muteKey) return
    muted = event.newValue === '1'
    if (muted) stop()
  }
  const detach = listen({
    cue: (name, level) => space?.playCue(name, level),
    opening: (phase) => {
      if (muted || silent(mix) || wanted || page || !window.AudioContext) return
      if (phase === 'prepare') {
        // Warm only the score code alongside the title. No audio device yet.
        void import('./score').catch(() => undefined)
        return
      }
      wanted = true
      void start()
    },
  })
  const events = ['pointerdown', 'click', 'touchend', 'keydown']
  for (const name of events) document.addEventListener(name, interaction, { capture: true, passive: true })
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('storage', preference)
  return {
    scene(next: string) {
      page = next
      if (page && !wanted && !space && context) close()
      space?.scene(page)
    },
    get mix() {
      return mix
    },
    adjust(next: Mix) {
      mix = next
      space?.adjust(next)
      if (silent(next) && (wanted || state === 'playing' || state === 'starting')) {
        remember(true)
        stop()
      }
    },
    meter() {
      return space?.meter()
    },
    toggle() {
      if (state === 'starting' || state === 'playing') {
        remember(true)
        stop()
      } else {
        if (silent(mix)) {
          mix = original
          space?.adjust(mix)
        }
        wanted = true
        void start(true)
      }
    },
    dispose() {
      disposed = true
      detach()
      for (const name of events) document.removeEventListener(name, interaction, true)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('storage', preference)
      close()
    },
  }
}
