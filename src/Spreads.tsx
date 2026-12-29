import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react'
import type { GalleryProps } from './types'
import { GalleryPrint, ReflectedLight } from './GalleryPrint'
import './spreads.css'

// Frame boundaries in percent of the available surface. Each spread is composed
// independently for landscape and portrait screens. Preserve the source order.
type Rect = [number, number, number, number]
type Composition = [Rect, Rect][]
const single: Composition = [
  [
    [0, 0, 100, 100],
    [0, 0, 100, 100],
  ],
]
const pair: Composition = [
  [
    [0, 0, 57, 89],
    [0, 0, 100, 49],
  ],
  [
    [60, 20, 40, 80],
    [9, 51, 91, 49],
  ],
]
const triptychs: Composition[] = [
  [
    [
      [0, 8, 60, 85],
      [0, 0, 100, 44],
    ],
    [
      [63, 0, 37, 43],
      [0, 53, 51, 32],
    ],
    [
      [63, 47, 22, 53],
      [54, 46, 46, 54],
    ],
  ],
  [
    [
      [36, 7, 64, 90],
      [0, 0, 90, 44],
    ],
    [
      [0, 0, 33, 47],
      [46, 53, 54, 34],
    ],
    [
      [12, 51, 21, 49],
      [0, 46, 43, 54],
    ],
  ],
  [
    [
      [0, 9, 30, 52],
      [0, 0, 40, 47],
    ],
    [
      [33, 3, 32, 96],
      [43, 11, 57, 35],
    ],
    [
      [68, 35, 32, 58],
      [6, 49, 94, 51],
    ],
  ],
]
const four: Composition = [
  [
    [0, 0, 38, 52],
    [0, 0, 45, 27],
  ],
  [
    [4, 56, 29, 44],
    [48, 5, 52, 28],
  ],
  [
    [41, 6, 21, 74],
    [6, 29, 39, 33],
  ],
  [
    [65, 38, 35, 59],
    [0, 64, 100, 36],
  ],
]
const five: Composition = [
  [
    [0, 10, 24, 40],
    [0, 0, 48, 24],
  ],
  [
    [5, 54, 19, 43],
    [51, 1, 49, 23],
  ],
  [
    [27, 19, 46, 69],
    [0, 26, 100, 43],
  ],
  [
    [76, 0, 24, 47],
    [12, 71, 35, 26],
  ],
  [
    [76, 51, 22, 42],
    [50, 71, 50, 24],
  ],
]
function composition(n: number, page: number) {
  if (n === 1) return single
  if (n === 2) return pair
  if (n === 3) return triptychs[(page + Math.floor(page / 3)) % 3]
  return n === 4 ? four : five
}
function rect([x, y, w, h]: Rect, mirror: boolean) {
  return { x: (mirror ? 100 - x - w : x) + '%', y: y + '%', w, h }
}
const blocked = () => document.hidden || !!document.querySelector('dialog[open],.top.expanded')
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ordinal = (i: number) => String(i).padStart(2, '0')

