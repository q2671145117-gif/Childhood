import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { ChevronLeft, ChevronRight, Play, X, ScanLine } from 'lucide-react'
import type { Carousel } from './DialButton'
import { dialogBack } from '../filmLab/dialogBack'
import { ordinal } from '../ExhibitTools'
import { cue } from '../cue'
import { canPrefetch } from '../network'
import { Proof } from '../Proof'
import { fitKeypad } from './fitKeypad'
import { mountedPhoto, useMounted } from './useMounted'
import { bearing, findTurn, offset, stops, twist, windows, wrap } from './dialMath'
import type { Photo } from '../types'
import { sceneStyle } from '../scene'
import './dial.css'

function WindowGlass({
  item,
  table,
  index,
  busy,
  project,
  valid,
}: Pick<Carousel, 'table' | 'index'> & { item: Photo; busy: boolean; project: () => void; valid: boolean }) {
  const target = useMounted(item, index, table, 540)
  const [state, status] = useState<'waiting' | 'load' | 'ready' | 'failed'>('waiting')
  useLayoutEffect(() => {
    const canvas = target.current!
    const watch = () => {
      if (canvas.hasAttribute('data-lit')) status('ready')
    }
    const observer = new MutationObserver(watch)
    observer.observe(canvas, { attributes: true, attributeFilter: ['data-lit'] })
    watch()
    return () => observer.disconnect()
  }, [target])
  // Only request a distant thumbnail when the wheel has come to rest.
  // During a drag and on metered visits the date remains a usable label.
  useEffect(() => {
    if (state !== 'waiting' || busy || !item.thumb || item.thumb === item.src || !canPrefetch()) return
    const timer = window.setTimeout(() => {
      if (document.hidden || target.current?.hasAttribute('data-lit') || !canPrefetch()) return
      const mounted = mountedPhoto(table.current, index)
      if (!mounted || mounted.complete) status('load')
    }, 410)
    return () => clearTimeout(timer)
  }, [state, busy, item, target, table, index])
  const [loaded, setLoaded] = useState(false)
  const ready = state === 'ready'
  const label = state === 'failed' ? '重试小样' : state === 'load' ? '显影中' : '看小样'
  return (
    <button
      type="button"
      className="glass-key"
      disabled={busy || !valid}
      aria-label={ready ? '放到银幕上' : undefined}
      aria-describedby="dial-caption"
      aria-busy={state === 'load' || undefined}
      onClick={() => {
        if (ready) project()
        else if (state !== 'load') status('load')
      }}
    >
      {!ready && (
        <span className="glass-back">
          <i>{item.date.slice(0, 4)}</i>
          <strong>{item.date.slice(5).replace('-', '.')}</strong>
          <span>{label}</span>
        </span>
      )}
      <canvas ref={target} aria-hidden />
      {(state === 'load' || loaded) && (
        <Proof
          photo={item}
          alt=""
          draggable={false}
          decoding="async"
          data-lit={loaded || undefined}
          src={item.thumb}
          onLoad={() => {
            setLoaded(true)
            status('ready')
          }}
          onError={() => {
            setLoaded(false)
            status('failed')
          }}
        />
      )}
      <span className="glass-reflection" />
    </button>
  )
}

