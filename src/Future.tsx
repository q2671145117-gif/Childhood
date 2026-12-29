import { Proof } from './Proof'
import { cue } from './cue'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Mail, Printer, PenLine, X } from 'lucide-react'
import { useLazyDialog } from './useLazyDialog'
import type { Letter } from './parcel/writing'
import { gsap } from 'gsap'
import { Evening } from './Evening'
import { Postmark } from './Postmark'
import type { Photo } from './types'
import './future.css'

type Phase = 'sealed' | 'opening' | 'open' | 'closing'
const resting = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const trail = 'M-131 41 C-103 39 -69 62 -62 35 C-57 10 -97 22 -77 40 C-54 60 -26 8 0 0'
function PaperPlane() {
  return (
    <button
      className="letter-plane"
      aria-label="放飞纸飞机"
      onClick={(e) => {
        const flight = e.currentTarget.querySelector('animateMotion')
        if (!resting() && flight?.beginElement) flight.beginElement()
        else e.currentTarget.animate([{ color: '#456680' }, { color: '#ae5937' }], 700)
      }}
    >
      <svg viewBox="-141 -19 164 86" fill="none" aria-hidden>
        <path d={trail} stroke="#9d683c" strokeDasharray="3 5" strokeLinecap="round" />
        <g>
          <animateMotion path={trail} begin="indefinite" dur="1.85s" rotate="auto" />
          <path d="M-14-10 18 0-12 10-6 1Z" fill="#fff8d7" stroke="currentColor" strokeLinejoin="round" />
          <path d="M-6 1 18 0-5 5-9 9Z" fill="#eab870" stroke="currentColor" strokeLinejoin="round" />
        </g>
      </svg>
    </button>
  )
}

function FoldMark() {
  return (
    <span className="fold-mark" aria-hidden>
      <em>Dear future,</em>
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}

function Stationery({ stamp }: { stamp?: Photo }) {
  const [failed, fail] = useState(false)
  return (
    <span className="airmail">
      <span className="mail-face">
        <span className="air-route" aria-hidden>
          <svg viewBox="0 0 104 34" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M5 17 40 5 26 29 21 21ZM21 21 40 5 18 20V26L23 25" />
            <path d="M39 24H81M42 18H90M46 12H99" />
          </svg>
        </span>
        <span className="air-stamp" aria-hidden>
          {stamp && !failed ? (
            <Proof
              photo={stamp}
              key={stamp.thumb}
              src={stamp.thumb}
              draggable={false}
              alt=""
              onError={() => fail(true)}
            />
          ) : (
            <svg viewBox="0 0 100 90" className="air-sun">
              <circle cx="62" cy="32" r="16" fill="#ffd66a" />
              <path d="M0 50H100V90H0Z" fill="#8cb9bf" />
              <path d="M26 48 44 28 68 48Z" fill="#dc8560" />
              <path d="M15 41 61 63H36ZM33 63 83 37 67 63Z" fill="#fff8cc" />
            </svg>
          )}
          <span>Childhood in Light</span>
        </span>
        <Postmark />
        <span className="to">
          写给未来
          <em lang="en">Dear future,</em>
        </span>
        <span className="unseal">
          轻触拆信 <ArrowUpRight strokeWidth={1.55} />
        </span>
      </span>
      <span className="mail-pocket" aria-hidden>
        <span className="flap" />
        <span className="slip">
          <FoldMark />
        </span>
        <span className="wings" />
        <span className="gore" />
        <span className="wax">
          <Mail strokeWidth={1.1} />
        </span>
      </span>
    </span>
  )
}

// The pocket is a separate 3D surface. The instant the bottom edge clears
// its mouth, exchange the tucked print for the article at the same size.
// Both surfaces are opaque. The same exchange runs backwards when folding.
function unfold(room: HTMLElement) {
  const leaf = room.querySelector<HTMLElement>('.letter')!
  const reader = leaf.parentElement!
  const view = room.querySelector<HTMLElement>('.mail-space')!
  const envelope = room.querySelector<HTMLElement>('.envelope')!
  const slip = room.querySelector<HTMLElement>('.slip')!
  if (room.classList.contains('opening') && scrollY) {
    gsap.set(view, { y: -scrollY })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const page = leaf.getBoundingClientRect()
  const top = Math.max(page.top, 0)
  const bottom = Math.min(page.bottom, innerHeight + 4)
  const scale = 0.84
  const pull = 60
  const lift = 52
  const out = 1.46
  const width = slip.offsetWidth * scale
  const height = slip.offsetHeight * scale
  const ratio = width / page.width
  const lip = (view.clientHeight * lift) / 100 + envelope.offsetHeight * (pull / 100 - scale / 2)

  // Hold the full height of the letter. Only the passage currently in
  // view belongs in the fold, even at the very end of a long letter.
  gsap.set(reader, { autoRound: false, height: reader.getBoundingClientRect().height })
  gsap.set('.letter-body', { y: page.top - top })
  gsap.set(leaf, {
    position: 'fixed',
    autoRound: false,
    left: page.x,
    top: 0,
    width: page.width,
    height: height / ratio,
    y: lip - height,
    scale: ratio,
    transformOrigin: '50% 0',
  })
  // The outer fold keeps its length as the sheet opens below it.
  gsap.set('.letter .fold-mark', { height: height / ratio, transformPerspective: page.width * 2.7 })
  const action = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } })
  return (
    action
      .to(view, { y: 0, duration: 0.65 }, 0)
      .to('.mail-flight', { left: '50%', top: lift + '%', rotation: 0, '--sway': 0, duration: 0.65 }, 0)
      .to('.airmail', { rotationY: 180, duration: 0.63, ease: 'power1.inOut' }, 0.01)
      // WebKit can composite the nested flap and wax in front of a hidden
      // backface. At exactly 90 degrees swap the two printed surfaces.
      .set('.mail-face', { opacity: 0 }, 0.325)
      .set('.mail-pocket', { opacity: 1 }, 0.325)
      .to('.envelope', { scale, yPercent: 26, duration: 0.65 }, 0.23)
      .to('.wax', { scale: 1.34, rotation: 23, yPercent: 24, autoAlpha: 0, duration: 0.28 }, 0.56)
      .call(() => cue(action.reversed() ? 'paper' : 'seal'), [], 0.71)
      .to('.flap', { rotationX: 178, duration: 0.46, ease: 'sine.inOut' }, 0.64)
      .set('.flap', { zIndex: 1 }, 0.87)
      .to('.mail-shade', { opacity: 1, duration: 0.86 }, 0.74)
      .to('.slip', { y: -slip.offsetTop - slip.offsetHeight, duration: 0.55, ease: 'sine.inOut' }, out - 0.55)
      .to('.envelope', { yPercent: pull, duration: 0.55, ease: 'sine.inOut' }, out - 0.55)
      .set('.slip', { visibility: 'hidden' }, out)
      .set(leaf, { visibility: 'visible' }, out)
      .to('.envelope', { yPercent: 165, rotation: 4, scale: 0.74, autoAlpha: 0, duration: 0.58 }, out)
      .to(leaf, { scale: 1, y: top, duration: 0.72, ease: 'power2.inOut' }, out)
      .to(leaf, { autoRound: false, height: bottom - top, duration: 0.64 }, out + 0.11)
      .to('.letter .fold-mark', { rotationX: 95, duration: 0.47, ease: 'sine.inOut' }, out + 0.04)
      .to('.letter .fold-mark > *', { opacity: 0, duration: 0.14 }, out + 0.06)
      .fromTo('.letter-body', { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'sine.inOut' }, out + 0.15)
      .fromTo('.letter-tools', { opacity: 0 }, { opacity: 1, duration: 0.24 }, out + 0.51)
  )
}

