import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowLeftRight,
  Blend,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crop,
  Pause,
  Play,
  RotateCcw,
  Scan,
  ZoomIn,
} from 'lucide-react'
import type { Photo } from '../types'
import { sceneStyle } from '../scene'
import { cue } from '../cue'
import { TileProof } from '../ProofLoss'
import { Spill } from './Spill'
import { SlideMount } from './SlideMount'
import './compare.css'

export type ComparisonMemory = {
  current?: { one: string; two: string; swapped: boolean; mix: boolean; crop: boolean; amount: number }
}
type Props = {
  left: Photo[]
  right: Photo[]
  a: number
  b: number
  memory: ComparisonMemory
  close: () => void
}
type Roll = 'A' | 'B'
type Exposure = { key: string; image?: HTMLImageElement; failed?: boolean }
// A catalogue update may refresh the captions and all object identities.
// Keep a developed exposure only while its actual source is unchanged.
const media = (p: Photo, n: number) =>
  JSON.stringify([p.id, p.src, p.thumb, p.metadata?.srcSet, p.width, p.height, n])

const ratio = (photo: Photo) => (photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1)
// On a portrait/landscape pair the geometric mean gives both prints
// an equal share of the glass. Let it adapt a little to the available
// space. Similar pairs can fill the frame without any cropping.
function frameFor(a: Photo, b: Photo) {
  const narrow = Math.min(ratio(a), ratio(b))
  const broad = Math.max(ratio(a), ratio(b))
  const centre = Math.sqrt(narrow * broad)
  const slim = Math.max(narrow, centre / 1.1)
  const wide = Math.min(broad, centre * 1.1)
  return {
    style: sceneStyle({ '--wide': wide, '--slim': slim }),
    mounts: slim > 0.88,
    closeUp: broad / narrow < 1.08,
  }
}
const part = (n: number, count: number) => (n + count) % count

// An arrow changes only its own roll. Never let a late decoder expose a
// discarded frame. A lost print can be retried independently of its mate.
function Slide({
  photo,
  roll,
  frame,
  light,
  waiting,
  ready,
  error,
}: {
  photo: Photo
  roll: Photo[]
  frame: string
  light?: HTMLImageElement
  waiting: boolean
  ready: (img: HTMLImageElement) => void
  error: () => void
}) {
  const set = photo.metadata?.srcSet
  return (
    <span className="compare-slide" data-waiting={waiting || undefined}>
      <Spill photo={photo} roll={roll} image={light} waiting={waiting} />
      <TileProof
        key={frame}
        photo={photo}
        src={photo.src}
        srcSet={typeof set === 'string' ? set : undefined}
        sizes={'min(94vw, ' + Math.ceil(78 * ratio(photo)) + 'vh)'}
        alt={photo.title}
        draggable={false}
        decoding="async"
        onLoad={async ({ currentTarget: img }) => {
          try {
            await img.decode()
          } catch {
            if (!img.naturalWidth) return
          }
          if (img.isConnected) {
            img.dataset.developed = ''
            ready(img)
          }
        }}
        onError={error}
      />
    </span>
  )
}

