import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, Download, Film, Mail, PencilLine, Printer, Redo2, Send, Undo2 } from 'lucide-react'
import { cue } from '../cue'
import { sceneStyle } from '../scene'
import { newLetter, maxLines, pencils, type Letter, type Draft } from './writing'
import { supplies, linesOf, keepsake, seasons } from './stationery'
import { Sheet, Postage } from './Sheet'
import Flight, { type Journey } from './Flight'
import { FlightFilm } from './FlightFilm'
import './reply.css'

type Props = { memory: Draft; close: () => void; tide: (moving: boolean) => void }
type Stage = 'desk' | 'flying' | 'landed' | 'film'
const rest = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export default function Reply({ memory, close, tide }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const print = useRef<HTMLCanvasElement>(null)
  const bookmark = useRef<HTMLButtonElement>(null)
  const [letter, set] = useState(() => memory.current ?? newLetter())
  const [art, show] = useState<HTMLImageElement>()
  const [failed, fail] = useState(false)
  const [edition, again] = useState(0)
  const [drawing, draw] = useState(false)
  const [flight, fly] = useState<Journey>()
  const [stage, go] = useState<Stage>('desk')
  const [warning, warn] = useState('')
  const [download, link] = useState('')
  const [saving, save] = useState(false)
  const revision = useRef(0)
  const current = seasons[letter.season]
  const measuring = useMemo(() => document.createElement('canvas').getContext('2d'), [edition])
  const lines = useMemo(() => (measuring ? linesOf(measuring, letter.text) : []), [letter.text, measuring])
  const over = lines.length > maxLines
  const blocked = over || !art || failed || !measuring
  const blank = !letter.text.trim() && !letter.strokes.length
  const desk = stage === 'desk'
  const flying = stage === 'flying'
  const cinema = stage === 'film'
  const supportsFilm =
    typeof Worker === 'function' && typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'
  const fault = () => fail(true)

  useLayoutEffect(() => {
    const modal = dialog.current!
    const lost = (event: Event) => {
      const canvas = event.target
      if (canvas instanceof HTMLCanvasElement && canvas.closest('.mail-workspace')) {
        fail(true)
        fly(undefined)
        go('desk')
      }
    }
    modal.addEventListener('contextlost', lost, true)
    modal.showModal()
    window.dispatchEvent(new Event('exhibit-dialog'))
    return () => {
      revision.current++
      modal.removeEventListener('contextlost', lost, true)
      modal.close()
      window.dispatchEvent(new Event('exhibit-dialog'))
    }
  }, [])
  useEffect(() => {
    let disposed = false
    supplies().then(
      (art) => {
        if (!disposed) show(art)
      },
      () => {
        if (!disposed) fail(true)
      },
    )
    return () => {
      disposed = true
    }
  }, [edition])
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download)
    },
    [download],
  )
  useLayoutEffect(() => {
    if (desk || cinema) return
    tide(true)
    return () => tide(false)
  }, [desk, cinema, tide])
  useLayoutEffect(() => {
    memory.current = letter
  }, [letter, memory])

  function change(fields: Partial<Letter>) {
    revision.current++
    warn('')
    link('')
    save(false)
    set((old) => ({ ...old, ...fields }))
  }
  function season(index: number) {
    if (letter.season === index) return
    cue('seal', index / 4)
    change({ season: index })
  }
  function undo(forward = false) {
    const from = forward ? letter.undone : letter.strokes
    const line = from.at(-1)
    if (!line) return
    if (forward) change({ undone: from.slice(0, -1), strokes: [...letter.strokes, line] })
    else change({ strokes: from.slice(0, -1), undone: [...letter.undone, line] })
  }
  function copy(url: string) {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download =
      ['小小的镜头', current.name + '日' + (blank ? '信纸' : '回信'), letter.written].join('-') + '.png'
    dialog.current!.append(anchor)
    anchor.click()
    anchor.remove()
  }
  async function keep() {
    if (!art || blocked || saving) return
    if (download) return copy(download)
    const id = ++revision.current
    save(true)
    warn('')
    let original: HTMLCanvasElement | undefined
    try {
      original = keepsake(art, letter)
      const page = original
      const blob = await new Promise<Blob | null>((ok) => page.toBlob(ok, 'image/png'))
      if (id !== revision.current || !dialog.current?.open || document.hidden) return
      if (!blob?.size || page.getContext('2d')?.isContextLost?.()) throw Error('png')
      const url = URL.createObjectURL(blob)
      link(url)
      copy(url)
    } catch {
      if (id === revision.current) warn('没能保存，请再试一次或打印信笺。')
    } finally {
      if (original) original.width = original.height = 0
      if (id === revision.current) save(false)
    }
  }

  useLayoutEffect(() => {
    const press = print.current!
    function prepare() {
      if (!art || blocked) return
      try {
        keepsake(art, letter, 5, false, press)
      } catch {
        press.width = press.height = 0
        warn('打印准备失败，请先保存信笺。')
      }
    }
    const clear = () => {
      press.width = press.height = 0
    }
    window.addEventListener('beforeprint', prepare)
    window.addEventListener('afterprint', clear)
    return () => {
      clear()
      window.removeEventListener('beforeprint', prepare)
      window.removeEventListener('afterprint', clear)
    }
  }, [art, letter, blocked])

  function depart() {
    if (!art || blocked || blank || !page.current || flying) return
    warn('')
    const from = page.current.getBoundingClientRect()
    fly({ from, letter, art })
    go(rest() ? 'landed' : 'flying')
  }
  function land(failed = false) {
    if (failed) {
      warn('飞行画面暂时打不开，信笺仍可保存。')
      go('desk')
    } else go('landed')
  }
  function back() {
    if (desk) close()
    else if (cinema) {
      cinemaReturn.current = true
      go('landed')
    } else {
      go('desk')
      fly(undefined)
    }
  }
  const cinemaReturn = useRef(false)
  const previous = useRef(stage)
  useLayoutEffect(() => {
    if (stage === previous.current) return
    previous.current = stage
    if (stage === 'landed' && cinemaReturn.current) {
      dialog.current?.querySelector<HTMLButtonElement>('.mail-cinema')?.focus({ preventScroll: true })
      cinemaReturn.current = false
      return
    }
    if (desk) bookmark.current?.focus({ preventScroll: true })
    else dialog.current?.querySelector<HTMLButtonElement>('.mail-exit')?.focus({ preventScroll: true })
  }, [stage])
  const help = over
    ? '超出信纸 ' + (lines.length - maxLines) + ' 行，请精简后再保存'
    : drawing
      ? '在信纸上画画，换颜色或撤销上一笔'
      : letter.text
        ? '已写 ' + lines.length + ' / ' + maxLines + ' 行'
        : '点信纸写字，也可以用彩铅画画'
  const saveLabel = saving ? '正在生成' : download ? '再次下载' : blank ? '保存信纸' : '保存回信'
  const keepButton = (
    <button type="button" className="mail-download" disabled={blocked || saving} onClick={keep}>
      {download ? <Check /> : <Download />}
      {saveLabel}
    </button>
  )

  return createPortal(
    <dialog
      className="mail-studio"
      aria-label="给未来回信"
      data-stage={stage}
      data-season={letter.season}
      ref={dialog}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (desk && drawing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault()
          undo(e.shiftKey)
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        back()
      }}
    >
      <div className="mail-banner">
        <button
          type="button"
          onClick={back}
          aria-label={desk ? '返回信件' : cinema ? '返回海面' : '返回书桌'}
          className="mail-exit"
        >
          <ArrowLeft />
          <span>{desk ? '返回信件' : cinema ? '返回海面' : '返回书桌'}</span>
        </button>
        {desk ? <h2>给未来回信</h2> : <span aria-hidden />}
        {flying ? (
          <button type="button" onClick={() => land()} className="mail-skip">
            跳过
          </button>
        ) : (
          <button type="button" className="mail-press" onClick={() => window.print()} disabled={blocked}>
            <Printer />
            {blank ? '打印信纸' : '打印回信'}
          </button>
        )}
      </div>
      {failed || !measuring ? (
        <div className="mail-hold" role="alert">
          <p>暂时没能铺开信纸。</p>
          <button
            type="button"
            onClick={() => {
              fail(false)
              show(undefined)
              again((n) => n + 1)
            }}
          >
            再试一次
          </button>
        </div>
      ) : !art ? (
        <div className="mail-hold" role="status">
          正在铺开信纸…
        </div>
      ) : (
        <div className="mail-workspace" inert={!desk} aria-hidden={!desk}>
          <div className="mail-desk">
            <Sheet
              art={art}
              letter={letter}
              lines={lines}
              drawing={drawing}
              sheet={page}
              edit={(text) => change({ text })}
              sketch={(line) => change({ strokes: [...letter.strokes, line], undone: [] })}
              error={fault}
            />
          </div>
          <section className="mail-tin" aria-label="回信工具">
            <div className="mail-title" aria-hidden>
              <span>Childhood in Light</span>
              <strong>{current.place}</strong>
            </div>
            <div className="mail-rack" role="group" aria-label="选择邮票和信纸">
              {seasons.map((s, index) => (
                <Postage
                  key={s.name}
                  art={art}
                  index={index}
                  current={letter.season === index}
                  select={() => season(index)}
                />
              ))}
            </div>
            <div className="mail-switch" role="group" aria-label="写字或画画">
              <button type="button" aria-pressed={!drawing} onClick={() => draw(false)}>
                <Mail />
                写字
              </button>
              <button type="button" aria-pressed={drawing} onClick={() => draw(true)}>
                <PencilLine />
                画画
              </button>
            </div>
            {drawing && (
              <div className="mail-crayons">
                <div role="group" aria-label="彩铅颜色">
                  {pencils.map(([name, color], index) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={letter.pencil === index}
                      onClick={() => {
                        if (index !== letter.pencil) {
                          set((old) => ({ ...old, pencil: index }))
                          cue('pigment', index / 5)
                        }
                      }}
                      aria-label={name}
                      title={name}
                      style={sceneStyle({ '--crayon': color })}
                    >
                      <span>{letter.pencil === index && <Check />}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-label="撤销上一笔"
                  title="撤销上一笔"
                  disabled={!letter.strokes.length}
                  onClick={() => undo()}
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  aria-label="重做一笔"
                  title="重做一笔"
                  disabled={!letter.undone.length}
                  onClick={() => undo(true)}
                >
                  <Redo2 />
                </button>
              </div>
            )}
            <p id="mail-hint" className="mail-tip" data-warn={over || !!warning || undefined} role="status">
              {warning || help}
            </p>
            <div className="mail-actions">
              {keepButton}
              <button
                type="button"
                className="mail-launch"
                ref={bookmark}
                disabled={blocked || blank}
                onClick={depart}
              >
                <Send />
                折成纸飞机
              </button>
            </div>
            <small>只在本页放飞，不上传。离开展厅或刷新后清空。</small>
          </section>
        </div>
      )}
      {flying && flight && <Flight trip={flight} land={land} />}
      {cinema && flight && <FlightFilm flight={flight} />}
      {stage === 'landed' && (
        <div className="mail-altitude">
          <h2>愿风替你记得</h2>
          <div className="mail-actions" data-movie={supportsFilm || undefined}>
            {keepButton}
            {supportsFilm && (
              <button type="button" className="mail-cinema" onClick={() => go('film')}>
                <Film />
                飞行短片
              </button>
            )}
            <button type="button" onClick={depart} className="mail-launch">
              <Send />
              再飞一次
            </button>
          </div>
          <p role="status">{warning || '回信仍在书桌上，没有寄出。'}</p>
        </div>
      )}
      <canvas className="mail-print" aria-hidden ref={print} />
      <p className="mail-print-note">请先检查信笺的内容与长度。</p>
    </dialog>,
    document.body,
  )
}
