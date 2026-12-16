import { Orbit, CalendarDays, BookOpen } from 'lucide-react'
import { Scenes } from './scene'
import type { ReactNode } from 'react'
import './time.css'
const paths = [
  { path: '#/dates', label: '年轮', icon: Orbit, description: '转动刻度，回到这一天' },
  { path: '#/dates/calendar', label: '日历', icon: CalendarDays, description: '按年月查找拍摄日' },
  { path: '#/dates/year', label: '年鉴', icon: BookOpen, description: '摊开一整年的照片' },
]
export function TimeHead({ view, children }: { view: 'dial' | 'calendar' | 'year'; children?: ReactNode }) {
  return (
    <div className="time-head">
      <h1>
        时光相册{children}
        <em>Photographic diary</em>
      </h1>
      <Scenes choices={paths} active={view === 'dial' ? '#/dates' : '#/dates/' + view} label="相册浏览方式" />
    </div>
  )
}
