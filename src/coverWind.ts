import { windTracks } from './windTracks'
import { interrupted } from './overlay'
import { savesData } from './network'

type Track = ReturnType<typeof windTracks>[number]
const tufts = [
  'M24 25Q15 16 2 17M24 25Q14 10 4 12M24 25Q17 10 8 8M24 25Q18 8 14 6M24 25Q23 9 19 3M24 25Q29 9 25 4M24 25Q34 12 32 5M24 25Q40 14 38 8M24 25Q42 14 44 12M24 25Q36 16 46 19',
  'M24 25Q12 19 5 23M24 25Q16 12 11 13M24 25Q19 16 17 10M24 25Q27 12 28 11M24 25Q34 14 37 13M24 25Q37 19 43 24',
  'M24 24Q23 36 26.5 49',
  'M26 47Q24 50 28 60Q29 62 30 60Q31 53 26 47Z',
]

function seed() {
  const ns = 'http://www.w3.org/2000/svg'
  const shape = document.createElementNS(ns, 'svg')
  shape.setAttribute('viewBox', '0 0 48 64')
  shape.setAttribute('stroke', '#fff9df')
  shape.setAttribute('stroke-linecap', 'round')
  shape.setAttribute('fill', 'none')
  tufts.forEach((d, i) => {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', d)
    path.setAttribute('stroke-width', String([1.55, 1.1, 1.9, 1][i]))
    if (i === 1) path.setAttribute('opacity', '.72')
    if (i === 3) path.setAttribute('fill', '#ffe5a0')
    shape.append(path)
  })
  return shape
}

// Bake small points of light into the same surface. Only its transform
// and opacity change, with no moving shadows, filters, or canvas paints.
function print(track: Track) {
  const { kind, size, grains } = track
  const mark = document.createElement('i')
  const extent = (key: 'x' | 'y') =>
    Math.ceil(Math.max(size / 2, ...grains.map((p) => Math.abs(p[key]) + p.radius)))
  const w = kind === 'seed' ? size : extent('x') * 2
  const h = kind === 'seed' ? (size * 4) / 3 : extent('y') * 2
  mark.className = 'air-' + kind
  mark.style.cssText = 'width:' + w + 'px;height:' + h + 'px;margin:' + -h / 2 + 'px 0 0 ' + -w / 2 + 'px'
  if (kind === 'seed') {
    mark.append(seed())
    return mark
  }
  const px = (v: number) => v.toFixed(1) + 'px'
  const circle = (r: number, colour: string, at = 'center') =>
    'radial-gradient(circle ' + px(r) + ' at ' + at + ',' + colour + ',transparent)'
  const light = '#fffee9'
  const layers = grains.map((p) =>
    circle(p.radius, 'rgb(255 248 214 / ' + p.opacity + ') 16%', px(w / 2 + p.x) + ' ' + px(h / 2 + p.y)),
  )
  if (kind === 'star')
    layers.push(
      'radial-gradient(ellipse 1.5px ' + px(0.49 * size) + ',' + light + ' 12%,transparent)',
      'radial-gradient(ellipse ' + px(0.42 * size) + ' 1.35px,' + light + ' 12%,transparent)',
      circle(0.28 * size, light + ' 19%'),
      circle(0.5 * size, '#e497338a,#f7a63c4a 50%'),
    )
  else
    layers.push(circle(size / 2, kind === 'glow' ? '#ffefb2d4,#ffefb245 49%' : light + ' 24%,#ffefb2ae 38%'))
  mark.style.background = layers.join(',')
  return mark
}

function animate(mark: HTMLElement, { points, phase, duration }: Track) {
  return mark.animate(
    points.map(({ x, y, angle, scale, opacity }) => ({
      transform:
        'translate(' +
        x.toFixed(2) +
        'px,' +
        y.toFixed(2) +
        'px) rotate(' +
        angle.toFixed(1) +
        'deg) scale(' +
        scale.toFixed(3) +
        ')',
      opacity: +opacity.toFixed(3),
    })),
    { duration, delay: -duration * phase, iterations: Infinity },
  )
}