const Engine = memo(function Engine() {
  return (
    <svg viewBox="-240 -240 480 480" className="dial-brass" fill="none" aria-hidden>
      <defs>
        <linearGradient id="reelGold" x1=".14" y1="0" x2=".5" y2="1">
          {['#fce3a6', '#ffd398', '#835931', '#393526', '#afa583', '#efe2bc'].map((v, i) => (
            <stop key={v} offset={i / 5} stopColor={v} />
          ))}
        </linearGradient>
        <linearGradient id="reelInk" x1="0" x2=".75" y1=".15" y2=".9">
          <stop stopColor="#6b7560" />
          <stop offset=".18" stopColor="#3e5046" />
          <stop offset=".6" stopColor="#1e3332" />
          <stop offset="1" stopColor="#081513" />
        </linearGradient>
        <radialGradient id="reelSlate" cx=".32" cy=".13" r=".87">
          <stop stopColor="#474237" />
          <stop offset=".32" stopColor="#242821" />
          <stop offset="1" stopColor="#111b1b" />
        </radialGradient>
      </defs>
      <circle r="234" fill="#0c1311" stroke="#181b17" strokeWidth="9" />
      <circle r="233" fill="url(#reelInk)" stroke="url(#reelGold)" strokeWidth="5" />
      <circle r="228" stroke="#060b0a" strokeWidth="3" />
      <circle r="212" stroke="url(#reelGold)" strokeWidth="1.5" />
      <circle r="209" fill="url(#reelSlate)" stroke="#131510" strokeWidth="5" />
      <circle r="163" stroke="url(#reelGold)" strokeWidth="2" opacity=".9" />
      <circle r="160" fill="#080e0e" stroke="#000" />
      <circle r="153" fill="url(#reelInk)" stroke="url(#reelGold)" strokeWidth="6" />
      <circle r="147" stroke="#141c1a" strokeWidth="2" />
      <circle r="142" stroke="url(#reelGold)" strokeWidth="1.5" opacity=".82" />
      <path d="M -64 -112 Q 0 -142 64 -112M -64 112 Q 0 142 64 112" stroke="#d3c185" strokeWidth="1.3" />
      {[-1, 1].map((s) => (
        <g key={s} transform={'translate(0 ' + s * 111 + ')'}>
          <path d="M0 -10Q1 -1 7 0Q1 1 0 10Q-1 1 -7 0Q-1 -1 0 -10" fill="#f8d583" />
          <circle cx="17" r="1.4" fill="#ffe9b6" />
          <circle cx="-17" r="1.4" fill="#ffe9b6" />
        </g>
      ))}
      {[45, 135, 225, 315].map((d) => (
        <g key={d} transform={'rotate(' + d + ') translate(0,-135)'}>
          <circle r="4.5" stroke="#0b0f0d" fill="url(#reelGold)" strokeWidth="2" />
          <path d="M-2.7 -2L2.7 2" stroke="#372315" strokeWidth="1.5" />
        </g>
      ))}
    </svg>
  )
})
const Grooves = memo(function Grooves({ count }: { count: number }) {
  return (
    <svg viewBox="-240 -240 480 480" aria-hidden className="record-grooves" fill="none">
      <circle
        r="220"
        stroke="#070d09"
        strokeWidth="10"
        strokeDasharray="1.6 3.4"
        pathLength="1080"
        transform="rotate(-.65)"
      />
      <circle
        r="220"
        stroke="#fbe5a8"
        opacity=".7"
        strokeWidth="7"
        strokeDasharray="1.06 3.94"
        pathLength="1080"
      />
      <circle
        r="170"
        stroke="#b7b18c"
        opacity=".68"
        strokeWidth="5"
        strokeDasharray="2 8"
        pathLength={count * 80}
      />
      {Array.from({ length: count }, (_, k) => (
        <path
          key={k}
          transform={'rotate(' + ((k + 0.5) * 360) / count + ')'}
          d="M1 -201V-183"
          stroke="#64563b"
          strokeWidth="1.5"
        />
      ))}
    </svg>
  )
})