type Selection = { side: Roll; list: Photo[]; position: number }
function Legend({
  roll,
  other,
  step,
  solo,
  failed,
  retry,
  image,
}: {
  roll: Selection
  image?: HTMLImageElement
  other: Photo
  step: (n: number) => void
  solo: () => void
  failed: boolean
  retry: () => void
}) {
  const { side, list, position } = roll
  const photo = list[position]
  const many = list.length > (list.some((p) => p.id === other.id) ? 2 : 1)
  const move = (n: number) => {
    let i = part(position + n, list.length)
    if (list[i].id === other.id) i = part(i + n, list.length)
    cue('paper', n * 0.4)
    step(i)
  }
  return (
    <div className="compare-title">
      {many && (
        <button type="button" aria-label={side + ' 片上一张'} onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
      )}
      {failed ? (
        <button className="compare-retry" aria-label={'重试 ' + side + ' 片'} onClick={retry}>
          <RotateCcw />
          重试
        </button>
      ) : (
        <button
          className="compare-label"
          type="button"
          onClick={solo}
          aria-label={
            '只看 ' + side + ' ' + (photo.title || photo.date) + ' ' + photo.date.replaceAll('-', ' . ')
          }
          title={'只看 ' + photo.title}
        >
          <SlideMount image={image} />
          <b>{side}</b>
          <span aria-live="polite">
            <strong>{photo.title || photo.date}</strong>
            <time dateTime={photo.date}>{photo.date.replaceAll('-', ' . ')}</time>
          </span>
        </button>
      )}
      {many && (
        <button type="button" aria-label={side + ' 片下一张'} onClick={() => move(1)}>
          <ChevronRight />
        </button>
      )}
    </div>
  )
}

// The range itself carries focus and pointer input. Move a single
// composited edge without re-rendering or blending the two images in JS.
function balance(input: HTMLInputElement, value: number) {
  const amount = Math.max(0, Math.min(100, Math.round(value * 10) / 10))
  input.value = String(amount)
  input.setAttribute(
    'aria-valuetext',
    '左片 ' + Math.round(amount) + '%，右片 ' + (100 - Math.round(amount)) + '%',
  )
  input.parentElement!.style.setProperty('--ratio', String(amount / 100))
}

