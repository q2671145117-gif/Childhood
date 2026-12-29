import type { Drop } from '../pigment'
import { Aperture } from 'lucide-react'
import { useLazyDialog } from '../useLazyDialog'

export function Invite({ tone, palette }: { tone: Drop; palette: Drop[] }) {
  const { entry, shown, busy, failed, open, close } = useLazyDialog(
    'prism',
    () => import('./Prism'),
    () => ({
      palette: [tone, ...palette.filter((d) => d.hex !== tone.hex)].slice(0, 5),
    }),
  )
  return (
    <>
      <button
        ref={entry}
        className="prism-open"
        aria-haspopup="dialog"
        aria-busy={busy}
        onClick={open}
        aria-label="打开万花筒"
      >
        <Aperture aria-hidden size={19} />
        {failed ? '重试' : '万花筒'}
      </button>
      {shown && <shown.Show {...shown.snapshot} close={close} />}
    </>
  )
}
