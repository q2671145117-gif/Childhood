// One choreography for the scroll engine and the short interval in which a
// reader can already scroll while the engine itself is still crossing the
// network. Read dimensions only on (re)measurement, never while painting.
const fraction = (value: number, start = 0, duration = 1) =>
  Math.min(1, Math.max(0, (value - start) / duration))
const smooth = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - 4 * (1 - x) ** 3)
const round = (x: number) => Math.round(x * 100000) / 100000

function destination() {
  if (innerWidth >= 851 && innerHeight < 600)
    return { scale: 0.16, rise: 50 - Math.max(0.245, (88 + innerWidth * 0.004) / innerHeight + 0.08) * 100 }
  if (innerHeight <= 500) return { scale: 0.166, rise: 50 - Math.max(0.257, 67 / innerHeight + 0.097) * 100 }
  return {
    scale: innerHeight < 670 ? 0.18 : innerWidth < 610 ? 0.218 : 0.205,
    rise: innerWidth < 610 ? 26 : innerHeight < 700 ? 25.5 : 27.5,
  }
}

function floatingPrint(el: HTMLElement, i: number) {
  const high = i === 0 || i === 3
  const side = i % 2 ? 1 : -1
  const x = side * (high ? -104 : 41)
  const y = high ? (i === 0 ? -0.34 : -0.52) : -0.6
  const depth = high ? -340 : -180
  const rotation = side * (high ? 19 : 11)
  let last = -1
  return {
    render(p: number, height: number, refresh: boolean) {
      const t = high
        ? Math.sin((fraction(p, 0.16, 0.66) * Math.PI) / 2)
        : 1 - (1 - fraction(p, 0.31, 0.51)) ** 3
      if (t === last && !refresh) return
      last = t
      const remaining = 1 - t
      // Read the landing angle from CSS so the same print can rotate with
      // the phone, including a turn made halfway through its descent.
      el.style.rotate = t === 1 ? '' : 'none'
      el.style.transform =
        t === 1
          ? ''
          : `translate3d(${round(x * remaining)}%,${round(height * y * remaining)}px,${round(depth * remaining)}px) rotate(calc(${round(rotation * remaining)}deg + var(--turn) * ${round(t)})) rotateY(${round(-side * 39 * remaining)}deg)`
    },
    reset() {
      el.style.removeProperty('rotate')
      el.style.removeProperty('transform')
    },
  }
}

// A paused transform can leave the photo on a full-screen texture. Keep
// the current crop inline and restore the zoom's keyframes in place.
// Reattaching an effect to its image can reset the first frame in WebKit.
function holdExposure(frames: HTMLElement) {
  let release: (() => void) | undefined
  function hold() {
    const image = frames.querySelector<HTMLImageElement>('.live img')
    const zoom = image?.getAnimations?.().find((a) => 'animationName' in a && a.animationName === 'inhale')
    const effect = zoom?.effect
    if (!image || !zoom?.commitStyles || !(effect instanceof KeyframeEffect)) return
    const keyframes = effect.getKeyframes()
    if (!keyframes.length) return
    release?.()
    zoom.commitStyles()
    effect.setKeyframes([])
    release = () => {
      effect.setKeyframes(keyframes)
      image.style.removeProperty('transform')
    }
  }
  // The first photo can finish decoding after the reader has scrolled.
  const reveal = ({ target }: AnimationEvent) => {
    if (target instanceof Element && target.classList.contains('live')) hold()
  }
  frames.addEventListener('animationstart', reveal)
  hold()
  return () => {
    frames.removeEventListener('animationstart', reveal)
    release?.()
  }
}