type Contact = {
  id: number
  x: number
  y: number
  cx: number
  cy: number
  start: number
  prev: number
  moving: boolean
  tapped: number
  raw: number
  dead: boolean
}
export default function Dial({ photos, index, table, select, close }: Carousel & { close: () => void }) {
  const [source] = useState(photos)
  const modal = useRef<HTMLDialogElement>(null)
  const dial = useRef<HTMLDivElement>(null)
  const contact = useRef<Contact | null>(null)
  const done = useRef(false)
  const count = photos.length
  const size = windows(count)
  const arc = 360 / size
  const page = Math.min(size, Math.ceil(count / 3))
  const [turn, rotate] = useState(index)
  const [moving, drag] = useState(false)
  const [jump, cut] = useState(false)
  const [editing, type] = useState<string>()
  const [scrub, seek] = useState(false)
  const state = useRef(index)
  const lastSound = useRef(0)
  const pending = useRef<number>(0)
  const chosen = wrap(Math.round(turn), count)
  const photo = photos[chosen]
  const valid = editing == null || (/^\d+$/.test(editing) && +editing > 0 && +editing <= count)
  function finish(commit = false, run = false) {
    if (done.current || (commit && !valid)) return
    done.current = true
    if (commit && photos === source && photo) {
      select(chosen, run)
      cue('seal')
    }
    close()
  }
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    const release = fitKeypad(node)
    dial.current?.focus({ preventScroll: true })
    window.dispatchEvent(new Event('exhibit-dialog'))
    return () => {
      cancelAnimationFrame(pending.current)
      release()
      node.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  useLayoutEffect(() => {
    if (source !== photos) finish()
  }, [photos, source])
  function position(value: number, direct = false, typed = false) {
    const before = state.current
    if (!typed) type(undefined)
    const sound = performance.now()
    if (Math.round(value) !== Math.round(before) && sound - lastSound.current >= 93) {
      cue('slide', 0.24)
      lastSound.current = sound
    }
    cut(direct || Math.abs(value - before) * arc > 180)
    state.current = value
    rotate(value)
  }
  const step = (delta: number) => position(Math.round(state.current) + delta)
  const go = (to: number, direct = false, typed = false) =>
    position(findTurn(Math.round(state.current), to, count), direct, typed)
  useEffect(() => {
    const node = dial.current
    if (!node) return
    let roll = 0,
      last = -Infinity,
      moved = -Infinity
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || contact.current || e.defaultPrevented) return
      e.preventDefault()
      const now = performance.now()
      const delta =
        (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1)
      if (now - moved > 200 || delta * roll < 0) roll = 0
      moved = now
      roll += delta
      if (Math.abs(roll) >= 35 && now - last > 70) {
        step(Math.sign(roll))
        roll = 0
        last = now
      }
    }
    node.addEventListener('wheel', wheel, { passive: false })
    const releaseRail = () => seek(false)
    const reset = () => {
      releaseRail()
      if (!contact.current) return
      const original = contact.current.start
      contact.current = null
      cancelAnimationFrame(pending.current)
      drag(false)
      position(original, true)
    }
    window.addEventListener('pointerup', releaseRail)
    window.addEventListener('pointercancel', releaseRail)
    window.addEventListener('resize', reset)
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      node.removeEventListener('wheel', wheel)
      window.removeEventListener('pointerup', releaseRail)
      window.removeEventListener('pointercancel', releaseRail)
      window.removeEventListener('resize', reset)
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [count])
  function key(e: KeyboardEvent) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.nativeEvent.isComposing || contact.current) return
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        step(-1)
        break
      case 'ArrowRight':
      case 'ArrowUp':
        step(1)
        break
      case 'PageUp':
        step(page)
        break
      case 'PageDown':
        step(-page)
        break
      case 'Home':
        go(0)
        break
      case 'End':
        go(count - 1)
        break
      case 'Enter':
      case ' ':
        finish(true)
        break
      default:
        return
    }
    e.preventDefault()
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary || contact.current) return
    const r = e.currentTarget.getBoundingClientRect()
    const cx = r.left + r.width / 2,
      cy = r.top + r.height / 2
    const dx = e.clientX - cx,
      dy = e.clientY - cy
    const start = Math.round(state.current)
    // A second press can land while the motor is still settling. Read its
    // angle once on contact, without forcing layout during the drag.
    const surface = e.currentTarget.firstElementChild!
    const matrix = getComputedStyle(surface).transform
    const m = matrix === 'none' ? undefined : new DOMMatrixReadOnly(matrix)
    const dialAngle = m ? Math.atan2(m.b, m.a) * (180 / Math.PI) : -start * arc
    const drift = twist(-start * arc, dialAngle) / arc
    const angle = bearing(dx, dy)
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    contact.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      cx,
      cy,
      start,
      tapped: start + offset(angle / arc - drift, size),
      raw: start - drift,
      prev: angle,
      moving: false,
      dead: false,
    }
  }
  function motion(e: PointerEvent<HTMLDivElement>) {
    const hand = contact.current
    if (!hand || e.pointerId !== hand.id) return
    if (!hand.moving && Math.hypot(e.clientX - hand.x, e.clientY - hand.y) < 6) return
    const dx = e.clientX - hand.cx,
      dy = e.clientY - hand.cy
    if (Math.hypot(dx, dy) < e.currentTarget.clientWidth * 0.16) {
      hand.dead = true
      return
    }
    if (!hand.moving) {
      drag(true)
      hand.moving = true
    }
    const next = bearing(dx, dy)
    if (!hand.dead) hand.raw -= twist(hand.prev, next) / arc
    hand.prev = next
    hand.dead = false
    cancelAnimationFrame(pending.current)
    pending.current = requestAnimationFrame(() => position(hand.raw))
  }
  function up(e: PointerEvent<HTMLDivElement>, cancel = false) {
    const hand = contact.current
    if (!hand || e.pointerId !== hand.id) return
    cancelAnimationFrame(pending.current)
    contact.current = null
    drag(false)
    position(cancel ? hand.start : hand.moving ? Math.round(hand.raw) : hand.tapped, cancel)
  }
  if (!photo || photos !== source) return <dialog ref={modal} className="dial-room" />

  const heading = photo.title || photo.date.replaceAll('-', '.')
  const details =
    photo.date.replaceAll('-', '.') + '　·　' + (photo.category === 'kids' ? '小小摄影师' : '我的镜头')
  return (
    <dialog
      ref={modal}
      aria-labelledby="dial-title"
      className="dial-room"
      {...dialogBack(
        () => finish(),
        () => finish(),
      )}
      onClick={(e) => {
        if (e.target !== e.currentTarget || !e.detail) return
        const r = e.currentTarget.getBoundingClientRect()
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) finish()
      }}
    >
      <header className="dial-heading">
        <h2 id="dial-title">选片盘</h2>
        <i lang="en">Slide carousel</i>
        <button onClick={() => finish()} type="button" aria-label="关闭选片盘">
          <X />
        </button>
      </header>
      <div className="dial-machine">
        <div className="dial-housing" data-turning={moving || jump || undefined}>
          <Engine />
          <div
            ref={dial}
            className="dial-rotor"
            role="slider"
            tabIndex={0}
            aria-label="手拨选片盘"
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={chosen + 1}
            aria-valuetext={'第 ' + (chosen + 1) + ' 张，' + heading + '，' + details}
            aria-describedby="dial-instructions"
            onKeyDown={key}
            onPointerDown={down}
            onPointerMove={motion}
            onPointerUp={(e) => up(e)}
            onLostPointerCapture={(e) => up(e, true)}
            onPointerCancel={(e) => up(e, true)}
          >
            <div className="dial-engraved" style={sceneStyle({ '--wheel': -turn * arc + 'deg' })}>
              <Grooves count={size} />
              {stops(count, turn).map(({ step, index }, k) => (
                <div
                  key={k}
                  className="dial-detent"
                  style={sceneStyle({ '--direction': k * arc + 'deg' })}
                  data-now={step === 0 || undefined}
                >
                  <span>
                    <b data-digits={String(index + 1).length}>{ordinal(index + 1)}</b>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="dial-pin" aria-hidden />
          <div className="dial-lens">
            <WindowGlass
              key={photo.id}
              item={photo}
              index={chosen}
              table={table}
              busy={moving || scrub}
              project={() => finish(true)}
              valid={valid}
            />
          </div>
          <div className="dial-hotspot" aria-hidden />
        </div>
      </div>
      <form
        className="dial-display"
        onSubmit={(e) => {
          e.preventDefault()
          finish(true)
        }}
      >
        <div id="dial-caption" className="dial-legend" key={photo.id}>
          <h3 title={heading}>{heading}</h3>
          <p>{details}</p>
        </div>
        <div className="dial-field">
          <button type="button" aria-label="往前拨一张" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <label>
            第
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              inputMode="numeric"
              enterKeyHint="go"
              aria-label="跳到第几张"
              aria-invalid={!valid}
              aria-describedby="dial-instructions"
              value={editing ?? String(chosen + 1)}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const value = e.target.value.normalize('NFKC').trim()
                type(value)
                if (/^\d+$/.test(value) && Number(value) > 0 && Number(value) <= count)
                  go(Number(value) - 1, true, true)
              }}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && ['ArrowUp', 'ArrowDown'].includes(e.key)) key(e)
              }}
            />
            张<span>/</span>
            <b>共 {count} 张</b>
          </label>
          <button type="button" aria-label="往后拨一张" onClick={() => step(1)}>
            <ChevronRight />
          </button>
        </div>
        <input
          className="dial-rail"
          type="range"
          min={1}
          max={count}
          value={chosen + 1}
          aria-label="整卷定位"
          aria-valuetext={'第 ' + (chosen + 1) + ' 张'}
          onPointerDown={() => seek(true)}
          onBlur={() => seek(false)}
          onLostPointerCapture={() => seek(false)}
          onChange={(e) => go(+e.currentTarget.value - 1, true)}
          style={sceneStyle({ '--played': (chosen * 100) / (count - 1) + '%' })}
        />
        <p id="dial-instructions" role="status">
          {valid ? '转动外圈或输入序号，跳到想看的照片' : '输入 1 到 ' + count + ' 之间的整数'}
        </p>
        <div className="dial-choices">
          <button type="submit" className="dial-take" disabled={!valid}>
            <ScanLine />
            看这一张
          </button>
          <button type="button" className="dial-play" disabled={!valid} onClick={() => finish(true, true)}>
            <Play fill="currentColor" />
            从这里放映
          </button>
        </div>
      </form>
    </dialog>
  )
}
