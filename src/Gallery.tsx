import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, LayoutGrid, GalleryHorizontal, Move, Scan, ArrowDown } from 'lucide-react'
import type { GalleryProps } from './types'
import './gallery.css'

function remember(values: object) {
  history.replaceState({ ...history.state, ...values }, '')
}
const pad = (v: number) => String(v).padStart(2, '0')
function Reel({ photos, open }: GalleryProps) {
  const size = photos.length
  const [position, setPos] = useState<number>(history.state?.position || 0)
  const [shift, drag] = useState(0)
  const dragStart = useRef<number | null>(null)
  const moved = useRef(false)
  const wheel = useRef(0)

  const wrap = (n: number) => ((n % size) + size) % size
  const index = wrap(position)
  const current = photos[index]
  function go(d: number) {
    if (size <= 1) return
    remember({ position: position + d })
    setPos(position + d)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open],.expanded') || e.target instanceof HTMLInputElement) return
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        go(['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  // Keep a five-frame window. Reusing absolute positions lets the passing exposures
  // keep their velocity across the seam between the last and first photograph.
  return (
    <div
      className="reel"
      onWheel={(e) => {
        const distance = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
        if (e.ctrlKey || Math.abs(distance) < 8 || performance.now() - wheel.current < 620) return
        wheel.current = performance.now()
        go(Math.sign(distance))
      }}
    >
      <div
        className={'rail ' + (current.width < current.height ? 'portrait ' : '') + (shift ? 'dragging' : '')}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          dragStart.current = e.clientX
          moved.current = false
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (dragStart.current === null) return
          const dx = e.clientX - dragStart.current
          if (Math.abs(dx) > 5) moved.current = true
          drag(Math.min(0.85, Math.max(-0.85, dx / (innerWidth * 0.64))))
        }}
        onPointerUp={() => {
          if (Math.abs(shift) > 0.08) go(-Math.sign(shift))
          dragStart.current = null
          drag(0)
        }}
        onPointerCancel={() => {
          dragStart.current = null
          drag(0)
        }}
      >
        {(size === 1 ? [0] : [-2, -1, 0, 1, 2]).map((offset) => {
          const p = photos[wrap(position + offset)]
          const dx = offset + shift
          const degrees = -Math.min(1, Math.max(-1, dx)) * 28
          const style = {
            transform:
              'translate(-50%,-50%) translate3d(' +
              dx * 122 +
              '%,0,' +
              -Math.abs(dx) * 24 +
              'vw) rotateY(' +
              degrees +
              'deg)',
            opacity: Math.max(0.08, 1 - Math.abs(dx) * 0.48),
          }
          return (
            <button
              key={position + offset}
              style={style}
              className="exposure"
              aria-label={offset === 0 ? '查看原幅 ' + p.title : offset < 0 ? '上一幅' : '下一幅'}
              tabIndex={offset === 0 ? 0 : -1}
              aria-hidden={offset !== 0}
              onClick={(e) => {
                if (moved.current && e.detail) return
                offset ? go(offset) : open(photos, index)
              }}
            >
              <img
                draggable="false"
                src={Math.abs(offset) > 1 ? p.thumb : p.src}
                alt={p.title}
                style={{
                  objectFit: !offset && p.width < p.height ? 'contain' : 'cover',
                  objectPosition: p.id === 'h2' ? '78% 50%' : p.id === 'h1' ? '65% 50%' : '50% 50%',
                }}
              />
              {!offset && <Scan size={24} strokeWidth={1.2} />}
            </button>
          )
        })}
      </div>
      <div className="reel-foot">
        <button aria-label="上一张作品" disabled={size < 2} onClick={() => go(-1)}>
          <ArrowLeft strokeWidth={1.2} />
        </button>
        <div key={position}>
          <h2>{current.title}</h2>
          <a href={'#/dates/' + current.date}>{current.date.replaceAll('-', ' . ')}</a>
        </div>
        <button aria-label="下一张作品" disabled={size < 2} onClick={() => go(1)}>
          <ArrowRight strokeWidth={1.2} />
        </button>
      </div>
      <div className="ticks">
        <span>{pad(index + 1)}</span>
        <input
          aria-label="跳至第几张"
          type="range"
          min="1"
          max={size}
          value={index + 1}
          onChange={(e) => go(+e.target.value - 1 - index)}
        />
        <span>{pad(size)}</span>
      </div>
    </div>
  )
}
function Doodle({ kind }: { kind: number }) {
  return (
    <svg
      className="doodle"
      viewBox="0 0 100 100"
      fill="none"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 0 ? (
        <g stroke="#edaa32">
          <path d="M49 24C15 18 14 79 50 75C84 73 81 22 49 24M47 13L46 2M73 18L81 8M84 41L96 38M80 67L90 74M64 83L69 95M36 85L32 96M16 71L6 77M13 48L2 45M21 22L10 14M39 43v4M59 42v4M40 57q10 12 19-1" />
        </g>
      ) : kind === 1 ? (
        <path stroke="#799cc3" d="M5 46L95 10L65 85L45 57L33 74L31 51L95 10L45 57M31 51L5 46M33 74L45 57" />
      ) : (
        <path
          stroke="#ce8163"
          d="M45 86C27 67 3 50 12 29C20 9 46 19 48 39C55 16 86 9 89 32C94 54 63 67 45 86"
        />
      )}
    </svg>
  )
}
function Wall({ photos, open }: GalleryProps) {
  const wall = useRef<HTMLDivElement>(null)
  const grip = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const moved = useRef(false)
  const [count, show] = useState<number>(history.state?.wallCount || 24)
  useLayoutEffect(() => {
    const el = wall.current!
    el.scrollLeft = history.state?.wallX || 0
    el.scrollTop = history.state?.wallY || 0
  }, [])
  return (
    <div
      className="wall"
      ref={wall}
      onScroll={(e) => {
        const el = e.currentTarget
        if (el.scrollTop + el.clientHeight > el.scrollHeight - 400 && count < photos.length) {
          show(count + 24)
          remember({ wallCount: count + 24 })
        }
        remember({ wallY: el.scrollTop, wallX: el.scrollLeft })
      }}
      onPointerDown={(e) => {
        moved.current = false
        if (e.pointerType !== 'mouse' || e.button !== 0) return
        const el = e.currentTarget
        grip.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const g = grip.current
        if (!g) return
        const dx = e.clientX - g.x,
          dy = e.clientY - g.y
        if (Math.hypot(dx, dy) > 4) moved.current = true
        e.currentTarget.scrollTo(g.left - dx, g.top - dy)
      }}
      onPointerUp={() => (grip.current = null)}
      onPointerCancel={() => (grip.current = null)}
    >
      <div
        className="tablecloth"
        style={{ '--cols': Math.min(5, Math.max(3, Math.ceil(photos.length / 3))) } as CSSProperties}
      >
        {photos.slice(0, count).map((p, i) => (
          <div
            className="pin"
            key={p.id}
            style={
              {
                '--tilt': [-7, 5, -4, 9, -3, 7, -6, 4][i % 8] + 'deg',
                '--delay': -(i % 5) * 1.3 + 's',
              } as CSSProperties
            }
          >
            <button
              className="instant"
              onClick={(e) => {
                if (!e.detail || !moved.current) open(photos, i)
              }}
            >
              <img loading="lazy" draggable="false" src={p.thumb} alt="" />
              <span>{p.title}</span>
              <small>{p.child}</small>
            </button>
            {i % 3 === 0 && <Doodle kind={(i / 3) % 3} />}
          </div>
        ))}
      </div>
    </div>
  )
}
function Index({ photos, open }: GalleryProps) {
  const [count, more] = useState<number>(history.state?.gridCount || 48)
  return (
    <div className="contact">
      {photos.slice(0, count).map((p, i) => (
        <button key={p.id} onClick={() => open(photos, i)}>
          <img loading="lazy" src={p.thumb} alt="" />
          <span>{p.title}</span>
        </button>
      ))}
      {photos.length > count && (
        <button
          className="load"
          onClick={() => {
            more(count + 48)
            remember({ gridCount: count + 48 })
          }}
        >
          继续浏览 <ArrowDown size={16} />
        </button>
      )}
    </div>
  )
}
export function Gallery({ photos, open, kids }: GalleryProps & { kids: boolean }) {
  const [grid, setGrid] = useState(!!history.state?.grid)
  const [author, choose] = useState<string>(history.state?.author || '')
  const names = Array.from(new Set(photos.map((p) => p.child).filter(Boolean)))
  const list = kids && author ? photos.filter((p) => p.child === author) : photos
  return (
    <section className={'gallery ' + (kids ? 'children' : 'mine') + (grid ? ' is-grid' : '')}>
      <div className="gallery-head">
        <h1>
          {kids ? '小小摄影师' : '我的镜头'}
          <em>{kids ? 'Through their eyes' : 'Through my eyes'}</em>
        </h1>
        {kids && (
          <select
            aria-label="选择小小摄影师"
            value={author}
            onChange={(e) => {
              const value = e.target.value
              remember({ author: value, wallX: 0, wallY: 0 })
              choose(value)
            }}
          >
            <option value="">全部作者</option>
            {names.map((name) => (
              <option value={name} key={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            setGrid(!grid)
            remember({ grid: !grid })
            window.scrollTo(0, 0)
          }}
          aria-label={grid ? '返回展厅' : '全部作品'}
        >
          {grid ? <GalleryHorizontal /> : <LayoutGrid />}
          <span>{grid ? '返回展厅' : '全部作品'}</span>
        </button>
      </div>
      {!list.length ? (
        <p className="empty">还没有作品</p>
      ) : grid ? (
        <Index photos={list} open={open} />
      ) : kids ? (
        <>
          <Wall key={author} photos={list} open={open} />
          <div className="wall-caption">
            <Move size={16} /> 拖动画布 · 轻触看原幅
          </div>
        </>
      ) : (
        <Reel photos={photos} open={open} />
      )}
    </section>
  )
}
