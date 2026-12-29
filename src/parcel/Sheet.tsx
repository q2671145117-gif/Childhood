import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ground, paper, words, souvenir, seasons } from './stationery'
import { type Letter, maxLines, pageWidth, type Stroke } from './writing'
import Pencil from './Pencil'
import { sceneStyle } from '../scene'

export function Postage({
  art,
  index,
  current,
  select,
}: {
  art: HTMLImageElement
  index: number
  current: boolean
  select: () => void
}) {
  const stamp = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const g = stamp.current!.getContext('2d')
    if (!g) return
    g.clearRect(0, 0, 234, 288)
    souvenir(g, art, index, 234)
  }, [art, index])
  const { name, place } = seasons[index]
  return (
    <button
      className="mail-choice"
      aria-label={name + ' · ' + place}
      aria-pressed={current}
      title={name + ' · ' + place}
      type="button"
      onClick={select}
    >
      <canvas ref={stamp} aria-hidden width={234} height={288} />
      <i aria-hidden />
    </button>
  )
}

type Props = {
  art: HTMLImageElement
  letter: Letter
  lines: string[]
  drawing: boolean
  edit: (text: string) => void
  sketch: (line: Stroke) => void
  sheet: RefObject<HTMLDivElement | null>
  error: () => void
}
export function Sheet({ art, letter, lines, drawing, edit, sketch, sheet, error }: Props) {
  const card = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const [writing, write] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const { season } = letter
  const over = lines.length > maxLines
  useLayoutEffect(() => {
    const canvas = card.current!
    try {
      ground(paper(canvas, 2.5), art, letter)
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        canvas.animate(
          [
            { opacity: 0.66, filter: 'brightness(1.09)' },
            { opacity: 1, filter: 'brightness(1)' },
          ],
          { duration: 460 },
        )
    } catch {
      error()
    }
  }, [art, season])
  useLayoutEffect(() => {
    const canvas = ink.current!
    try {
      const pen = canvas.width === 1050 ? canvas.getContext('2d') : paper(canvas, 2.5)
      if (!pen) throw Error('ink')
      pen.clearRect(0, 0, 420, 594)
      if (!writing) words(pen, lines)
    } catch {
      error()
    }
  }, [writing, lines])
  // Keep the editable surface in the same coordinate system as the
  // print, including at fractional zoom. A 19px type size also avoids
  // triggering a second automatic zoom from mobile Safari on focus.
  useLayoutEffect(() => {
    const page = card.current!.parentElement!
    const field = textarea.current!
    const update = (width: number) => field.style.setProperty('--writing-scale', String(width / pageWidth))
    const box = new ResizeObserver(([entry]) => update(entry.contentRect.width))
    update(page.clientWidth)
    box.observe(page)
    return () => box.disconnect()
  }, [])
  // Keep the cursor visible when an on-screen keyboard takes over the
  // lower part of the page. Never resize or redraw the subject being edited.
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    if (!viewport || !writing) return
    const field = textarea.current!
    const dialog = field.closest('dialog')!
    const fit = () => {
      const rect = field.getBoundingClientRect()
      if (rect.bottom < viewport.offsetTop + viewport.height && rect.top >= viewport.offsetTop) return
      if (viewport.height < innerHeight * 0.8) dialog.scrollTop += rect.top - viewport.offsetTop - 15
    }
    viewport.addEventListener('resize', fit)
    fit()
    return () => viewport.removeEventListener('resize', fit)
  }, [writing])
  return (
    <div
      className="mail-leaf"
      ref={sheet}
      style={sceneStyle({ '--pen-color': seasons[season].shade })}
      data-writing={writing || undefined}
      data-sketch={drawing || undefined}
    >
      <canvas className="mail-ground" ref={card} aria-hidden />
      <canvas className="mail-words" ref={ink} aria-hidden />
      <textarea
        ref={textarea}
        className="mail-lines"
        aria-label="回信内容"
        aria-describedby="mail-hint"
        aria-invalid={over}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={3000}
        aria-hidden={drawing}
        disabled={drawing}
        value={letter.text}
        placeholder={!drawing && !letter.strokes.length ? seasons[season].hint : ''}
        onChange={(e) => edit(e.target.value)}
        onFocus={() => write(true)}
        onBlur={() => write(false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
      />
      <Pencil fault={error} enabled={drawing} color={letter.pencil} marks={letter.strokes} add={sketch} />
      <span aria-hidden className="mail-sprig" key={season} data-time={season}>
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} style={sceneStyle({ '--j': i, '--s': (i * 37 + 13) % 97 })} />
        ))}
      </span>
    </div>
  )
}
