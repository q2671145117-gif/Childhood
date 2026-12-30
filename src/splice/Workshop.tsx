import { useEffect, useMemo, useRef, useState } from 'react'
import { Film, Maximize, Minimize } from 'lucide-react'
import { markFrame } from '../filmLab/clip'
import { shapes, useBench, type Desk, type EditorProps } from '../montage/bench'
import { Stage } from '../montage/Stage'
import { mixed as formats } from '../filmLab/formats'
import { Still } from './Still'
import { Strip } from '../montage/Strip'
import { dimensions, shift, type Focus } from '../montage/sequence'
import { Takes } from '../montage/takes'
import { abortable, deadline } from '../network'
import { importFiles, release } from './media'
import {
  crop,
  defaults,
  timeline,
  totalLimit,
  travel,
  type Motion,
  type Shot,
  type Options,
} from './timeline'
import { Trim, type Edge } from './Trim'
import { useMonitor } from './useMonitor'
import './workshop.css'

type CuttingDesk = Desk<Shot, Options> & { next: number }
export const prepare = (): CuttingDesk => ({ reel: new Takes(release), next: 0 })
type Props = EditorProps<CuttingDesk> & { seed?: File[] }
const preference = (shot: Shot) =>
  shot.width > shot.height ? 'wide' : shot.width < shot.height ? 'tall' : 'square'