// Mount with the existing deferred home timeline. The stage already
// reports when it leaves the viewport or folds back into a print.
export function windOnCover(hero: HTMLElement) {
  const sky = hero.querySelector<HTMLElement>('.light-air')!
  const root = sky.querySelector<HTMLElement>('.air-prints')!
  const lens = sky.querySelector<HTMLElement>('.air-lens')!
  if (!root.animate) return
  const motion = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), (update: slow)')
  const fine = matchMedia('(hover:hover) and (pointer:fine)')
  const connection = (navigator as Navigator & { connection?: EventTarget }).connection
  let animations: Animation[] = []
  let reveal: Animation | undefined
  let cancelIdle: (() => void) | undefined
  let calm = 0,
    resize = 0,
    frame = 0
  let disposed = false,
    away = false,
    active = false
  let measured = ''
  const reset = () => {
    cancelAnimationFrame(frame)
    lens.style.removeProperty('--wind-x')
    lens.style.removeProperty('--wind-y')
    lens.removeAttribute('data-lit')
  }
  const gaze = (event: PointerEvent) => {
    if (!active || !fine.matches || event.pointerType !== 'mouse') return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      lens.style.setProperty('--wind-x', String(0.5 - event.clientX / innerWidth))
      lens.style.setProperty('--wind-y', String(0.5 - event.clientY / innerHeight))
      lens.toggleAttribute('data-lit', true)
    })
  }
  function pace(speed: number) {
    for (const a of animations) {
      if (a.updatePlaybackRate) a.updatePlaybackRate(speed)
      else a.playbackRate = speed
    }
  }
  function clear() {
    clearTimeout(calm)
    reveal?.cancel()
    reveal = undefined
    for (const a of animations) a.cancel()
    animations = []
    root.replaceChildren()
    root.removeAttribute('data-ready')
    measured = ''
  }
  function paint() {
    cancelIdle = undefined
    if (!active || disposed || !root.isConnected) return
    const title = hero.querySelector<HTMLElement>('.mast')
    if (!title) return
    const width = hero.clientWidth,
      height = hero.clientHeight
    // The title can itself be travelling from a previous composition.
    // Its layout box is already settled even when the transform is not.
    const tw = title.offsetWidth,
      th = title.offsetHeight
    const left = title.offsetLeft - (getComputedStyle(title).translate.startsWith('-50%') ? tw / 2 : 0)
    const top = title.offsetTop - th / 2
    const key = [width, height, tw, th, left, top].join('/')
    if (measured === key) return
    const tracks = windTracks(width, height, { left, right: left + tw, top, bottom: top + th })
    const marks = tracks.map(print)
    const previous = animations[0]?.currentTime
    clear()
    measured = key
    root.replaceChildren(...marks)
    try {
      tracks.forEach((track, i) => {
        const a = animate(marks[i], track)
        if (typeof previous === 'number') a.currentTime = previous
        animations.push(a)
      })
      root.toggleAttribute('data-ready', true)
      // A new crop can move the title across the sky. Let the new
      // constellation surface in the second half of the aperture.
      if (typeof previous === 'number')
        reveal = root.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 770,
          easing: 'ease-in',
        })
    } catch {
      clear()
    }
  }
  function schedule() {
    if (cancelIdle || !active || disposed) return
    if (typeof window.requestIdleCallback === 'function' && typeof window.cancelIdleCallback === 'function') {
      const id = requestIdleCallback(paint, { timeout: 600 })
      cancelIdle = () => cancelIdleCallback(id)
    } else {
      const id = window.setTimeout(paint, 32)
      cancelIdle = () => clearTimeout(id)
    }
  }
  function resized() {
    if (!active || !measured) return
    cancelIdle?.()
    cancelIdle = undefined
    clearTimeout(resize)
    resize = window.setTimeout(schedule, 145)
  }
  function update() {
    if (disposed) return
    const minimal = motion.matches || savesData()
    const visible =
      !minimal &&
      !away &&
      hero.dataset.phase === 'ready' &&
      !hero.hasAttribute('data-resting') &&
      !hero.hasAttribute('data-print') &&
      !interrupted() &&
      !document.querySelector('.top [data-open]')
    if (visible === active) {
      if (minimal && measured) clear()
      return
    }
    active = visible
    if (!active) {
      cancelIdle?.()
      cancelIdle = undefined
      clearTimeout(calm)
      clearTimeout(resize)
      reset()
      if (minimal) clear()
      else {
        pace(1)
        reveal?.cancel()
        for (const a of animations) a.pause()
      }
    } else {
      for (const a of animations) a.play()
      schedule()
    }
  }
  function turn() {
    if (!active) return
    clearTimeout(calm)
    pace(1.9)
    calm = window.setTimeout(() => pace(1), 820)
    schedule()
  }
  function leave() {
    away = true
    update()
  }
  function enter() {
    away = false
    update()
  }
  const pane = new MutationObserver((records) => {
    update()
    if (records.some((r) => r.attributeName === 'data-cover')) turn()
  })
  pane.observe(hero, { attributeFilter: ['data-print', 'data-phase', 'data-resting', 'data-cover'] })
  pane.observe(document.body, { childList: true })
  pane.observe(document.getElementById('root')!, { childList: true })
  pane.observe(document.documentElement, { subtree: true, attributeFilter: ['open'] })
  const header = document.querySelector('.top')
  if (header) pane.observe(header, { subtree: true, attributeFilter: ['class', 'data-open'] })
  const size = new ResizeObserver(resized)
  size.observe(hero)
  const lettering = hero.querySelector('.mast')
  if (lettering) size.observe(lettering)
  const events = new AbortController()
  const options = { signal: events.signal, passive: true }
  hero.addEventListener('pointermove', gaze, options)
  hero.addEventListener('pointerleave', reset, options)
  document.addEventListener('visibilitychange', update, options)
  window.addEventListener('pagehide', leave, options)
  window.addEventListener('pageshow', enter, options)
  fine.addEventListener('change', reset, options)
  motion.addEventListener('change', update, options)
  connection?.addEventListener?.('change', update, options)
  update()
  return () => {
    disposed = true
    active = false
    cancelIdle?.()
    clearTimeout(resize)
    size.disconnect()
    pane.disconnect()
    events.abort()
    reset()
    clear()
  }
}
