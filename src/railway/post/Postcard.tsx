import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Download,
  Moon,
  Ratio,
  RotateCcw,
  Stamp,
  Sun,
  CirclePlay,
  CirclePause,
  Film,
  X,
} from 'lucide-react'
import { cue } from '../../cue'
import { sceneStyle } from '../../scene'
import { clamp, quiet } from '../../useTrack'
import { Lens } from './Lens'
import { LivingCard, useCardFilm } from './LivingCard'
import { scenery, type Scene } from './scene'
import {
  corner,
  frame,
  impression,
  lettering,
  place,
  printPng,
  sealSize,
  stock,
  type Picture,
  type Point,
} from './paper'
import type { Stop } from './WindowKey'
import './postcard.css'

const fileName = '小小的镜头·海边明信片.png'
type Props = Stop & { close: () => void }

export default function Postcard({ day, night, close }: Props) {
  const desk = useRef<HTMLDialogElement>(null)
  const print = useRef<HTMLCanvasElement>(null)
  const mark = useRef<HTMLCanvasElement>(null)
  const shutter = useRef<HTMLButtonElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const moment = useRef(0)
  const [plates, load] = useState<Scene>()
  const [retry, attempt] = useState(0)
  const [lost, fail] = useState(false)
  const [view, compose] = useState(() => ({ night, focus: 50, portrait: innerWidth < innerHeight }))
  const [picture, expose] = useState<Picture>()
  const [pressed, press] = useState(false)
  const [spot, setSpot] = useState<Point | undefined>(corner)
  const [failed, report] = useState(false)
  const [printing, save] = useState(false)
  const film = useCardFilm(picture, spot, print, mark)
  const { still } = film
  const saving = printing || film.busy
  const movie = film.active && film.supported
  const [png, ready] = useState('')
  const latest = useRef(0)
  const stockSize = stock(view.portrait)
  const loading = !plates || !!plates.stars !== view.night
  const canShoot = !loading && !pressed && !picture && !lost
  useLayoutEffect(() => {
    const el = desk.current!
    const lostSurface = (event: Event) => {
      if (event.target instanceof HTMLCanvasElement && event.target.classList.contains('card-moving')) {
        still()
        return
      }
      latest.current++
      ready('')
      press(false)
      expose(undefined)
      load(undefined)
      fail(true)
    }
    el.addEventListener('contextlost', lostSurface, true)
    el.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    return () => {
      el.removeEventListener('contextlost', lostSurface, true)
      el.close()
      latest.current++
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [still])
  useEffect(() => {
    let active = true
    fail(false)
    Promise.all([scenery(day, view.night), lettering()]).then(
      ([next]) => {
        if (active) load(next)
      },
      () => {
        if (active) fail(true)
      },
    )
    return () => {
      active = false
    }
  }, [day, view.night, retry])
  useEffect(
    () => () => {
      if (png) URL.revokeObjectURL(png)
    },
    [png],
  )
  useEffect(() => {
    if (!pressed || !plates) return
    const timer = setTimeout(
      () => {
        expose({ art: plates, view, at: moment.current })
        press(false)
      },
      quiet() ? 0 : 168,
    )
    return () => clearTimeout(timer)
  }, [pressed, plates, view])
  useLayoutEffect(() => {
    if (!picture) return
    try {
      frame(print.current!, picture)
      impression(mark.current!, day)
      action.current?.focus({ preventScroll: true })
    } catch {
      expose(undefined)
      fail(true)
      return
    }
    const timer = setTimeout(() => cue('seal', 0.55), quiet() ? 0 : 660)
    return () => clearTimeout(timer)
  }, [picture, day])
  function steer(next: number) {
    if (!canShoot) return
    const focus = clamp(Math.round(next * 10) / 10, 0, 100)
    compose((prev) => (prev.focus === focus ? prev : { ...prev, focus }))
  }
  function take() {
    if (!canShoot) return
    cue('slide', 0.6)
    setSpot(corner)
    press(true)
  }
  function clearFile() {
    latest.current++
    ready('')
    report(false)
  }
  function retake() {
    if (saving) return
    clearFile()
    expose(undefined)
    cue('paper', 0.36)
    requestAnimationFrame(() => shutter.current?.focus({ preventScroll: true }))
  }
  function stamp(p?: Point, animate = true) {
    if (saving || !picture) return
    clearFile()
    setSpot(p)
    if (!animate) return
    cue(p ? 'seal' : 'paper', 0.42)
    const el = mark.current!
    el.dataset.placed = ''
    el.getAnimations().forEach((a) => a.cancel())
    if (p && !quiet())
      el.animate(
        [
          { transform: 'rotate(6deg) scale(1.72)', opacity: 0 },
          { transform: 'scale(.93)', opacity: 1, offset: 0.6 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 355, easing: 'cubic-bezier(.16,.7,.23,1)' },
      )
  }
  async function keep() {
    if (!picture || saving) return
    save(true)
    report(false)
    const token = ++latest.current
    try {
      const blob = png ? null : await printPng(print.current!, mark.current!, spot)
      if (!desk.current?.open || token !== latest.current || document.hidden) return
      const link = document.createElement('a')
      link.href = blob ? URL.createObjectURL(blob) : png
      link.download = fileName
      ready(link.href)
      desk.current.append(link)
      link.click()
      link.remove()
    } catch {
      report(true)
    } finally {
      save(false)
    }
  }
  const ratio = picture ? stockSize.width / stockSize.height : view.portrait ? 2 / 3 : 3 / 2
  return createPortal(
    <dialog
      ref={desk}
      aria-label="窗外的明信片"
      className="postcard"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      data-printed={picture ? '' : undefined}
      data-pressed={pressed ? '' : undefined}
      data-portrait={view.portrait ? '' : undefined}
      data-evening={view.night ? '' : undefined}
      onKeyDown={(e) => {
        if (e.metaKey || e.altKey || e.ctrlKey || e.nativeEvent.isComposing) return
        if (!picture) {
          if (!(e.target instanceof HTMLInputElement) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault()
            steer(view.focus + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 2))
          }
          if (e.key.toLowerCase() === 'r' && !e.repeat) take()
        } else if (
          !saving &&
          (e.target === print.current?.parentElement ||
            (e.target === action.current && !(movie ? film.ready : png)))
        ) {
          if (!e.key.startsWith('Arrow')) return
          e.preventDefault()
          const p = spot ?? corner
          const step = e.shiftKey ? 0.15 : 0.035
          stamp(
            place(
              p.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0),
              p.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0),
              p.turn,
            ),
            false,
          )
        }
      }}
    >
      <header>
        <button onClick={close} type="button" aria-label="回到车窗">
          <ArrowLeft /> <span>回到车窗</span>
        </button>
        <h2>{film.active ? '十秒海风' : '窗外的明信片'}</h2>
        <div className="card-time">
          <time dateTime={day}>{day.replaceAll('-', ' . ')}</time>
          {picture && (
            <button
              type="button"
              className="card-motion-key"
              disabled={saving}
              onClick={film.toggle}
              title={film.active ? '回到静态明信片' : '预览会动的明信片'}
            >
              {film.active ? <CirclePause /> : <CirclePlay />}
              {film.active ? '看照片' : '动起来'}
            </button>
          )}
        </div>
      </header>
      <div className="card-bed" style={sceneStyle({ '--frame': ratio })}>
        <div className="card-stage">
          {lost ? (
            <div className="post-fault" role="alert">
              风景暂时没有显影
              <button onClick={() => attempt((n) => n + 1)} type="button">
                重新取景
              </button>
            </div>
          ) : picture ? (
            <button
              className="card-paper"
              disabled={saving}
              aria-label="在明信片上盖邮戳，可按方向键移动"
              type="button"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                if (!e.detail) {
                  stamp(spot ? undefined : corner)
                  return
                }
                const x = (e.clientX - r.left) / r.width
                stamp(place(x, (e.clientY - r.top) / r.height, x > 0.5 ? -13 : 9))
              }}
            >
              <canvas ref={print} aria-hidden />
              {film.active && <LivingCard picture={picture} paused={film.busy} unavailable={still} />}
              <canvas
                ref={mark}
                aria-hidden
                className="post-mark"
                hidden={!spot}
                style={{
                  width: (100 * sealSize) / stockSize.width + '%',
                  left: 100 * (spot?.x ?? 0) + '%',
                  top: 100 * (spot?.y ?? 0) + '%',
                  rotate: (spot?.turn ?? 0) + 'deg',
                }}
              />
            </button>
          ) : (
            <>
              {plates && !loading && (
                <Lens
                  view={view}
                  art={plates}
                  moment={moment}
                  steer={steer}
                  still={pressed}
                  unavailable={() => fail(true)}
                />
              )}
              {loading && (
                <div className="post-fault" role="status">
                  正在取景…
                </div>
              )}
              <b className="card-gate" aria-hidden />
            </>
          )}
        </div>
      </div>
      <footer>
        <div className="card-cue">
          {picture ? (
            <span role="status" aria-live={film.busy ? 'off' : 'polite'}>
              {film.busy ? (
                <span
                  className="card-progress"
                  role="progressbar"
                  aria-label="生成短片"
                  aria-valuenow={film.progress}
                  style={sceneStyle({ '--done': film.progress + '%' })}
                >
                  正在生成 {film.progress}% · 请保持页面打开
                </span>
              ) : movie || (film.active && !png && !printing && !failed) ? (
                film.note
              ) : failed ? (
                '明信片未生成，请重试'
              ) : png ? (
                <a href={png} download={fileName}>
                  明信片已生成，再次下载
                </a>
              ) : film.previewFailed ? (
                '动态预览暂不可用，仍可保存明信片'
              ) : (
                <>
                  {spot ? '轻点画面，换个位置盖邮戳' : '轻点画面盖邮戳'}
                  <span className="card-arrows">，也可用方向键移动</span>
                </>
              )}
            </span>
          ) : (
            <>
              <label className="post-span">
                <input
                  type="range"
                  aria-label="左右取景"
                  min={0}
                  step=".1"
                  max={100}
                  value={view.focus}
                  disabled={!canShoot}
                  onChange={(e) => steer(e.currentTarget.valueAsNumber)}
                />
              </label>
              <span>左右拖动取景，快门只拍窗外插画</span>
            </>
          )}
        </div>
        {picture ? (
          <div className="card-keys">
            <button type="button" disabled={saving} onClick={retake}>
              <RotateCcw />
              重拍
            </button>
            <button
              className="post-save"
              type="button"
              aria-busy={printing}
              data-cancel={film.busy || undefined}
              aria-disabled={printing}
              ref={action}
              onClick={
                movie
                  ? (event) => {
                      if (!film.busy || event.detail <= 1) void film.create()
                    }
                  : keep
              }
            >
              {film.busy ? <X /> : movie && !film.ready ? <Film /> : <Download />}
              {movie ? film.label : printing ? '正在生成' : '保存明信片'}
            </button>
            <button type="button" disabled={saving} onClick={() => stamp(spot ? undefined : corner)}>
              <Stamp />
              {spot ? '去邮戳' : '盖邮戳'}
            </button>
          </div>
        ) : (
          <div className="card-keys">
            <button
              type="button"
              disabled={pressed}
              onClick={() => compose((v) => ({ ...v, portrait: !v.portrait }))}
            >
              <Ratio />
              {view.portrait ? '切横幅' : '切竖幅'}
            </button>
            <button
              className="post-shutter"
              type="button"
              disabled={!canShoot}
              ref={shutter}
              title="按下快门（R）"
              aria-label="按下快门"
              aria-keyshortcuts="R"
              onClick={take}
            >
              <span aria-hidden />
            </button>
            <button
              type="button"
              disabled={pressed}
              onClick={() => compose((v) => ({ ...v, night: !v.night }))}
            >
              {view.night ? <Sun /> : <Moon />}
              {view.night ? '日光' : '夜色'}
            </button>
          </div>
        )}
      </footer>
    </dialog>,
    document.getElementById('root')!,
  )
}