export default function Future({ letter, stamp }: { letter: string; stamp?: Photo }) {
  const [phase, setPhase] = useState<Phase>(() => (history.state?.reading ? 'open' : 'sealed'))
  const memory = useRef<Letter | null>(null)
  const [atSea, tide] = useState(false)
  const place = useRef<number | undefined>(undefined)
  const reply = useLazyDialog(
    'reply',
    () => import('./parcel/Reply'),
    () => ({ memory, tide }),
    () => {
      const entry = reply.entry.current
      if (entry) place.current = entry.getBoundingClientRect().top / innerHeight
    },
  )
  // A rotation or the virtual keyboard can clamp the reader's scroll
  // position behind the writing desk. Restore the same line on return.
  useLayoutEffect(() => {
    const entry = reply.entry.current
    if (reply.shown || place.current === undefined || !entry) return
    const bounds = entry.getBoundingClientRect()
    const top = Math.min(innerHeight - bounds.height, Math.max(0, place.current * innerHeight))
    place.current = undefined
    if (phase === 'open') window.scrollBy({ top: bounds.top - top, behavior: 'instant' })
  }, [reply.shown, phase])
  const room = useRef<HTMLElement>(null)
  const restoreFocus = useRef(false)
  const post = useRef<HTMLButtonElement>(null)
  const stationery = useRef<HTMLElement>(null)
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const opened = phase === 'open' || phase === 'opening'
  const moving = phase === 'opening' || phase === 'closing'
  // Measure each time the letter leaves either resting pose. This includes
  // a restored reading position and a rotation while reading. Escape during
  // the opening simply reverses the same timeline at its current frame.
  useLayoutEffect(() => {
    if (!moving || resting()) return
    const ctx = gsap.context(() => {
      timeline.current = unfold(room.current!)
        .eventCallback('onComplete', () => setPhase('open'))
        .eventCallback('onReverseComplete', () => setPhase('sealed'))
      if (phase === 'closing') timeline.current.progress(1, true)
    }, room)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const width = innerWidth
    const height = innerHeight
    const startY = scrollY
    const finish = () =>
      setPhase((state) => (state === 'opening' ? 'open' : state === 'closing' ? 'sealed' : state))
    const resize = () => {
      if (innerWidth !== width || innerHeight !== height) finish()
    }
    // A reader can swipe before the sheet has landed. Release the fixed
    // paper immediately so the page follows that same gesture.
    const scroll = () => {
      if (Math.abs(scrollY - startY) > 1) finish()
    }
    motion.addEventListener('change', finish)
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', scroll, { passive: true })
    document.addEventListener('visibilitychange', finish)
    return () => {
      motion.removeEventListener('change', finish)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', scroll)
      document.removeEventListener('visibilitychange', finish)
      // WebKit can clamp an early swipe to the sealed page's height
      // while the fixed article is returned to normal document flow.
      const y = scrollY
      ctx.revert()
      if (y && room.current?.classList.contains('open') && scrollY !== y)
        window.scrollTo({ top: y, behavior: 'instant' })
      timeline.current = null
    }
  }, [moving])
  const open = () => {
    history.replaceState({ ...history.state, reading: true }, '')
    setPhase('opening')
  }
  const close = useCallback(() => {
    restoreFocus.current = true
    history.replaceState({ ...history.state, reading: false, y: 0 }, '')
    setPhase('closing')
  }, [])
  useLayoutEffect(() => {
    const action = timeline.current
    if (phase === 'opening') {
      if (action) action.timeScale(1.2).play()
      else {
        window.scrollTo({ top: 0, behavior: 'instant' })
        setPhase('open')
      }
    } else if (phase === 'closing') {
      if (action && action.progress() > 0) action.timeScale(1.85).reverse()
      else setPhase('sealed')
    } else if (phase === 'open') stationery.current?.focus({ preventScroll: true })
    else if (restoreFocus.current) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      post.current?.focus({ preventScroll: true })
      restoreFocus.current = false
    }
  }, [phase])
  useEffect(() => {
    if (!opened) return
    const key = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && e.key === 'Escape' && !document.querySelector('.top.expanded, dialog[open]'))
        close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [opened, close])

  function tilt(e: PointerEvent<HTMLButtonElement>) {
    if (e.pointerType !== 'mouse' || resting() || phase !== 'sealed') return
    const { x, y, width, height } = e.currentTarget.getBoundingClientRect()
    const move = e.type === 'pointermove'
    e.currentTarget.style.setProperty('--tilt-x', (move ? ((e.clientX - x) / width - 0.5) * 12 : 0) + 'deg')
    e.currentTarget.style.setProperty('--tilt-y', (move ? ((e.clientY - y) / height - 0.5) * -16 : 0) + 'deg')
  }
  return (
    <section className={'future ' + phase + (opened ? ' reading' : '')} ref={room}>
      <div className="mail-shade" aria-hidden />
      <div className="mail-space">
        <div className="mail-flight">
          <h1 className="mail-center" aria-hidden={phase !== 'sealed'}>
            <button
              ref={post}
              className="envelope"
              onClick={open}
              inert={phase !== 'sealed'}
              aria-controls="future-letter"
              aria-expanded={opened}
              onPointerMove={tilt}
              onPointerLeave={tilt}
            >
              <span className="mail-hover">
                <Stationery stamp={stamp} />
              </span>
            </button>
          </h1>
        </div>
      </div>
      <div className="mail-reader">
        <article
          className="letter"
          ref={stationery}
          tabIndex={-1}
          id="future-letter"
          aria-label="写给未来"
          inert={phase !== 'open'}
        >
          <FoldMark />
          <div className="letter-body">
            <div className="letter-tools">
              <button aria-label="打印信件" title="打印信件" onClick={() => window.print()}>
                <Printer strokeWidth={1.35} />
              </button>
              <button aria-label="合上信件" onClick={close}>
                <X strokeWidth={1.2} />
              </button>
            </div>
            <div className="letter-ink">
              <div className="letter-greeting">
                <h1>
                  <span aria-hidden>Dear future,</span>
                  <span>写给未来</span>
                </h1>
                <PaperPlane />
              </div>
              <p>{letter || '等待一封信。'}</p>
              <div className="letter-end">
                <Postmark />
                <button onClick={close}>
                  <Mail size={17} strokeWidth={1.35} />
                  收起信纸
                </button>
                <button
                  className="write-back"
                  ref={reply.entry}
                  type="button"
                  aria-haspopup="dialog"
                  aria-busy={reply.busy}
                  onClick={reply.open}
                >
                  <PenLine size={17} strokeWidth={1.35} />
                  {reply.failed
                    ? '重试回信'
                    : reply.busy
                      ? '铺信纸'
                      : memory.current?.text || memory.current?.strokes.length
                        ? '继续写'
                        : '写回信'}
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>
      <Evening active={phase === 'sealed' || atSea} />
      {reply.shown && <reply.shown.Show {...reply.shown.snapshot} close={reply.close} />}
    </section>
  )
}