export function coverScroll(home: HTMLElement) {
  const start = home.querySelector<HTMLElement>('.prologue')!
  const end = home.querySelector<HTMLElement>('.story')!
  const hero = home.querySelector<HTMLElement>('.hero')!
  const finder = hero.querySelector<HTMLButtonElement>('.finder')!
  const tools = hero.querySelector<HTMLElement>('.cover-tools')!
  const frames = hero.querySelector<HTMLElement>('.frames')!
  const prints = Array.from(home.querySelectorAll<HTMLElement>('.memory'), floatingPrint)
  let to = destination(),
    height = 1,
    last = -1
  let resume: (() => void) | undefined
  const flatten = (print: boolean, faded = print) => {
    hero.toggleAttribute('data-print', print)
    if (print && !resume) resume = holdExposure(frames)
    if (!print && resume) {
      resume()
      resume = undefined
    }
    // Retire the controls as soon as the lettering is too faint to read.
    // Trimming the actual print still begins at the original point.
    if (tools.inert === faded) return
    tools.inert = faded
    finder.tabIndex = faded ? 0 : -1
  }
  function render(p: number, refresh = false) {
    if (p === last && !refresh) return
    // At full bleed the paper edge and its cast shadow sit entirely
    // outside the screen. Bring them back on the first pixel of scroll.
    if (!p || last <= 0 || refresh) start.toggleAttribute('data-full-bleed', !p && height >= innerHeight)
    last = p
    const fade = 1 - (1 - fraction(p, 0, 0.205)) ** 2
    flatten(p > 0.2, fade >= 0.8)
    tools.style.opacity = p ? String(round(1 - fade)) : ''
    tools.style.transform = p ? 'translateY(' + round(-3 * fade) + '%)' : ''
    const scale = 1 + (to.scale - 1) * smooth(fraction(p, 0, 0.76))
    const turn =
      3.65 * smooth(fraction(p, 0, 0.5)) - (6.55 * (1 - Math.cos(Math.PI * fraction(p, 0.5, 0.36)))) / 2
    const rise = -to.rise * fraction(p, 0.45, 0.55) ** 2
    hero.style.transform = p
      ? `translateY(${round(rise)}%) rotate(${round(turn)}deg) scale(${round(scale)})`
      : ''
    hero.style.setProperty('--paper-edge', String(round(smooth(fraction(p, 0.225, 0.62)))))
    const lens = 1 - (1 - fraction(p, 0, 0.68)) ** 3
    frames.style.transform = p ? `translateY(${round(1.8 * lens)}%) scale(${round(1 + 0.064 * lens)})` : ''
    prints.forEach((print) => print.render(p, height, refresh))
  }
  function measure() {
    to = destination()
    height = hero.offsetHeight
  }
  function clear() {
    start.removeAttribute('data-full-bleed')
    flatten(false)
    tools.style.removeProperty('transform')
    tools.style.removeProperty('opacity')
    frames.style.removeProperty('transform')
    hero.style.removeProperty('transform')
    hero.style.removeProperty('--paper-edge')
    prints.forEach((print) => print.reset())
  }
  return { start, end, render, measure, clear }
}

// Normally the bridge has already handed off by the time someone moves.
// On a dropped connection keep the entire first scroll usable indefinitely.
export function bridgeOpening(home: HTMLElement) {
  const motion = matchMedia('(prefers-reduced-motion:no-preference)')
  const path = coverScroll(home)
  let top = 0,
    distance = 1
  const update = () => path.render(fraction(scrollY, top, distance))
  const measure = () => {
    path.measure()
    const start = path.start.getBoundingClientRect().top
    top = start + scrollY
    distance = Math.max(1, path.end.getBoundingClientRect().top - start)
    path.render(fraction(scrollY, top, distance), true)
  }
  const stop = () => {
    removeEventListener('scroll', update)
    removeEventListener('resize', measure)
    home.removeAttribute('data-bridged')
    path.clear()
  }
  const enable = () => {
    if (!motion.matches) return stop()
    home.setAttribute('data-bridged', '')
    measure()
    addEventListener('resize', measure)
    addEventListener('scroll', update, { passive: true })
  }
  motion.addEventListener('change', enable)
  enable()
  return () => {
    motion.removeEventListener('change', enable)
    stop()
  }
}
