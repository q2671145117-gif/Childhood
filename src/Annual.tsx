import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react'
import { dateCover, dayLabel, yearPages, type ArchiveSet } from './days'
import { TimeHead } from './TimeHead'
import { Postmark } from './Postmark'
import { sceneStyle } from './scene'
import { ordinal } from './ExhibitTools'
import type { Photo } from './types'
import './annual.css'

const colors = [
  '#816346',
  '#9b503e',
  '#547a52',
  '#857944',
  '#428381',
  '#49758e',
  '#3f6786',
  '#415476',
  '#737a43',
  '#a26037',
  '#735e65',
  '#51665f',
]
function Stamp({ date, photos }: { date: string; photos: Photo[] }) {
  const cover = dateCover(photos)
  const month = Number(date.slice(5, 7))
  return (
    <a
      className="date-stamp"
      style={sceneStyle({ '--stamp-ink': colors[month - 1] })}
      href={'#/dates/' + date}
    >
      <div className="stamp-paper">
        <div>
          <img src={cover.thumb} alt="" loading="lazy" decoding="async" />
        </div>
        <time dateTime={date}>
          <span className="nonvisual">{date.slice(0, 4)} 年 </span>
          {date.slice(5, 7)}
          <i />
          <span className="nonvisual"> 月 </span>
          {date.slice(8)}
          <span className="nonvisual"> 日</span>
        </time>
        <small>
          {dayLabel(date)}　{photos.length} 张
        </small>
      </div>
      <Postmark label={date.slice(0, 4) + '  ·  ' + date.slice(5).replace('-', '  ·  ')} />
    </a>
  )
}

export default function Annual({ groups, dates }: ArchiveSet) {
  const years = useMemo(() => yearPages(dates), [dates])
  const choices = [...years.keys()]
  const [current, change] = useState<string>(
    () => history.state?.annualPage || history.state?.diaryDay?.slice(0, 4) || choices[0],
  )
  const year = years.has(current.slice(0, 4)) ? current.slice(0, 4) : choices[0]
  const n = choices.indexOf(year)
  const months = years.get(year)!
  const period = months.has(current) ? current : year
  const visible = dates.filter((d) => d.startsWith(period))
  const [limit, more] = useState<number>(() => history.state?.annualLimit || 30)
  const total = visible.reduce((sum, d) => sum + groups.get(d)!.length, 0)
  function select(id: string) {
    window.scrollTo(0, 0)
    change(id)
    more(30)
    history.replaceState({ ...history.state, annualPage: id, annualLimit: 30 }, '')
  }
  return (
    <section className="annual">
      <TimeHead view="year" />
      <header className="annual-line">
        <div className="annual-year">
          <label>
            <span>{year}</span>
            {choices.length > 1 && (
              <>
                <ChevronDown strokeWidth={1.25} size={20} />
                <select aria-label="选择年鉴年份" value={year} onChange={(e) => select(e.target.value)}>
                  {choices.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </>
            )}
          </label>
          <Postmark />
        </div>
        <div className="annual-months" aria-label="筛选月份" role="group">
          <button aria-pressed={period === year} onClick={() => select(year)}>
            全年
          </button>
          {Array.from({ length: 12 }, (_, i) => {
            const id = year + '-' + ordinal(i + 1)
            return (
              <button
                key={id}
                disabled={!months.has(id)}
                aria-label={ordinal(i + 1) + ' 月'}
                aria-pressed={id === period}
                onClick={() => select(period === id ? year : id)}
              >
                {ordinal(i + 1)}
              </button>
            )
          })}
        </div>
        <div className="annual-total">
          <p aria-live="polite">
            {visible.length} 个拍摄日　·　{total} 张
          </p>
          {choices.length > 1 && (
            <div>
              <button
                disabled={n === choices.length - 1}
                aria-label="上一年"
                onClick={() => select(choices[n + 1])}
              >
                <ArrowLeft />
              </button>
              <button disabled={!n} aria-label="下一年" onClick={() => select(choices[n - 1])}>
                <ArrowRight />
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="stamp-case" key={period}>
        {visible.slice(0, limit).map((d) => (
          <Stamp key={d} date={d} photos={groups.get(d)!} />
        ))}
      </div>
      {visible.length > limit && (
        <button
          className="annual-more"
          onClick={() => {
            more(limit + 30)
            history.replaceState({ ...history.state, annualLimit: limit + 30 }, '')
          }}
        >
          再往前翻 <ChevronDown size={18} />
        </button>
      )}
    </section>
  )
}
