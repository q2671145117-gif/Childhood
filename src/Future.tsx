import { Proof } from './Proof'
import { cue } from './cue'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Mail, Printer, X } from 'lucide-react'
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
          <em>Dear future,</em>
          <i />
          <i />
          <i />
          <i />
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

export default function Future({ letter, stamp }: { letter: string; stamp?: Photo }) {
  const [phase, setPhase] = useState<Phase>(() => (history.state?.reading ? 'open' : 'sealed'))
  const room = useRef<HTMLElement>(null)
  const restoreFocus = useRef(false)
  const post = useRef<HTMLButtonElement>(null)
  const stationery = useRef<HTMLElement>(null)
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const opened = phase === 'open' || phase === 'opening'
  // A single reversible movement links the front of the envelope, its
  // folded back and the actual typeset letter. A return visit skips the rite.
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const action = gsap.timeline({
        paused: true,
        defaults: { ease: 'power2.inOut' },
        onComplete: () => setPhase('open'),
        onReverseComplete: () => setPhase('sealed'),
      })
      timeline.current = action
      action
        .to('.mail-flight', { left: '50%', top: '52%', rotation: 0, duration: 0.65 }, 0)
        .to('.airmail', { rotationY: 180, duration: 0.63, ease: 'power1.inOut' }, 0.01)
        // WebKit can composite the nested flap and wax in front of a hidden
        // backface. At exactly 90 degrees swap the two printed surfaces.
        .set('.mail-face', { opacity: 0 }, 0.325)
        .set('.mail-pocket', { opacity: 1 }, 0.325)
        .to('.envelope', { scale: 0.84, yPercent: 26, duration: 0.65 }, 0.23)
        .to('.wax', { scale: 1.34, rotation: 23, yPercent: 24, autoAlpha: 0, duration: 0.28 }, 0.56)
        .call(() => cue(action.reversed() ? 'paper' : 'seal'), [], 0.71)
        .to('.flap', { rotationX: 178, duration: 0.46, ease: 'sine.inOut' }, 0.64)
        .set('.flap', { zIndex: 1 }, 0.87)
        .to('.slip', { yPercent: -98, duration: 0.59, ease: 'power2.inOut' }, 0.91)
        .to('.envelope', { yPercent: 153, rotation: 4, scale: 0.74, autoAlpha: 0, duration: 0.68 }, 1.09)
        .to('.mail-shade', { opacity: 1, duration: 0.86 }, 0.74)
        .fromTo(
          '.letter',
          { autoAlpha: 0, y: '26vh', rotationX: -58, scale: 0.78, transformOrigin: '50% 0' },
          { autoAlpha: 1, y: '0vh', rotationX: 0, scale: 1, duration: 0.78, ease: 'power3.out' },
          1.28,
        )
        .fromTo('.letter-ink', { opacity: 0 }, { opacity: 1, duration: 0.53, ease: 'power1.out' }, 1.39)
        .fromTo('.letter-tools', { opacity: 0 }, { opacity: 1, duration: 0.24 }, 1.66)
      if (history.state?.reading) action.progress(1, true)
    }, room)
    return () => ctx.revert()
  }, [])
  const open = () => {
    history.replaceState({ ...history.state, reading: true }, '')
    setPhase('opening')
  }
  const close = useCallback(() => {
    restoreFocus.current = true
    window.scrollTo({ top: 0, behavior: 'instant' })
    history.replaceState({ ...history.state, reading: false, y: 0 }, '')
    setPhase('closing')
  }, [])
  useLayoutEffect(() => {
    const action = timeline.current!
    if (phase === 'opening') {
      if (resting()) action.progress(1)
      else action.invalidate().timeScale(1.2).play()
    } else if (phase === 'closing') {
      if (resting() || action.progress() === 0) {
        action.progress(0, true).pause()
        setPhase('sealed')
      } else action.timeScale(2).reverse()
    } else if (phase === 'open') stationery.current?.focus({ preventScroll: true })
    else if (restoreFocus.current) {
      // The envelope may have been opened in a different orientation.
      const flight = room.current!.querySelector<HTMLElement>('.mail-flight')!
      gsap.set(flight, { clearProps: 'left,top,transform' })
      post.current?.focus({ preventScroll: true })
      restoreFocus.current = false
    }
  }, [phase])
  useEffect(() => {
    if (!opened) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.top.expanded')) close()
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
          inert={!opened}
        >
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
            </div>
          </div>
        </article>
      </div>
      <Evening active={phase === 'sealed'} />
    </section>
  )
}
