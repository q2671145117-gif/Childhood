import { useState } from 'react'
import { Images } from 'lucide-react'
import { abortable, deadline } from '../network'
import { dimensions, hold, limit, shift, start, type Focus, type Print, type Settings } from './sequence'
import { develop, release } from './prints'
import { photos as formats } from '../filmLab/formats'
import { Stage } from './Stage'
import { Strip } from './Strip'
import { usePlayhead } from './usePlayhead'
import { Takes } from './takes'
import { useBench, shapes, type Desk, type EditorProps } from './bench'

export const prepare = (): Desk<Print, Settings> => ({ reel: new Takes(release) })
const looks = [
  ['halo', '全幅', '保留整张照片，四周铺开照片里的颜色。'],
  ['window', '满屏', '逐张拖动取景，慢慢推近或拉远。'],
  ['paper', '相纸', '一张张落在窗边，树影随风轻轻晃动。'],
  ['reel', '胶卷', '沿着齿孔逐格走片，竖屏时向上放映。'],
] as const
export default function Workshop(props: EditorProps<Desk<Print, Settings>>) {
  const { desk } = props
  const { reel } = desk
  const [prints, set] = useState<Print[]>(desk.take?.prints ?? [])
  const [settings, change] = useState<Settings>(
    desk.take?.settings ?? { style: 'halo', shape: 'wide', seconds: 8, compact: false },
  )
  const view = usePlayhead(prints, settings, desk.take)
  const { seconds, shape, style, compact } = settings
  const { index } = view
  const n = prints.length
  const [w, h] = dimensions(shape, compact ? 540 : 720)
  const take = () => ({ prints, settings, at: view.at.current, index })

  const { panel, blocked, monitor, choose, invalidate } = useBench({
    ...props,
    n,
    take,
    formats,
    pause: () => view.run(false),
    lost: view.lost,
    restore(next) {
      view.seek(next.at, next.index)
      set(next.prints)
      change(next.settings)
    },
    async load(picked, signal, update) {
      const batch: Print[] = []
      try {
        for (const [i, file] of picked.entries()) {
          update(i + 1)
          batch.push(await develop(file, signal))
          signal.throwIfAborted()
        }
      } catch (error) {
        batch.forEach(release)
        throw error
      }
      const list = prints.concat(batch)
      const duration = n ? Math.max(start(list.length), seconds) : Math.max(8, list.length * 3)
      if (n || reel.labels.undo || reel.labels.redo) reel.remember(take(), '添加')
      reel.imported(list)
      set(list)
      view.show(n, list.length, duration)
      change({ ...settings, seconds: duration })
      if (!n) {
        view.seek(0)
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) view.run(true)
      }
    },
    async make(signal, update) {
      const { compose } = await abortable(import('./output'), deadline(15000, signal))
      return compose(prints, settings, signal, update)
    },
  })
  function adjust(patch: Partial<Settings>) {
    if (blocked || (Object.keys(patch) as (keyof Settings)[]).every((key) => patch[key] === settings[key]))
      return
    const label = patch.style ? '画面' : patch.shape ? '画幅' : patch.seconds ? '时长' : '尺寸'
    reel.remember(take(), label, patch.seconds ? 'time' : '')
    if (patch.seconds) view.seek((view.at.current * patch.seconds) / seconds)
    if (patch.style === 'window') view.show(index)
    change({ ...settings, ...patch })
    invalidate()
  }
  function refocus(i: number, focus: Focus) {
    if (blocked || !prints[i]) return
    const prior = prints[i].focus
    if (prior.x === focus.x && prior.y === focus.y && prior.zoom === focus.zoom) return
    reel.remember(take(), '取景', 'focus-' + i)
    set(prints.map((p, k) => (i === k ? { ...p, focus } : p)))
    invalidate()
  }
  function move(from: number, to: number) {
    if (blocked || from === to) return
    reel.remember(take(), '调序')
    set(shift(prints, from, to))
    view.show(to)
    invalidate()
  }
  function remove() {
    if (blocked) return
    reel.remember(take(), '移出')
    const remaining = prints.filter((_, i) => i !== index)
    set(remaining)
    view.show(hold(index, 0, Math.max(0, n - 2)), remaining.length)
    invalidate()
  }

  return panel(
    !n ? (
      <div className="mt-start">
        <button className="mt-open" type="button" disabled={blocked} onClick={choose}>
          <span className="mt-sample" aria-hidden>
            <i />
            <i />
            <i>
              <b />
              <b />
            </i>
          </span>
          <strong>
            <Images />
            选择照片
          </strong>
          <span>一次选 1 到 8 张，也可以拖到这里</span>
        </button>
        <p>原照片只在本机处理。成片可以先下载，或带回背景视频试播。</p>
      </div>
    ) : (
      <div className="mt-work">
        <div className="mt-watch">
          <Stage
            prints={prints}
            settings={settings}
            frozen={blocked}
            control={view}
            refocus={refocus}
            large={monitor.large}
            toggle={monitor.toggle}
          />
        </div>
        <div className="mt-edit">
          <fieldset disabled={blocked}>
            <legend>画面</legend>
            <div className="mt-looks">
              {looks.map(([id, title]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={id === style}
                  onClick={() => adjust({ style: id })}
                >
                  <i aria-hidden data-look={id} />
                  {title}
                </button>
              ))}
            </div>
            <p>{looks.find(([id]) => id === style)?.[2]}</p>
          </fieldset>
          <fieldset disabled={blocked}>
            <legend>画幅</legend>
            <div className="mt-shapes">
              {shapes.map(([id, name, ratio]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={shape === id}
                  onClick={() => adjust({ shape: id })}
                >
                  {name} <span>{ratio}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <label className="mt-length">
            <span>
              总时长 <output>{seconds} 秒</output>
            </span>
            <input
              type="range"
              min={start(n)}
              max={30}
              step={1}
              aria-label="总时长"
              value={seconds}
              disabled={blocked}
              onChange={(e) => adjust({ seconds: e.currentTarget.valueAsNumber })}
            />
          </label>
          <label className="mt-quality">
            <input
              type="checkbox"
              checked={compact}
              disabled={blocked}
              onChange={(e) => adjust({ compact: e.target.checked })}
            />
            小尺寸{' '}
            <span>
              {w} × {h}
            </span>
          </label>
        </div>
        <Strip
          prints={prints}
          active={index}
          blocked={blocked}
          pick={choose}
          inspect={(i) => view.show(i)}
          move={move}
          remove={remove}
        />
      </div>
    ),
  )
}
