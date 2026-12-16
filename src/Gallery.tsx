import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  LayoutGrid,
  Moon,
  Sun,
  GalleryHorizontal,
  PanelsTopLeft,
  Scan,
  Wind,
  Landmark,
  Palette,
  Pin,
} from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import './gallery.css'
import { GalleryPrint, ReflectedLight } from './GalleryPrint'
import PhotoWall from './PhotoWall'
import Spreads from './Spreads'
import LightHall from './LightHall'
import DryingLine from './DryingLine'
import ColorStudy from './ColorStudy'
import Contact from './Contact'
import { Scenes } from './scene'
import { mod } from './useTrack'

function remember(values: object) {
  history.replaceState({ ...history.state, ...values }, '')
}
const pad = (v: number) => String(v).padStart(2, '0')
function Reel({ photos, open }: GalleryProps) {
  const size = photos.length
  const [position, setPos] = useState<number>(history.state?.position || 0)
  const [shift, drag] = useState(0)
  const [motion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [seeking, seek] = useState<number | null>(null)
  const dragStart = useRef<{ x: number; y: number; id: number } | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  const wheel = useRef(-Infinity)

  const wrap = (n: number) => ((n % size) + size) % size
  const index = wrap(position)
  const current = photos[index]
  const dated = current.title.startsWith(current.date)
  const link = '#/dates/' + current.date
  function go(d: number) {
    if (size <= 1 || !d) return
    if (document.activeElement?.classList.contains('exposure')) {
      requestAnimationFrame(() =>
        rail.current
          ?.querySelector<HTMLButtonElement>('.exposure[tabindex="0"]')
          ?.focus({ preventScroll: true }),
      )
    }
    remember({ position: position + d })
    setPos(position + d)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open],.expanded') ||
        e.target instanceof HTMLInputElement
      )
        return
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        go((e.key === 'Home' ? 0 : size - 1) - index)
      }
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
      <ReflectedLight photo={current} />
      <div
        ref={rail}
        className={'rail' + (shift ? ' dragging' : '')}
        style={{ '--lead': current.width / current.height } as CSSProperties}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          dragStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
          moved.current = false
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const start = dragStart.current
          if (!start || start.id !== e.pointerId) return
          const dx = e.clientX - start.x
          if (Math.hypot(dx, e.clientY - start.y) > 5) moved.current = true
          if (size > 1 && moved.current && !motion.matches)
            drag(Math.min(0.85, Math.max(-0.85, dx / (innerWidth * 0.72))))
        }}
        onPointerUp={(e) => {
          const start = dragStart.current
          if (!start || start.id !== e.pointerId) return
          const dx = e.clientX - start.x
          if (Math.abs(dx) > Math.max(Math.min(innerWidth * 0.08, 55), Math.abs(e.clientY - start.y))) {
            moved.current = true
            go(-Math.sign(dx))
          }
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
            '--ratio': p.width / p.height,
            '--dx': dx,
            transform:
              'translate(-50%,-50%) translate3d(calc(var(--dx) * var(--step)),0,' +
              -Math.abs(dx) * 24 +
              'vw) rotateY(' +
              degrees +
              'deg)',
            opacity: Math.max(0, 1 - Math.abs(dx) * 0.55),
          } as CSSProperties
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
              <GalleryPrint photo={p} sharp={!offset} sizes="(orientation: portrait) 84vw, 69vw" />
              {!offset && <Scan size={24} strokeWidth={1.2} />}
            </button>
          )
        })}
      </div>
      <div className="reel-foot">
        <button aria-label="上一张作品" disabled={size < 2} onClick={() => go(-1)}>
          <ArrowLeft strokeWidth={1.2} />
        </button>
        <div aria-live="polite" aria-atomic="true">
          <h2 key={current.id}>{dated ? <a href={link}>{current.title}</a> : current.title}</h2>
          {current.caption && current.caption !== current.title && (
            <p key={current.caption}>{current.caption}</p>
          )}
          {!dated && <a href={link}>{current.date.replaceAll('-', ' . ')}</a>}
        </div>
        <button aria-label="下一张作品" disabled={size < 2} onClick={() => go(1)}>
          <ArrowRight strokeWidth={1.2} />
        </button>
      </div>
      <div className="ticks">
        <span>{pad((seeking ?? index) + 1)}</span>
        <input
          aria-label="跳至第几张"
          aria-valuetext={(seeking ?? index) + 1 + ' / ' + size + '，' + photos[seeking ?? index]?.title}
          type="range"
          min="1"
          max={size}
          value={(seeking ?? index) + 1}
          disabled={size < 2}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            seek(index)
          }}
          onChange={(e) => {
            const target = +e.target.value - 1
            if (seeking === null) go(target - index)
            else seek(target)
          }}
          onPointerUp={(e) => {
            // Only fetch the selected photo after the ruler is released.
            seek(null)
            go(+e.currentTarget.value - 1 - index)
          }}
          onPointerCancel={() => seek(null)}
        />
        <span>{pad(size)}</span>
      </div>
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

