// A mobile number pad may shrink only the visual viewport. Keep the
// controls inside it, leaving zooming and browser navigation alone.
export function fitKeypad(node: HTMLDialogElement) {
  const viewport = window.visualViewport
  const fit = () => {
    const keyboard = viewport && viewport.scale === 1 && viewport.height < innerHeight - 110
    const height = keyboard ? viewport.height : innerHeight
    const y = keyboard ? Math.max(0, viewport.offsetTop) : 0
    node.toggleAttribute('data-short', height < 524)
    node.toggleAttribute('data-tiny', height < 410)
    node.toggleAttribute('data-keypad', !!keyboard)
    node.style.setProperty('--ticket-space', height + 'px')
    node.style.top = y + 'px'
    node.style.bottom = Math.max(0, innerHeight - height - y) + 'px'
  }
  fit()
  viewport?.addEventListener('scroll', fit)
  viewport?.addEventListener('resize', fit)
  window.addEventListener('resize', fit)
  return () => {
    viewport?.removeEventListener('scroll', fit)
    viewport?.removeEventListener('resize', fit)
    window.removeEventListener('resize', fit)
  }
}