export default function Spreads({ photos, open }: GalleryProps) {
  // Divide evenly, so a remainder never leaves a single photograph on the final page.
  const count = photos.length <= 5 ? 1 : Math.ceil(photos.length / 4)
  const boundary = (n: number) => Math.floor((photos.length * n) / count)
  // Vary the sequence in longer albums by pairing a triptych with five frames.
  const start = (n: number) => {
    const cut = boundary(n)
    return n < count && n % 3 === 1 && cut - boundary(n - 1) === 4 ? cut - 1 : cut
  }
  // Share the reel's photograph index so changing modes keeps the same picture in view.
  const [turn, setTurn] = useState<{ index: number; previous?: number; direction: number }>(() => {
    const size = photos.length || 1
    const position = ((Number(history.state?.position || 0) % size) + size) % size
    let index = Math.floor((position * count) / size)
    if (index + 1 < count && position >= start(index + 1)) index++
    return { index, direction: 1 }
  })
  const page = Math.min(count - 1, Math.max(0, turn.index))
  const stage = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const dragged = useRef(false)
  const wheel = useRef(-Infinity)
  const [running, play] = useState(false)
  const [seeking, seek] = useState<number | null>(null)
  const [caption, focus] = useState<number | null>(() => history.state?.position ?? null)
  const lead = photos[caption ?? start(page)] || photos[start(page)]
  function visit(target: number, direction: number, auto = false) {
    if (count < 2 || blocked()) return
    if (!auto) play(false)
    const index = (target + count) % count
    if (index === page) return
    focus(null)
    setTurn({ index, previous: page, direction })
    history.replaceState({ ...history.state, position: start(index) }, '')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (blocked() || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement) return
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        visit(e.key === 'Home' ? 0 : count - 1, e.key === 'Home' ? -1 : 1)
        return
      }
      if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      const direction = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1
      visit(page + direction, direction)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      if (!pointer.current && !blocked()) visit(page + 1, 1, true)
    }, 6500)
    return () => window.clearInterval(timer)
  }, [running, page, count])

  useLayoutEffect(() => {
    if (still() || !stage.current) return
    const animations: Animation[] = []
    const { direction: d, previous } = turn
    if (previous === undefined && document.documentElement.hasAttribute('data-match')) return
    const steps = stage.current.querySelectorAll<HTMLElement>('.spread-shot')
    // Offset the image inside a travelling aperture so each print develops
    // in place. The outgoing photographs pivot away at different depths.
    const enter = d > 0 ? 'polygon(100% 0,100% 0,100% 100%,92% 100%)' : 'polygon(0 0,8% 0,0 100%,0 100%)'
    const full = 'polygon(0 0,100% 0,100% 100%,0 100%)'
    stage.current.querySelectorAll<HTMLElement>('.spread-retired .spread-print').forEach((frame, i) => {
      animations.push(
        frame.animate(
          [
            { transform: 'perspective(1100px) rotateY(0deg)', opacity: 1 },
            {
              transform:
                'perspective(1100px) translate3d(' +
                -d * (14 + 4 * i) +
                '%,0,-140px) rotateY(' +
                d * 19 +
                'deg)',
              opacity: 0,
            },
          ],
          { duration: 630, delay: 35 * i, easing: 'cubic-bezier(.38,.06,.28,1)', fill: 'both' },
        ),
      )
    })
    steps.forEach((frame, i) => {
      const delay = (d === 1 ? i : steps.length - i - 1) * 72
      const timing = {
        duration: previous === undefined ? 800 : 980,
        delay,
        easing: 'cubic-bezier(.18,.71,.18,1)',
        fill: 'backwards' as const,
      }
      animations.push(
        frame.animate(
          [
            {
              clipPath: enter,
              transform:
                'perspective(1150px) translate3d(' + d * 16 + '%,0,-90px) rotateY(' + -d * 21 + 'deg)',
            },
            { clipPath: full, transform: 'perspective(1150px) translate3d(0,0,0) rotateY(0deg)' },
          ],
          timing,
        ),
      )
      animations.push(
        frame
          .querySelector('span')!
          .animate(
            [
              { transform: 'translateX(' + -d * 12 + '%) scale(1.29)' },
              { transform: 'translateX(0) scale(1)' },
            ],
            { ...timing, duration: timing.duration + 370 },
          ),
      )
    })
    return () => animations.forEach((a) => a.cancel())
  }, [page, turn])

  function sheet(n: number, retired = false) {
    const begin = start(n)
    const batch = photos.slice(begin, start(n + 1))
    const layout = composition(batch.length, n)
    const mirror = batch.length === 4 && n % 2 === 0
    return (
      <div key={n} className={'spread-page' + (retired ? ' spread-retired' : '')} inert={retired}>
        {batch.map((photo, i) => {
          const [wide, narrow] = layout[i]
          const a = rect(wide, mirror),
            b = rect(narrow, mirror)
          const style = {
            '--x': a.x,
            '--y': a.y,
            '--w': a.w,
            '--h': a.h,
            '--mx': b.x,
            '--my': b.y,
            '--mw': b.w,
            '--mh': b.h,
            '--ratio': photo.width / photo.height,
          } as CSSProperties
          return (
            <button
              key={photo.id}
              className={'spread-print' + (retired ? '' : ' spread-shot')}
              style={style}
              aria-label={'查看原幅 ' + photo.title}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse' && !pointer.current) focus(begin + i)
              }}
              onFocus={() => focus(begin + i)}
              onClick={(e) => {
                if (e.detail && dragged.current) return
                play(false)
                focus(begin + i)
                history.replaceState({ ...history.state, position: begin + i }, '')
                open(photos, begin + i)
              }}
            >
              <span
                style={{ objectPosition: !photo.cloud && photo.id.startsWith('h') ? '74% center' : 'center' }}
              >
                <GalleryPrint
                  photo={photo}
                  sharp={!photo.src.startsWith('blob:') || batch.length === 1}
                  sizes={
                    '(orientation: portrait) ' + Math.ceil(b.w * 0.87) + 'vw, ' + Math.ceil(a.w * 0.87) + 'vw'
                  }
                />
              </span>
            </button>
          )
        })}
      </div>
    )
  }
  if (!photos.length) return null
  return (
    <section className="spreads" aria-label="组照" aria-roledescription="轮播">
      <ReflectedLight photo={photos[start(page)]} />
      <div
        className="spread-stage"
        ref={stage}
        onWheel={(e) => {
          const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
          if (e.ctrlKey || Math.abs(delta) < 8 || performance.now() - wheel.current < 700) return
          wheel.current = performance.now()
          visit(page + Math.sign(delta), Math.sign(delta))
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          dragged.current = false
          pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const p = pointer.current
          if (!p || p.id !== e.pointerId) return
          const dx = e.clientX - p.x
          if (Math.hypot(dx, e.clientY - p.y) > 6) dragged.current = true
          if (!still() && count > 1 && dragged.current) {
            e.currentTarget.classList.add('is-pulling')
            e.currentTarget.style.translate = Math.tanh(dx / 260) * 8 + '% 0'
          }
        }}
        onPointerCancel={(e) => {
          pointer.current = null
          e.currentTarget.classList.remove('is-pulling')
          e.currentTarget.style.translate = ''
        }}
        onPointerUp={(e) => {
          const p = pointer.current
          if (!p || p.id !== e.pointerId) return
          pointer.current = null
          e.currentTarget.classList.remove('is-pulling')
          e.currentTarget.style.translate = ''
          const dx = e.clientX - p.x
          if (Math.abs(dx) > Math.max(35, Math.abs(e.clientY - p.y)))
            visit(page - Math.sign(dx), -Math.sign(dx))
        }}
      >
        {turn.previous !== undefined &&
          turn.previous < count &&
          turn.previous !== page &&
          !still() &&
          sheet(turn.previous, true)}
        {sheet(page)}
      </div>
      <div className="spread-foot">
        <div className="spread-caption">
          <strong>{lead.title}</strong>
          <a href={'#/dates/' + lead.date}>{lead.date.replaceAll('-', ' . ')}</a>
        </div>
        {count > 1 && (
          <>
            {count > 6 && (
              <div className="spread-seek ticks">
                <input
                  aria-label="跳至第几组"
                  type="range"
                  min="1"
                  max={count}
                  value={(seeking ?? page) + 1}
                  onPointerDown={() => {
                    play(false)
                    seek(page)
                  }}
                  onChange={(e) => {
                    const target = +e.target.value - 1
                    if (seeking === null) visit(target, Math.sign(target - page))
                    else seek(target)
                  }}
                  onPointerCancel={() => seek(null)}
                  onLostPointerCapture={() => seek(null)}
                  onBlur={() => seek(null)}
                  onPointerUp={(e) => {
                    // Commit once on release. Don't load every group along the way.
                    if (seeking === null) return
                    const target = +e.currentTarget.value - 1
                    seek(null)
                    visit(target, Math.sign(target - page))
                  }}
                />
              </div>
            )}
            <span className="spread-number" aria-live={running ? 'off' : 'polite'}>
              <span style={{ minWidth: ordinal(count).length + 'ch' }}>{ordinal((seeking ?? page) + 1)}</span>{' '}
              <i>/</i> {ordinal(count)}
            </span>
            <button aria-label="上一组" onClick={() => visit(page - 1, -1)}>
              <ArrowLeft />
            </button>
            <button
              className="spread-play"
              aria-label={running ? '暂停播放' : '自动播放'}
              onClick={() => play(!running)}
            >
              {running ? <Pause /> : <Play />}
            </button>
            <button aria-label="下一组" onClick={() => visit(page + 1, 1)}>
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    </section>
  )
}
