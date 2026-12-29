import { memo, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { CompareButton } from './compare/CompareButton'
import { Star } from './Star'
import { TileProof } from './ProofLoss'
import { useLibrary } from './store'
import { tray, useSelectedPhotos } from './selection'
import { quiet } from './useTrack'
import { cue } from './cue'
import type { GalleryProps } from './types'
import './pickStrip.css'

// Only a sheet in picking mode follows changes to the in-memory reel.
// In particular, starring a photo in the viewer keeps the sheet at rest.
const hidden = () => undefined
export function useRanks(active: boolean) {
  const order = useSyncExternalStore<readonly string[] | undefined>(tray.listen, active ? tray.read : hidden)
  return useMemo(() => order && new Map(order.map((id, n) => [id, n + 1])), [order])
}

export function pick(id: string, source: HTMLButtonElement) {
  const added = tray.toggle(id)
  if (!added) return
  cue('paper', added.add ? 0.26 : 0.16)
  const bar = source.closest('.print-index')?.querySelector('.pick-strip')
  const star = bar?.querySelector<HTMLElement>('.pick-spark')
  if (!star) return
  star.getAnimations().forEach((a) => a.cancel())
  if (!added.add || quiet()) return
  const from = source.querySelector('img')?.getBoundingClientRect()
  const to = bar?.querySelector('.pick-count')?.getBoundingClientRect()
  if (!from || !to) return
  const x = from.x + from.width / 2 - to.x - to.width / 2
  const y = from.y + from.height / 2 - to.y - to.height / 2
  // The traveller is a single ink star, never a second image or a bitmap.
  const at = (x: number, y: number, turn: number, size: number) =>
    'translate(' + x + 'px,' + y + 'px) rotate(' + turn + 'deg) scale(' + size + ')'
  star.animate(
    [
      { transform: at(x, y, 12, 0.32), opacity: 0 },
      { transform: at(x * 0.92, y - 24, -12, 1.28), opacity: 1, offset: 0.23 },
      { transform: at(x * 0.32 + 12, y * 0.58 - 30, 8, 0.79), opacity: 1, offset: 0.65 },
      { transform: at(0, -9, 42, 0.5), opacity: 0 },
    ],
    { duration: 590, easing: 'cubic-bezier(.18,.54,.22,1)' },
  )
}

export const PickStrip = memo(function PickStrip({
  open,
  range,
  undo,
}: Pick<GalleryProps, 'open'> & { range?: ReactNode; undo?: ReactNode }) {
  const { photos } = useLibrary()
  const selected = useSelectedPhotos(photos)
  const count = selected.length
  return (
    <div className="pick-strip" role="group" aria-label="选片台">
      <div className="pick-count">
        {undo}
        <em className="pick-spark" aria-hidden>
          <Star lit />
        </em>
        <span role="status" aria-atomic>
          已选 <b key={count}>{count}</b> <span className="pick-unit">张</span>
        </span>
      </div>
      {count > 0 ? (
        <button
          className="pick-fan"
          type="button"
          aria-label="查看已选照片"
          title="查看已选照片"
          onClick={() => open(selected, count - 1, 'tray')}
        >
          {selected.slice(-3).map((p) => (
            <span key={p.id}>
              <TileProof alt="" photo={p} src={p.thumb} draggable={false} decoding="async" />
            </span>
          ))}
        </button>
      ) : null}
      <span className="pick-nudge">
        {count === 0 ? (
          <>
            <span>点照片加入放映室</span>
            <span>再点取消</span>
          </>
        ) : count === 1 ? (
          '再选一张就能叠片'
        ) : (
          '再点照片取消选择'
        )}
      </span>
      {range}
      {count > 1 && <CompareButton left={selected} right={selected} a={count - 2} b={count - 1} />}
      {count > 0 && (
        <a href="#/screening">
          放映室 <ArrowUpRight aria-hidden />
        </a>
      )}
    </div>
  )
})
