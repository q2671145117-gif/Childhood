import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  LayoutGrid,
  GalleryHorizontal,
  PanelsTopLeft,
  Scan,
  ArrowDown,
} from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import './gallery.css'
import PhotoWall from './PhotoWall'
import Spreads from './Spreads'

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
                  objectPosition:
                    !p.cloud && p.id === 'h2' ? '78% 50%' : !p.cloud && p.id === 'h1' ? '65% 50%' : '50% 50%',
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
const authorKey = (photo: Photo) => (photo.cloud ? photo.photographer?.id : photo.child)

function photographers(photos: Photo[]) {
  const names = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const photo of photos) {
    const id = authorKey(photo)
    if (!id || !photo.child || names.has(id)) continue
    const number = (counts.get(photo.child) ?? 0) + 1
    counts.set(photo.child, number)
    names.set(id, number === 1 ? photo.child : photo.child + '（' + number + '）')
  }
  return names
}

export function Gallery({ photos, open, kids }: GalleryProps & { kids: boolean }) {
  const [grid, setGrid] = useState(!!history.state?.grid)
  const [spread, setSpread] = useState(!kids && !!history.state?.spreadMode)
  function setView(mode: 'reel' | 'spread' | 'grid') {
    setGrid(mode === 'grid')
    setSpread(mode === 'spread')
    remember({ grid: mode === 'grid', spreadMode: mode === 'spread' })
    window.scrollTo(0, 0)
  }
  const [author, choose] = useState<string>(history.state?.author || '')
  const names = photographers(kids ? photos : [])
  const active = names.has(author) ? author : ''
  const list = active ? photos.filter((p) => authorKey(p) === active) : photos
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
            value={active}
            onChange={(e) => {
              const value = e.target.value
              remember({ author: value, wallX: 0, wallY: 0, wallZoom: 1, gridCount: 48 })
              choose(value)
            }}
          >
            <option value="">全部作者</option>
            {[...names].map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {kids ? (
          <button onClick={() => setView(grid ? 'reel' : 'grid')} aria-label={grid ? '返回展厅' : '全部作品'}>
            {grid ? <GalleryHorizontal /> : <LayoutGrid />}
            <span>{grid ? '返回展厅' : '全部作品'}</span>
          </button>
        ) : (
          <div className="gallery-modes" role="group" aria-label="浏览方式">
            <button aria-pressed={!spread && !grid} onClick={() => setView('reel')}>
              <GalleryHorizontal />
              单幅
            </button>
            <button aria-label="组照" aria-pressed={spread} onClick={() => setView('spread')}>
              <PanelsTopLeft />
              组照
            </button>
            <button aria-label="全部作品" aria-pressed={grid} onClick={() => setView('grid')}>
              <LayoutGrid />
              总览
            </button>
          </div>
        )}
      </div>
      {!list.length ? (
        <p className="empty">还没有作品</p>
      ) : grid ? (
        <Index photos={list} open={open} />
      ) : kids ? (
        <PhotoWall key={active} photos={list} open={open} />
      ) : spread ? (
        <Spreads photos={photos} open={open} />
      ) : (
        <Reel photos={photos} open={open} />
      )}
    </section>
  )
}
