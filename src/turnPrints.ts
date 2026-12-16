// The same two DOM prints trade places. Measure their visible paper, including
// an off-centre portrait, rather than assuming equal landscape rectangles.
export function layoutOfPair(stage: HTMLElement) {
  return Array.from(stage.querySelectorAll<HTMLElement>('[data-exposure]'), (node) => {
    const button = node.querySelector('button')!
    const rect = button.getBoundingClientRect()
    return {
      node,
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      width: button.clientWidth,
      angle: node.classList.contains('duet-print') ? -4 : 0,
    }
  })
}
export function turnPrints(stage: HTMLElement, before: ReturnType<typeof layoutOfPair>) {
  const final = layoutOfPair(stage)
  const motions = final.map(({ node, x, y, width, angle }, i) => {
    const from = before[i]
    const dx = from.x - x,
      dy = from.y - y,
      ratio = from.width / Math.max(1, width)
    const near = !angle
    const swing = Math.min(124, Math.max(38, Math.hypot(dx, dy) * 0.21))
    const vertical = Math.abs(dx) < Math.abs(dy)
    const midX = dx * 0.54 + (vertical ? swing * (near ? -1 : 0.74) : 0)
    const midY = dy * 0.54 + (vertical ? 0 : swing * (near ? -1 : 0.74))
    const midScale = ((ratio + 1) / 2) * (near ? 1.1 : 0.78)
    return node.animate(
      [
        {
          transform:
            'translate(' + dx + 'px,' + dy + 'px) rotate(' + from.angle + 'deg) scale(' + ratio + ')',
          offset: 0,
        },
        {
          transform:
            'translate(' +
            midX +
            'px,' +
            midY +
            'px) rotate(' +
            (near ? -8 : 9) +
            'deg) scale(' +
            midScale +
            ')',
          offset: 0.46,
        },
        { transform: 'translate(0px,0px) rotate(' + angle + 'deg) scale(1)', offset: 1 },
      ],
      { duration: 940, easing: 'cubic-bezier(.54,.01,.09,1)' },
    )
  })
  stage.toggleAttribute('data-turning', true)
  // Flush the entirely new layout before enabling transitions between days.
  stage.removeAttribute('data-reset')
  function stop() {
    motions.forEach((animation) => animation.cancel())
    stage.removeAttribute('data-turning')
  }
  motions[0].onfinish = stop
  return stop
}
