import { dateModes } from './chapters'
import { Scenes } from './scene'
import type { ReactNode } from 'react'
import './time.css'
export function TimeHead({ view, children }: { view: 'dial' | 'calendar' | 'year'; children?: ReactNode }) {
  return (
    <div className="time-head">
      <h1>
        时光相册{children}
        <em>Photographic diary</em>
      </h1>
      <Scenes
        choices={dateModes}
        active={view === 'dial' ? '#/dates' : '#/dates/' + view}
        label="相册浏览方式"
      />
    </div>
  )
}