const childrenModes = [
  { path: '#/kids', icon: Wind, label: '晒照片', description: '晾在风里的照片' },
  { path: '#/kids/wall', icon: Pin, label: '画布', description: '在方格纸上自由浏览' },
  { path: '#/kids/colors', icon: Palette, label: '拾色', description: '在照片里挑一种颜色，寻找相近的作品' },
  { path: '#/kids/index', icon: LayoutGrid, label: '总览', description: '全部作品' },
]
const teacherModes = [
  { path: '#/teacher', icon: Landmark, label: '光廊', description: '在光影里漫游' },
  { path: '#/teacher/single', icon: GalleryHorizontal, label: '单幅', description: '逐幅欣赏' },
  { path: '#/teacher/spreads', icon: PanelsTopLeft, label: '组照', description: '一组一组地看' },
  { path: '#/teacher/index', icon: LayoutGrid, label: '总览', description: '全部作品' },
]

export function Gallery({
  photos,
  open,
  kids,
  selection,
}: GalleryProps & { kids: boolean; selection: string }) {
  const modes = kids ? childrenModes : teacherModes
  const current = modes.find((m) => m.path.split('/')[2] === selection) ?? modes[0]
  const grid = selection === 'index'
  const spread = !kids && selection === 'spreads'
  const wall = kids && selection === 'wall'
  const hall = current.path === '#/teacher'
  const colors = kids && selection === 'colors'
  const airing = kids && !grid && !wall && !colors
  const [dimmed, dim] = useState(!kids && !grid && !!history.state?.dimmed)
  function setLight(value: boolean) {
    remember({ dimmed: value })
    dim(value)
  }
  useEffect(() => {
    if (!dimmed) return
    function exit(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setLight(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [dimmed])
  const [author, choose] = useState<string>(history.state?.author || '')
  const names = photographers(kids ? photos : [])
  const active = names.has(author) ? author : ''
  const list = active ? photos.filter((p) => authorKey(p) === active) : photos
  return (
    <section
      className={
        'gallery ' +
        (kids ? 'children' : 'mine') +
        (hall ? ' salon' : '') +
        (colors ? ' pigments' : '') +
        (airing ? ' airing' : '') +
        (grid ? ' is-grid' : '') +
        (dimmed ? ' dimmed' : '')
      }
    >
      <div className="gallery-head">
        <h1>
          {kids ? '小小摄影师' : '我的镜头'}
          <em>{kids ? 'Through their eyes' : 'Through my eyes'}</em>
        </h1>
        {kids && names.size > 0 && (
          <select
            aria-label="选择小小摄影师"
            value={active}
            onChange={(e) => {
              const value = e.target.value
              remember({
                author: value,
                position: 0,
                wallX: 0,
                wallY: 0,
                wallZoom: 1,
                wallTarget: undefined,
              })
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
        <Scenes
          choices={modes}
          active={current.path}
          state={(path) => {
            const centered =
              wall && history.state?.wallTarget
                ? list.findIndex((p) => p.id === history.state.wallTarget)
                : -1
            const index = centered < 0 ? mod(history.state?.position || 0, list.length || 1) : centered
            return {
              dimmed: dimmed && !path.endsWith('/index'),
              wallTarget: list[index]?.id,
              position: index,
            }
          }}
        >
          {!kids && !grid && (
            <button
              className="gallery-lamp"
              aria-label={dimmed ? '开灯' : '熄灯'}
              title={dimmed ? '开灯，显示导航（Esc）' : '熄灯，专注欣赏'}
              onClick={() => setLight(!dimmed)}
            >
              {dimmed ? <Sun /> : <Moon />}
              <span>{dimmed ? '开灯' : '熄灯'}</span>
            </button>
          )}
        </Scenes>
      </div>
      {!list.length ? (
        <p className="empty">还没有作品</p>
      ) : grid ? (
        <Contact key={active} photos={list} open={open} />
      ) : hall ? (
        <LightHall dark={dimmed} photos={list} open={open} />
      ) : colors ? (
        <ColorStudy key={active} photos={list} open={open} />
      ) : airing ? (
        <DryingLine key={active} photos={list} open={open} />
      ) : wall ? (
        <PhotoWall key={active} photos={list} open={open} />
      ) : spread ? (
        <Spreads photos={photos} open={open} />
      ) : (
        <Reel photos={photos} open={open} />
      )}
    </section>
  )
}
