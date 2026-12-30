import { memo, useLayoutEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2, Image as Picture } from 'lucide-react'
import { useReorder } from './useReorder'
import { limit, hold, type Print } from './sequence'

const Proof = memo(function Proof({ image }: { image: HTMLCanvasElement }) {
  const frame = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = frame.current?.getContext('2d')
    if (!ctx) return
    const w = ctx.canvas.width,
      h = ctx.canvas.height
    const scale = Math.max(w / image.width, h / image.height)
    const x = image.width * scale,
      y = image.height * scale
    const paint = () => ctx.drawImage(image, (w - x) / 2, (h - y) / 2, x, y)
    paint()
    // A trimmed video may acquire a new poster without changing identity.
    image.addEventListener('change', paint)
    return () => image.removeEventListener('change', paint)
  }, [image])
  return <canvas width={152} height={112} ref={frame} aria-hidden />
})

type Props = {
  prints: (Pick<Print, 'id' | 'image'> & { still?: string })[]
  video?: boolean
  active: number
  blocked: boolean
  pick: () => void
  inspect: (index: number) => void
  move: (from: number, to: number) => void
  remove: () => void
}

export function Strip({ prints, video = false, active, blocked, pick, inspect, move, remove }: Props) {
  const count = prints.length
  const unit = video ? '段' : '张'
  const media = video ? '视频' : '照片'
  const mixed = video && prints.some((p) => p.still)
  const follow = useRef<HTMLButtonElement | null>(null)
  const { tape, drag, suppress, start, travel, finish, lost } = useReorder(count, blocked, inspect, move)
  useLayoutEffect(() => {
    const bin = tape.current
    if (follow.current) {
      follow.current.focus({ preventScroll: true })
      follow.current = null
    }
    const selected = bin?.querySelector<HTMLElement>('[aria-current=true]')
    if (!bin || !selected) return
    const left = selected.offsetLeft,
      right = left + selected.offsetWidth
    if (left < bin.scrollLeft) bin.scrollLeft = left
    else if (right > bin.scrollLeft + bin.clientWidth) bin.scrollLeft = right - bin.clientWidth
  }, [active, prints])

  return (
    <section className="mt-strip" aria-label={(mixed ? '片段' : media) + '顺序'}>
      <div className="mt-strip-track">
        <div className="mt-frames" ref={tape}>
          {prints.map(({ id, image, still }, i) => (
            <button
              key={id}
              type="button"
              title={'第 ' + (i + 1) + ' ' + unit + '，按住拖动或用 Alt 加方向键调序'}
              aria-label={'第 ' + (i + 1) + ' ' + unit + (still ? '照片' : media)}
              data-frame={i}
              data-from={drag?.from === i || undefined}
              data-to={drag?.to === i || undefined}
              aria-current={i === active || undefined}
              disabled={blocked}
              onClick={(e) => {
                if (!suppress.current || e.detail === 0) inspect(i)
              }}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
                e.preventDefault()
                const next = hold(i + (e.key === 'ArrowLeft' ? -1 : 1), 0, count - 1)
                if (e.altKey) {
                  if (next === i) return
                  follow.current = e.currentTarget
                  move(i, next)
                } else {
                  inspect(next)
                  tape.current
                    ?.querySelector<HTMLButtonElement>('[data-frame="' + next + '"]')
                    ?.focus({ preventScroll: true })
                }
              }}
              onPointerDown={(e) => start(e, i)}
              onPointerMove={travel}
              onPointerUp={finish}
              onPointerCancel={lost}
              onLostPointerCapture={lost}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Proof image={image} />
              {still && (
                <i className="sp-print" aria-hidden>
                  <Picture size={13} />
                </i>
              )}
              <span>{String(i + 1).padStart(2, '0')}</span>
            </button>
          ))}
          {drag && prints[drag.from] && (
            <div className="mt-lift" aria-hidden>
              <Proof image={prints[drag.from].image} />
            </div>
          )}
        </div>
        {count < limit && (
          <button
            type="button"
            className="mt-more"
            aria-label={video ? '添加视频或照片' : '添加照片'}
            title={'最多 8 ' + unit}
            disabled={blocked}
            onClick={pick}
          >
            <Plus />
          </button>
        )}
      </div>
      <div className="mt-steps">
        <span>
          {drag ? '移到第 ' + (drag.to + 1) + ' ' + unit : '第 ' + (active + 1) + ' ' + unit}{' '}
          <em> / {count}</em>
        </span>
        <button type="button" disabled={blocked || !active} onClick={() => move(active, active - 1)}>
          <ChevronLeft />
          前移
        </button>
        <button
          type="button"
          disabled={blocked || active === count - 1}
          onClick={() => move(active, active + 1)}
        >
          后移
          <ChevronRight />
        </button>
        <button
          type="button"
          disabled={blocked}
          onClick={remove}
          aria-label={'移出当前' + (prints[active]?.still ? '照片' : media)}
          title="仅从短片中移出"
        >
          <Trash2 />
          <span>移出</span>
        </button>
      </div>
    </section>
  )
}
