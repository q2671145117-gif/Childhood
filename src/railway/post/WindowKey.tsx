import { Camera } from 'lucide-react'
import { useLazyDialog } from '../../useLazyDialog'

export type Stop = { day: string; night: boolean }

export function WindowKey({ day, night }: Stop) {
  const { entry, busy, failed, shown, open, close } = useLazyDialog<Stop>(
    'postcard',
    () => import('./Postcard'),
    () => ({ day, night }),
  )
  return (
    <>
      <button
        ref={entry}
        type="button"
        className="train-camera-key"
        aria-haspopup="dialog"
        aria-busy={busy}
        onClick={open}
        title="用窗外的插画做一张明信片"
      >
        <Camera aria-hidden />
        {failed ? '重新打开' : '拍明信片'}
      </button>
      {shown && <shown.Show {...shown.snapshot} close={close} />}
    </>
  )
}