export default function Workshop(props: Props) {
  const { desk, seed } = props
  const { reel } = desk
  const [shots, set] = useState<Shot[]>(desk.take?.prints ?? [])
  const [settings, change] = useState(desk.take?.settings ?? defaults())
  const [busy, freeze] = useState(false)
  const [panelView, tab] = useState<'shot' | 'movie'>('shot')
  const { shape, blend, compact } = settings
  const n = shots.length
  const board = useMemo(() => timeline(shots, blend), [shots, blend])
  const seconds = board.duration / 1000
  const [w, h] = dimensions(shape, compact ? 540 : 720)
  const view = useMonitor(shots, board, shape, busy, desk.take)
  const { index } = view
  const current = shots[index]
  const take = () => ({ prints: shots, settings, at: view.at.current, index, solo: view.single?.ms })
  function locate(list: Shot[], i: number, next = settings, solo?: number) {
    const sheet = timeline(list, next.blend)
    view.seek(list.length ? sheet.parts[i].start / 1000 : 0, i, solo)
  }
  const { panel, blocked, monitor, choose, invalidate, add } = useBench({
    ...props,
    n,
    take,
    formats,
    video: true,
    lost: view.lost,
    pause: () => view.run(false),
    warning:
      board.duration > totalLimit
        ? '成片超出 ' + ((board.duration - totalLimit) / 1000).toFixed(1) + ' 秒，请缩短片段。'
        : '',
    caption: seconds.toFixed(1) + ' 秒 · 静音 · 只在本机制作',
    restore(next) {
      set(next.prints)
      change(next.settings)
      view.seek(next.at, next.index, next.solo)
    },
    async load(files, signal, update) {
      freeze(true)
      try {
        const batch = await importFiles(files, desk.next, signal, update)
        if (signal.aborted) {
          batch.forEach(release)
          signal.throwIfAborted()
        }
        desk.next += batch.length
        const list = shots.concat(batch)
        const options: Options = n ? settings : { ...settings, shape: preference(list[0]) }
        if (n || reel.labels.undo || reel.labels.redo) reel.remember(take(), '添加')
        reel.imported(list)
        set(list)
        change(options)
        locate(list, n, options)
        if (!n && !matchMedia('(prefers-reduced-motion: reduce)').matches) view.run(true)
      } finally {
        freeze(false)
      }
    },
    async make(signal, update) {
      freeze(true)
      try {
        const { splice } = await abortable(import('./render'), deadline(15000, signal))
        return await splice(shots, settings, signal, update)
      } finally {
        freeze(false)
      }
    },
  })

  // The main picker and drop target may hand us a batch. Consume it once
  // after the modal opens, even with a Strict Mode effect replay.
  const first = useRef(seed)
  useEffect(() => {
    if (!first.current) return
    const timer = window.setTimeout(() => {
      const files = first.current
      first.current = undefined
      if (files) void add(files)
    })
    return () => clearTimeout(timer)
  }, [])

  function remember(label: string, group = '') {
    reel.remember(take(), label, group)
    invalidate()
  }
  function arrange(list: Shot[], i: number, label: string) {
    if (blocked) return
    remember(label)
    set(list)
    locate(list, i)
  }
  function edit(patch: Partial<Options>, label: string) {
    if (blocked || (Object.keys(patch) as (keyof Options)[]).every((k) => patch[k] === settings[k])) return
    const next = { ...settings, ...patch }
    remember(label)
    change(next)
    if (patch.blend !== undefined) locate(shots, index, next)
  }
  function replace(patch: Partial<Pick<Shot, 'fill' | 'focus' | 'clip'>>) {
    const list = shots.map((s, k) => (k === index ? { ...s, ...patch } : s))
    set(list)
    return list
  }
  function expose(seconds: number) {
    if (blocked || !current.still) return
    const clip = crop(current, 'end', seconds)
    if (clip.end === current.clip.end) return
    remember('停留时间', 'dwell' + current.id)
    locate(replace({ clip }), index)
  }
  function motion(still: Motion) {
    if (blocked || !current.still || current.still === still) return
    remember('运镜')
    const list = shots.slice()
    list[index] = { ...current, still }
    set(list)
    locate(list, index)
  }
  function trim(edge: Edge, seconds: number, typed = false) {
    if (blocked) return
    const clip = crop(current, edge, seconds, typed)
    let list = shots
    if (clip.start !== current.clip.start || clip.end !== current.clip.end) {
      remember('选段', edge + index)
      list = replace({ clip })
    }
    const next = timeline(list, blend)
    const part = next.parts[index]
    const end = edge === 'end'
    const ms = end ? part.end - 41 : part.start
    view.seek(ms / 1000, index, Math.round(markFrame(clip, end ? 'end' : 'start') * 1000))
  }
  function fit(fill: boolean) {
    if (blocked || fill === current.fill) return
    remember('取景')
    replace({ fill })
    hold()
  }
  function localTime() {
    if (view.single?.index === index) return view.single.ms
    const now = board.at(view.at.current * 1000)
    const cue = now.back?.index === index ? now.back : now.front
    return cue.index === index ? cue.ms : current.clip.start * 1000
  }
  function hold() {
    if (!view.single) view.seek(view.at.current, index, localTime())
  }
  function refocus(i: number, focus: Focus) {
    if (blocked || i !== index) return
    const old = current.focus
    if (old.x === focus.x && old.y === focus.y && old.zoom === focus.zoom) return
    remember('取景', 'focus' + i)
    replace({ focus })
  }
  return panel(
    !n ? (
      <div className="mt-start">
        <button type="button" className="mt-open" disabled={blocked} onClick={choose}>
          <span className="sp-sample" aria-hidden>
            <i />
            <i />
            <i />
            <i />
          </span>
          <strong>
            <Film />
            选择视频和照片
          </strong>
          <span>可混选 1 到 8 段，也可以拖到这里</span>
        </button>
        <p>
          在两段录像之间，留一张照片的时间。
          <br />
          在本机剪辑，原片不变。
        </p>
      </div>
    ) : (
      <div className="mt-work">
        <div className="mt-watch">
          <Stage
            prints={shots}
            control={view}
            settings={{ shape, seconds }}
            large={monitor.large}
            frozen={blocked}
            toggle={monitor.toggle}
            refocus={refocus}
            video={{
              ratio: current.width / current.height,
              fill: current.fill,
              move: () => travel(current, localTime(), n === 1),
              hold,
              retry: view.retry,
              mark:
                view.single && !monitor.large
                  ? '第 ' + (index + 1) + ' 段 · ' + (view.single.ms / 1000).toFixed(1) + ' 秒'
                  : undefined,
            }}
          />
        </div>
        <div className="mt-edit" data-panel={panelView}>
          <div className="sp-tabs" role="group" aria-label="剪辑工具">
            <button
              type="button"
              disabled={blocked}
              aria-pressed={panelView === 'shot'}
              onClick={() => tab('shot')}
            >
              调片段
            </button>
            <button
              type="button"
              disabled={blocked}
              aria-pressed={panelView === 'movie'}
              onClick={() => tab('movie')}
            >
              调成片
            </button>
          </div>
          {current.still ? (
            <Still
              key={current.id}
              shot={current}
              index={index}
              blocked={blocked}
              pause={() => view.run(false)}
              duration={expose}
              motion={motion}
            />
          ) : (
            <Trim
              shot={current}
              index={index}
              blocked={blocked}
              pause={() => view.run(false)}
              mark={trim}
              defer={
                view.playing || monitor.large || (!view.single && !!board.at(view.at.current * 1000).back)
              }
            />
          )}
          <fieldset className="sp-group sp-scene" disabled={blocked}>
            <legend>本段取景</legend>
            <div className="sp-fit">
              <button type="button" onClick={() => fit(false)} aria-pressed={!current.fill}>
                <Minimize />
                全幅
              </button>
              <button type="button" onClick={() => fit(true)} aria-pressed={current.fill}>
                <Maximize />
                铺满
              </button>
            </div>
          </fieldset>
          <fieldset className="sp-group sp-picture" disabled={blocked}>
            <legend>成片画幅</legend>
            <div className="mt-shapes">
              {shapes.map(([id, name, ratio]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={shape === id}
                  onClick={() => edit({ shape: id }, '画幅')}
                >
                  {name} <span>{ratio}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <label className="mt-quality">
            <input
              type="checkbox"
              checked={blend && n > 1}
              disabled={blocked || n === 1}
              onChange={(e) => edit({ blend: e.target.checked }, '转场')}
            />
            柔和衔接{' '}
            <span>
              {n === 1
                ? '需两段以上'
                : blend
                  ? '含首尾 ' + (board.overlap / 1000).toFixed(1) + ' 秒'
                  : '直接切换'}
            </span>
          </label>
          <label className="mt-quality">
            <input
              type="checkbox"
              checked={compact}
              disabled={blocked}
              onChange={(e) => edit({ compact: e.target.checked }, '尺寸')}
            />
            小尺寸{' '}
            <span>
              {w} × {h}
            </span>
          </label>
        </div>
        <Strip
          prints={shots}
          active={index}
          video
          blocked={blocked}
          pick={choose}
          inspect={(i) => {
            tab('shot')
            view.show(i)
          }}
          move={(from, to) => {
            if (from !== to) arrange(shift(shots, from, to), to, '调序')
          }}
          remove={() =>
            arrange(
              shots.filter((_, i) => i !== index),
              Math.max(0, Math.min(index, n - 2)),
              '移出',
            )
          }
        />
      </div>
    ),
  )
}
