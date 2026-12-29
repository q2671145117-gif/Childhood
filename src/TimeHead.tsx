import { dateModes } from './chapters'
import { Scenes } from './scene'
import type { ReactNode } from 'react'
import { diaryIndex } from './days'
import './time.css'

export function rememberPeriod(period: string) {
  history.replaceState(
    { ...history.state, diaryPeriod: period, diaryDay: undefined, dateMarker: undefined },
    '',
  )
}

export function TimeHead({
  view,
  children,
  dates,
}: {
  dates: string[]
  view: 'dial' | 'calendar' | 'year' | 'train'
  children?: ReactNode
}) {
  return (
    <div className="time-head">
      <h1>
        {view === 'train' ? '时光列车' : '时光相册'}
        {children}
        <em>{view === 'train' ? 'The Memory Line' : 'Photographic diary'}</em>
      </h1>
      <Scenes
        choices={dateModes}
        state={(path) => diaryIndex(dates, path, history.state)}
        active={view === 'dial' ? '#/dates' : '#/dates/' + view}
        label="相册浏览方式"
      />
    </div>
  )
}
