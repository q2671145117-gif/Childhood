import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, Download, ExternalLink, Printer } from 'lucide-react'
import { cue } from '../../cue'
import { full, outline } from './inks'
import { loadType, ticket } from './ticket'
import { Impression } from './Impression'
import { places } from '../places'
import { Edition } from './edition'
import './press.css'
import './edition.css'

const namesOfInks = ['海水蓝', '日光黄', '石榴红', '松烟墨']
// Only four on/off choices per drawing, for the life of this document.
// Returning from print preview or a different room never starts a ticket over.
const work = places.map(() => 0)
type Props = { origin: number; close: () => void }
const format = (n: number) => String(n + 1).padStart(2, '0')
function firstClear(inks: number) {
  return namesOfInks.findIndex((_, i) => !(inks & (1 << i)))
}

export default function Press({ origin, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const edition = useRef<HTMLButtonElement>(null)
  const [ready, loaded] = useState(false)
  const [index, visit] = useState(origin)
  const [inks, mix] = useState(work[origin])
  const [saving, save] = useState(false)
  const [failed, fail] = useState(false)
  const [png, image] = useState('')
  const [proof, print] = useState(!!history.state?.sixTickets)
  const revision = useRef(0)
  const name = places[index].name
  const next = firstClear(inks)
  const colors = namesOfInks.filter((_, i) => inks & (1 << i))
  const here = format(index)
  const filename = '小小的镜头-' + here + '-' + name + (inks ? '' : '-涂色') + '.png'

  useLayoutEffect(() => {
    const el = dialog.current!
    let disposed = false
    function page() {
      if (history.state?.letterpress) print(!!history.state?.sixTickets)
    }
    window.addEventListener('popstate', page)
    el.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    loadType().then(() => {
      if (!disposed) loaded(true)
    })
    return () => {
      disposed = true
      revision.current++
      window.removeEventListener('popstate', page)
      el.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  const visited = useRef(false)
  useLayoutEffect(() => {
    if (!ready) return
    const host = dialog.current!
    host.scrollTop = 0
    if (proof) {
      visited.current = true
      host.querySelector<HTMLElement>('.press-back')?.focus({ preventScroll: true })
    } else if (visited.current) edition.current?.focus({ preventScroll: true })
    else host.querySelector<HTMLElement>('.ink-slip')?.focus({ preventScroll: true })
  }, [proof, ready])
  useEffect(
    () => () => {
      if (png) URL.revokeObjectURL(png)
    },
    [png],
  )

  function resetLink() {
    revision.current++
    fail(false)
    save(false)
    image('')
  }
  function jump(to: number) {
    if (index === to) return
    resetLink()
    visit(to)
    mix(work[to])
    cue('paper', 0.42)
  }
  const turn = (step: number) => jump((index + step + places.length) % places.length)
  function choose(n: number) {
    if (n < 0 || !ready || proof) return
    resetLink()
    const mask = work[index] ^ (1 << n)
    if (mask < work[index]) cue('paper', 0.34)
    work[index] = mask
    mix(mask)
  }
  function showSheet() {
    resetLink()
    history.pushState({ ...history.state, sixTickets: true }, '')
    print(true)
  }
  function back() {
    if (!proof) close()
    else if (history.state?.sixTickets) history.back()
    else print(false)
  }
  async function download() {
    if (saving || !ready) return
    const id = ++revision.current
    save(true)
    fail(false)
    const paper = document.createElement('canvas')
    try {
      let url = png
      if (!url) {
        ticket(paper, index, name, inks || outline, 4)
        const blob = await new Promise<Blob | null>((done) => paper.toBlob(done, 'image/png'))
        if (id !== revision.current || !dialog.current?.open || document.hidden) return
        if (!blob?.size || paper.getContext('2d')?.isContextLost?.()) throw Error('print')
        url = URL.createObjectURL(blob)
        image(url)
      }
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      dialog.current!.append(link)
      link.click()
      link.remove()
    } catch {
      if (id === revision.current) fail(true)
    } finally {
      if (id === revision.current) save(false)
      paper.width = paper.height = 0
    }
  }

  // The browser may focus the body when a download starts or a focused
  // preview disappears. Keep the press shortcuts until the dialog closes.
  useLayoutEffect(() => {
    if (!ready || proof) return
    const shortcut = (e: KeyboardEvent) => {
      if (
        !dialog.current?.open ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn(e.key === 'ArrowLeft' ? -1 : 1)
      else if (e.key === 'Home' || e.key === 'End') jump(e.key === 'Home' ? 0 : places.length - 1)
      else if (/^[1-4]$/.test(e.key)) {
        if (!e.repeat) choose(Number(e.key) - 1)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  return createPortal(
    <dialog
      className="island-press"
      ref={dialog}
      aria-label={proof ? '打印海岛纪念票' : '海岛印刷所'}
      onCancel={(e) => {
        e.preventDefault()
        back()
      }}
    >
      {proof && ready ? (
        <Edition back={back} />
      ) : (
        <div className="press-floor">
          <button type="button" className="press-back" onClick={back}>
            <ArrowLeft />
            漫游图
          </button>
          <button
            type="button"
            ref={edition}
            className="press-edition"
            aria-label="整版打印六张纪念票"
            onClick={showSheet}
            disabled={!ready}
          >
            <Printer />
            整版打印
          </button>
          <div className="press-title">
            <h2>海岛印刷所</h2>
            <em lang="en">Childhood by the sea</em>
          </div>
          <div className="press-places">
            <div className="press-pager">
              <button type="button" aria-label="上一张纪念票" onClick={() => turn(-1)}>
                <ArrowLeft />
              </button>
              <span aria-hidden>
                <b>{here}</b> / 06
              </span>
              <button type="button" aria-label="下一张纪念票" onClick={() => turn(1)}>
                <ArrowRight />
              </button>
            </div>
            <h3 key={here}>{name}</h3>
            <p>
              点票面，一层一层套色。
              <br />
              点印章，可以添色或褪色。
            </p>
          </div>
          {ready ? (
            <Impression
              index={index}
              name={name}
              inks={inks}
              next={namesOfInks[next]}
              turn={turn}
              press={() => choose(next)}
            />
          ) : (
            <div role="status" className="ink-desk">
              正在铺纸
            </div>
          )}
          <section className="press-pads" aria-label="套色印章">
            <div className="ink-box">
              {namesOfInks.map((color, i) => {
                const down = !!(inks & (1 << i))
                return (
                  <button
                    key={color}
                    type="button"
                    aria-pressed={down}
                    disabled={!ready}
                    data-ink={i}
                    aria-label={color}
                    aria-keyshortcuts={String(i + 1)}
                    title={(down ? '去掉' : '印上') + color + ' （' + (i + 1) + '）'}
                    onClick={() => choose(i)}
                  >
                    <span className="ink-die" aria-hidden>
                      <i>{down && <Check />}</i>
                    </span>
                    <span>{color}</span>
                  </button>
                )
              })}
            </div>
            <span className="ink-status" role="status">
              {name + '，已印' + colors.length + '色。' + colors.join('、')}
            </span>
            <div className="ink-take">
              <button
                className="press-action"
                type="button"
                onClick={download}
                disabled={!ready}
                aria-disabled={saving}
                aria-busy={saving}
              >
                <Download />
                {saving
                  ? '正在制图'
                  : failed
                    ? '重试保存'
                    : inks === full
                      ? '保存纪念票'
                      : inks
                        ? '保存当前配色'
                        : '保存涂色线稿'}
              </button>
              {png ? (
                <a href={png} target="_blank" rel="noopener noreferrer">
                  打开大图 <ExternalLink />
                </a>
              ) : (
                <span className="ink-hint" data-important={failed || inks === full || undefined}>
                  {failed
                    ? '保存未完成，请再试一次。'
                    : inks === full
                      ? '四色齐了，收好这张票。'
                      : '点票面套色，点印章添色或褪色'}
                </span>
              )}
            </div>
          </section>
        </div>
      )}
    </dialog>,
    document.body,
  )
}
