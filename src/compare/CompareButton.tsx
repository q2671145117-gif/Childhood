import { Blend } from 'lucide-react'
import { useLazyDialog } from '../useLazyDialog'
import type { Photo } from '../types'
import type { ComparisonMemory } from './Compare'

type Props = {
  left: Photo[]
  right: Photo[]
  a: number
  b: number
  pause?: () => void
}

// In the cinema the two sides draw from the same temporary tray. At
// the light table each has its own roll. Each new opening gets its own
// return position. Always resolve both sides against the live public set.
export function CompareButton({ left, right, a, b, pause }: Props) {
  const { entry, busy, failed, shown, open, close } = useLazyDialog<
    Pick<Props, 'a' | 'b'> & { memory: ComparisonMemory },
    Pick<Props, 'left' | 'right'>
  >(
    'compare',
    () => import('./Compare'),
    () => ({
      a,
      b,
      memory: {},
    }),
    pause,
  )
  return (
    <>
      <button
        ref={entry}
        className="compare-key"
        type="button"
        aria-label="叠片"
        aria-haspopup="dialog"
        aria-busy={busy}
        onClick={open}
        title="把两张照片叠起来看"
      >
        <Blend aria-hidden />
        {failed ? '重试' : '叠片'}
      </button>
      {shown && <shown.Show {...shown.snapshot} left={left} right={right} close={close} />}
    </>
  )
}
