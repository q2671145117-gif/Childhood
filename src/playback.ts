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
  let away = false
  let hidden = document.hidden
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
      if (ctx !== context || !wanted || hidden || document.hidden) return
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
    if (disposed || hidden || document.hidden || !window.AudioContext) return
    // A touch can deliver pointerup, touchend and click in quick succession.
    // They share one attempt. Accept the first successful unlock, even if
    // the browser never settles the last promise from the same gesture.
    if (manual || state !== 'waiting') cancel()
    let id = attempt
    const failed = () => {
      if (id !== attempt) return
      close()
      if (manual) wanted = false
      show(manual ? 'failed' : 'waiting')
      if (manual) deadline = window.setTimeout(() => show('off'), 4800)
    }
    const loading = () => {
      show('starting')
      deadline = window.setTimeout(failed, 9000)
    }
    if (manual) loading()
    try {
      const ctx = device()
      // Resume synchronously in the activation event, before any network wait.
      // Some browsers leave an automatic resume pending instead of rejecting it.
      const running = ctx.resume()
      if (!manual) show('waiting')
      await running
      if (id !== attempt || state === 'playing') return
      if (ctx.state !== 'running') return failed()
      if (!manual) id = ++attempt
      if (!space) {
        // Once the browser grants playback, the same button can cancel
        // a slow first load, even if it began automatically.
        if (!manual) loading()
        const { makeSoundscape } = await import('./score')
        if (id !== attempt) return
        if (ctx.state !== 'running') return failed()
        space = makeSoundscape(ctx, mix)
      }
      clearTimeout(deadline)
      space.scene(page)
      space.play(true)
      if (muted) remember(false)
      show('playing')
    } catch (error) {
      // Safari can reject instead of keeping resume pending. Keep the same
      // suspended device available for the next activation event.
      if (
        !manual &&
        error instanceof DOMException &&
        error.name === 'NotAllowedError' &&
        context?.state === 'suspended'
      ) {
        if (id === attempt) show('waiting')
        return
      }
      failed()
    }
  }

  function interaction(event: Event) {
    if (!event.isTrusted || !wanted || hidden || document.hidden || state !== 'waiting') return
    if (
      event.target instanceof Element &&
      event.target.closest(
        '.cil-sound, .cil-levels, .record-deck, [href="#/admin"], input, textarea, select, [contenteditable=true]',
      )
    )
      return
    if (
      event instanceof KeyboardEvent &&
      (event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.repeat ||
        ['Escape', 'Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(event.key))
    )
      return
    if (event instanceof MouseEvent && event.button !== 0) return
    if (event.type.startsWith('pointer') && event instanceof PointerEvent) {
      if (!event.isPrimary) return
      if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return
      if (event.type === 'pointerup' && event.pointerType === 'mouse') return
    }
    // Some devices activate only on touchend or click, after pointerup.
    // Never make an eligible gesture wait for a pending resume() promise.
    void start()
  }
  function visibility() {
    const next = document.hidden || away
    if (next === hidden) return
    hidden = next
    if (!wanted) return
    if (hidden) {
      cancel()
      if (space) space.play(false)
      else close()
      show('waiting')
    } else void start()
  }
  function leave() {
    away = true
    visibility()
  }
  function enter() {
    away = false
    visibility()
  }
  function preference(event: StorageEvent) {
    if (event.key !== muteKey) return
    muted = event.newValue === '1'
    if (muted) stop()
  }
  const detach = listen((name, level) => space?.playCue(name, level))
  const events = [
    window.PointerEvent ? 'pointerdown' : 'mousedown',
    'pointerup',
    'touchend',
    'click',
    'keydown',
  ]
  for (const name of events) document.addEventListener(name, interaction, { capture: true, passive: true })
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('storage', preference)
  window.addEventListener('pagehide', leave)
  window.addEventListener('pageshow', enter)
  return {
    scene(next: string) {
      page = next
      space?.scene(page)
      // The header mounts while the archive and the iris are still loading.
      // Direct exhibition links keep their opt-in behaviour.
      if (!page && !muted && !wanted && !silent(mix) && window.AudioContext) {
        wanted = true
        void start()
      }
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
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', enter)
      close()
    },
  }
}
