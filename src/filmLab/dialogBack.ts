import type { KeyboardEvent, SyntheticEvent } from 'react'

// Chromium may make successive native cancel events non-cancellable.
// Step back on the key itself so a second Escape cannot hide a live
// editor (or bypass the discard prompt). Preserve platform dismissals
// and clean up if a native close really did remove the modal.
export function dialogBack(back: () => void, close: () => void) {
  return {
    onKeyDown(e: KeyboardEvent<HTMLDialogElement>) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) back()
    },
    onCancel(e: SyntheticEvent<HTMLDialogElement>) {
      e.stopPropagation()
      if (e.cancelable) {
        e.preventDefault()
        back()
      }
    },
    onClose(e: SyntheticEvent<HTMLDialogElement>) {
      e.stopPropagation()
      if (e.target === e.currentTarget && !e.currentTarget.open && e.currentTarget.isConnected) close()
    },
  }
}
