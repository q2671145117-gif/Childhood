import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Moon, Sun, LoaderCircle, Printer, Stamp } from 'lucide-react'
import { Camera } from '../Marks'
import { useSelection } from '../selection'
import { Flight, Seaside } from './Seaside'
import { useWatercolor } from './Watercolor'
import './atlas.css'
import './print.css'
import { useLazyDialog } from '../useLazyDialog'
import './press/entry.css'

import { places } from './places'
import { onPaper, BackToMap } from './BackToMap'

const count = places.length
const number = (n: number) => String(n + 1).padStart(2, '0')
const format = matchMedia('(max-aspect-ratio: 5/6)')

function initial() {
  const saved = history.state?.atlas
  return Number.isInteger(saved) && places[saved] ? Number(saved) : 2
}

export default function Atlas() {
  const picked = useSelection()
  const [portrait, orient] = useState(format.matches)
  const [stop, set] = useState(initial)
  const workshop = useLazyDialog(
    'letterpress',
    () => import('./press/Press'),
    () => ({
      origin: stop,
    }),
  )
  const { night, ready, failed, waiting, picture, retry, ask } = useWatercolor(portrait)
  const [hidden, rest] = useState(document.hidden)
  const map = useRef<HTMLElement>(null)
  const hover = useRef(0)
  const stops = places.map((place, i) =>
    i === 4 && picked.length
      ? {
          ...place,
          link: '#/screening',
          action: '去放映室',
          note: '已经选了 ' + picked.length + ' 张。回到放映室，排好顺序，给自己放一场电影。',
        }
      : place,
  )
  const here = stops[stop]
  const anchors = stops.map((place) => (portrait ? place.tall : place.wide))

  function focus(index: number) {
    clearTimeout(hover.current)
    set(index)
  }
  function step(direction: number) {
    focus((stop + direction + count) % count)
  }
  function remember(event: MouseEvent, index: number) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button) return
    focus(index)
    history.replaceState(
      {
        ...history.state,
        atlas: index,
        atlasNight: night,
        atlasKey: event.detail === 0 || event.currentTarget.matches(':focus-visible'),
      },
      '',
    )
  }

  useLayoutEffect(() => {
    const turn = () => {
      if (matchMedia('print').matches) return
      orient(format.matches)
    }
    const hide = () => rest(document.hidden)
    document.addEventListener('visibilitychange', hide)
    if (history.state?.atlasKey)
      map.current?.querySelector<HTMLAnchorElement>('.atlas-house[data-here]')?.focus({ preventScroll: true })
    format.addEventListener('change', turn)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      format.removeEventListener('change', turn)
      clearTimeout(hover.current)
    }
  }, [])

  useEffect(() => {
    const move = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        e.isComposing ||
        !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) ||
        document.querySelector('.top.expanded, dialog[open]') ||
        (e.target as HTMLElement)?.closest?.('.top, input, textarea, [contenteditable]')
      )
        return
      e.preventDefault()
      const index =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? count - 1
            : (stop + (e.key === 'ArrowRight' ? 1 : -1) + count) % count
      focus(index)
      map.current?.querySelectorAll<HTMLAnchorElement>('.atlas-house')[index]?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', move)
    return () => window.removeEventListener('keydown', move)
  }, [stop])

  return (
    <section
      className="atlas"
      ref={map}
      data-tall={portrait || undefined}
      data-still={hidden || !!workshop.shown || undefined}
      data-dusk={night || undefined}
      aria-labelledby="atlas-name"
    >
      <div className="atlas-page">
        <div className="atlas-title">
          <h1 id="atlas-name">童年漫游图</h1>
          <em lang="en">Childhood by the sea</em>
          <div aria-hidden className="atlas-seal">
            <Camera />
            <span>小小的镜头</span>
          </div>
        </div>
        <div className="atlas-sea" data-painted={ready || undefined} data-failed={failed || undefined}>
          {picture}
          {ready && <Seaside portrait={portrait} />}
          <nav aria-label="岛上六站">
            {stops.map((s, i) => (
              <a
                href={s.link}
                key={s.name}
                className="atlas-house"
                data-here={i === stop || undefined}
                style={{ '--x': anchors[i][0] + '%', '--y': anchors[i][1] + '%' } as CSSProperties}
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'mouse') return
                  clearTimeout(hover.current)
                  hover.current = window.setTimeout(() => focus(i), 135)
                }}
                onPointerLeave={() => clearTimeout(hover.current)}
                onFocus={() => focus(i)}
                onClick={(event) => remember(event, i)}
              >
                <span>
                  <b aria-hidden>{number(i)}</b>
                  {s.name}
                </span>
              </a>
            ))}
          </nav>
          {ready && <Flight x={anchors[stop][0]} y={anchors[stop][1]} portrait={portrait} />}
          {failed &&
            (ready ? (
              <p role="status" className="atlas-retry">
                另一幅暂未载入，可再试一次
              </p>
            ) : (
              <button className="atlas-retry" onClick={retry}>
                重新载入插画
              </button>
            ))}
        </div>
        <div className="atlas-note">
          <div className="atlas-turn">
            <button aria-label="上一站" onClick={() => step(-1)}>
              <ArrowLeft />
            </button>
            <span aria-hidden>
              <b>{number(stop)}</b> / 06
            </span>
            <button aria-label="下一站" onClick={() => step(1)}>
              <ArrowRight />
            </button>
          </div>
          <div className="atlas-caption" aria-live="polite" aria-atomic="true">
            <h2 key={here.name}>{here.name}</h2>
            <p key={here.note}>{here.note}</p>
          </div>
          <a className="atlas-go" href={here.link} onClick={(e) => remember(e, stop)}>
            {here.action}
            <ArrowUpRight aria-hidden />
          </a>
        </div>
        <ol className="atlas-print" aria-hidden>
          {places.map((s, i) => (
            <li key={s.name}>
              <b>{number(i)}</b>
              <h2>
                <a href={onPaper(s.link)} tabIndex={-1}>
                  {s.name}
                </a>
              </h2>
              <p>{s.note}</p>
            </li>
          ))}
        </ol>
        <div className="atlas-writing" aria-hidden>
          <span>我想记住</span>
          <span>年　　　月　　　日</span>
        </div>
        <div className="atlas-imprint" aria-hidden>
          <span>小小的镜头　·　{night ? '灯火里的海岛' : '夏日的海岛'}</span>
          <BackToMap />
        </div>
        <div className="atlas-keys">
          <button
            className="atlas-hour"
            aria-label={waiting ? '取消切换' : night ? '回到白天' : '夜游'}
            onClick={ask}
            disabled={!ready}
          >
            {waiting ? (
              <LoaderCircle aria-hidden className="atlas-loader" />
            ) : night ? (
              <Sun aria-hidden />
            ) : (
              <Moon aria-hidden />
            )}
            <span>{waiting ? '取消' : night ? '白天' : '夜游'}</span>
          </button>
          <button
            className="atlas-press"
            ref={workshop.entry}
            aria-haspopup="dialog"
            aria-label={workshop.failed ? '重试海岛印刷所' : '盖章，打开海岛印刷所'}
            title="海岛印刷所 · 套色纪念票"
            aria-busy={workshop.busy}
            onClick={workshop.open}
          >
            {workshop.busy ? <LoaderCircle aria-hidden className="atlas-loader" /> : <Stamp aria-hidden />}
            <span>{workshop.failed ? '重试' : '盖章'}</span>
          </button>
          <button disabled={!ready} onClick={() => window.print()} aria-label="打印漫游图" title="打印漫游图">
            <Printer aria-hidden />
            <span>打印</span>
          </button>
        </div>
      </div>
      {workshop.shown && <workshop.shown.Show {...workshop.shown.snapshot} close={workshop.close} />}
    </section>
  )
}