function useSweep(rail: RefObject<HTMLInputElement | null>, ready: boolean, resumed: boolean) {
  const [playing, set] = useState(false)
  const direction = useRef(1)
  const touched = useRef(resumed)
  // A single, gentle pass teaches the action. A finger on the glass,
  // any keyboard input or a change of motion preference takes priority.
  useLayoutEffect(() => {
    const node = rail.current!.closest('dialog')!
    const motion = matchMedia('(prefers-reduced-motion:reduce)')
    let frame = 0
    const stop = () => {
      touched.current = true
      cancelAnimationFrame(frame)
    }
    node.addEventListener('pointerdown', stop, true)
    node.addEventListener('keydown', stop, true)
    motion.addEventListener('change', stop)
    document.addEventListener('visibilitychange', stop)
    if (ready && !motion.matches && !document.hidden && !touched.current) {
      touched.current = true
      const from = performance.now()
      const glide = (t: number) => {
        const u = Math.max(0, Math.min(1, (t - from) / 2550))
        balance(rail.current!, 50 + 44 * Math.sin(2 * Math.PI * u) * Math.pow(Math.sin(Math.PI * u), 0.68))
        if (u < 1) frame = requestAnimationFrame(glide)
      }
      frame = requestAnimationFrame(glide)
    }
    return () => {
      cancelAnimationFrame(frame)
      node.removeEventListener('pointerdown', stop, true)
      node.removeEventListener('keydown', stop, true)
      motion.removeEventListener('change', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [ready, rail])
  useEffect(() => {
    if (!playing || !ready) return
    const slider = rail.current!
    let frame = 0,
      previous = performance.now()
    let angle = direction.current * Math.acos(1 - slider.valueAsNumber / 50)
    const update = (t: number) => {
      angle += (Math.max(0, Math.min(64, t - previous)) / 5100) * Math.PI
      previous = t
      direction.current = Math.sin(angle) < 0 ? -1 : 1
      balance(slider, 50 - 50 * Math.cos(angle))
      frame = requestAnimationFrame(update)
    }
    const rest = () => {
      if (document.hidden) set(false)
    }
    document.addEventListener('visibilitychange', rest)
    frame = requestAnimationFrame(update)
    return () => {
      document.removeEventListener('visibilitychange', rest)
      cancelAnimationFrame(frame)
    }
  }, [playing, ready, rail])
  const show = (n: number) => {
    set(false)
    if (rail.current) balance(rail.current, n)
  }
  return { playing, set, show }
}

export default function Compare({ left, right, a, b, memory, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const rail = useRef<HTMLInputElement>(null)
  const [saved] = useState(() => memory.current)
  const [one, pickOne] = useState(saved?.one ?? left[a]?.id)
  const [two, pickTwo] = useState(saved?.two ?? right[b]?.id)
  const [swapped, swap] = useState(saved?.swapped ?? false)
  const [mix, blend] = useState(saved?.mix ?? false)
  const [crop, fill] = useState(saved?.crop ?? false)
  const [attempt, retry] = useState({ A: 0, B: 0 })
  const [sheets, update] = useState<Partial<Record<Roll, Exposure>>>({})
  // If one side was withdrawn, keep its surviving partner on its own side.
  const at = left.findIndex((p) => p.id === one)
  const i =
    at < 0
      ? Math.max(
          0,
          left.findIndex((p) => p.id !== two),
        )
      : at
  const j = right.findIndex((p) => p.id === two && p.id !== left[i].id)
  const A: Selection = { side: 'A', list: left, position: i }
  const B: Selection = {
    side: 'B',
    list: right,
    position:
      j < 0
        ? Math.max(
            0,
            right.findIndex((p) => p.id !== left[i].id),
          )
        : j,
  }
  const first = left[i],
    second = right[B.position]
  const Akey = media(first, attempt.A)
  const Bkey = media(second, attempt.B)
  const valid = {
    A: sheets.A?.key === Akey ? sheets.A : undefined,
    B: sheets.B?.key === Bkey ? sheets.B : undefined,
  }
  const stable = !!valid.A?.image && !!valid.B?.image
  const failed = valid.A?.failed || valid.B?.failed
  const replace = (side: Roll, data: Partial<Exposure>) => {
    update((s) => ({ ...s, [side]: { key: side === 'A' ? Akey : Bkey, ...data } }))
  }
  const roll = swapped ? [B, A] : [A, B]
  const sweep = useSweep(rail, stable, !!saved)
  useLayoutEffect(() => {
    // Forward resumes the last frame, paused. Read the slider itself so a
    // running sweep or a drag needs no per-frame React or history writes.
    const slider = rail.current!
    return () => {
      memory.current = { one: first.id, two: second.id, swapped, mix, crop, amount: slider.valueAsNumber }
    }
  }, [memory, first.id, second.id, swapped, mix, crop])
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    rail.current!.focus({ preventScroll: true })
    balance(rail.current!, saved?.amount ?? 50)
    return () => {
      el.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  useLayoutEffect(() => {
    if (sheets.A !== valid.A || sheets.B !== valid.B) update(valid)
  }, [sheets, valid.A, valid.B])
  useEffect(() => {
    if (valid.A && valid.B) return
    const timer = window.setTimeout(() => {
      update((s) => ({
        A: s.A?.key === Akey ? s.A : { key: Akey, failed: true },
        B: s.B?.key === Bkey ? s.B : { key: Bkey, failed: true },
      }))
      sweep.set(false)
    }, 14000)
    return () => clearTimeout(timer)
  }, [Akey, Bkey, !!valid.A, !!valid.B])
  const frame = frameFor(first, second)
  function switchMode() {
    blend(!mix)
    cue('slide', 0.22)
  }
  return createPortal(
    <dialog
      className="compare"
      aria-label="叠片"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return
        if (e.key === ' ' && e.target === rail.current && stable) {
          e.preventDefault()
          if (!e.repeat) sweep.set(!sweep.playing)
        } else if (e.key.toLowerCase() === 'm' && !e.repeat) switchMode()
        else if (
          e.target === rail.current &&
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
        ) {
          e.preventDefault()
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1
          sweep.show(rail.current!.valueAsNumber + d * (e.shiftKey ? 10 : 1))
        }
      }}
    >
      <div className="compare-desk" style={frame.style} data-wide={frame.mounts || undefined}>
        <div className="compare-head">
          <button className="compare-back" aria-label="返回，退出叠片" onClick={close}>
            <ArrowLeft />
            返回
          </button>
          <h2>
            叠片<em lang="en">Double exposure</em>
          </h2>
          <button
            className="compare-crop"
            onClick={() => fill(!crop)}
            aria-pressed={crop}
            aria-label={crop ? '恢复完整画面' : frame.closeUp ? '近看细节' : '铺满取景框'}
          >
            {crop ? (
              <>
                <Scan />
                全幅
              </>
            ) : frame.closeUp ? (
              <>
                <ZoomIn />
                近看
              </>
            ) : (
              <>
                <Crop />
                铺满
              </>
            )}
          </button>
        </div>
        <div
          className="compare-stage"
          data-mix={mix || undefined}
          data-crop={crop || undefined}
          data-zoom={(crop && frame.closeUp) || undefined}
          aria-busy={!stable}
        >
          <div className="compare-glass">
            {roll.map(({ side, list, position }) => {
              const photo = list[position]
              return (
                <Slide
                  key={side}
                  roll={list}
                  frame={side === 'A' ? Akey : Bkey}
                  photo={photo}
                  light={valid[side]?.image}
                  waiting={!valid[side]}
                  ready={(image) => replace(side, { image })}
                  error={() => {
                    replace(side, { failed: true })
                    sweep.set(false)
                  }}
                />
              )
            })}
            <span className="compare-mark" aria-hidden>
              <i>
                <ChevronLeft />
                <ChevronRight />
              </i>
            </span>
            <span className="compare-rule" aria-hidden>
              <i />
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step=".1"
              ref={rail}
              defaultValue={saved?.amount ?? 50}
              aria-label={mix ? '调整叠片浓度' : '移动分界线'}
              aria-describedby="compare-tip"
              onPointerDown={() => sweep.set(false)}
              onChange={(e) => sweep.show(e.currentTarget.valueAsNumber)}
            />
          </div>
        </div>
        <div className="compare-labels">
          {roll.map(({ side, list, position }, n) => (
            <Legend
              key={side}
              roll={{ side, list, position }}
              other={side === 'A' ? second : first}
              image={valid[side]?.image}
              failed={!!valid[side]?.failed}
              retry={() => {
                rail.current?.focus({ preventScroll: true })
                retry((p) => ({ ...p, [side]: p[side] + 1 }))
              }}
              step={(at) => {
                const pick = side === 'A' ? pickOne : pickTwo
                pick(list[at].id)
                sweep.show(50)
              }}
              solo={() => {
                const one = n === 0 ? 100 : 0
                sweep.show(rail.current?.valueAsNumber === one ? 50 : one)
              }}
            />
          ))}
          <button
            className="compare-swap"
            aria-label="交换左右照片"
            title="交换左右照片"
            onClick={() => {
              swap(!swapped)
              sweep.show(50)
              cue('paper', 0.64)
            }}
          >
            <ArrowLeftRight />
          </button>
        </div>
        <div className="compare-foot">
          <div className="compare-modes" role="group" aria-label="叠片方式">
            <button
              aria-pressed={!mix}
              onClick={() => {
                if (mix) switchMode()
              }}
            >
              <Columns2 />
              分界
            </button>
            <button
              aria-pressed={mix}
              onClick={() => {
                if (!mix) switchMode()
              }}
            >
              <Blend />
              叠影
            </button>
          </div>
          <span id="compare-tip">
            {stable
              ? mix
                ? '左右拖动，调节两张照片的浓淡'
                : '拖动分界线，点片名可单看'
              : failed
                ? '照片未载入，请重试'
                : '正在显影…'}
          </span>
          <button
            className="compare-sweep"
            disabled={!stable}
            aria-pressed={sweep.playing}
            onClick={() => sweep.set(!sweep.playing)}
          >
            {sweep.playing ? (
              <>
                <Pause />
                暂停
              </>
            ) : (
              <>
                <Play />
                自动往返
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
