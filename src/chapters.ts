import {
  LayoutGrid,
  GalleryHorizontal,
  PanelsTopLeft,
  Wind,
  Landmark,
  Palette,
  Pin,
  Orbit,
  CalendarDays,
  BookOpen,
} from 'lucide-react'
export const childrenModes = [
  { path: '#/kids', icon: Wind, label: '晒照片', description: '晾在风里的照片' },
  { path: '#/kids/wall', icon: Pin, label: '画布', description: '在方格纸上自由浏览' },
  { path: '#/kids/colors', icon: Palette, label: '拾色', description: '在照片里挑一种颜色，寻找相近的作品' },
  { path: '#/kids/index', icon: LayoutGrid, label: '总览', description: '全部作品' },
]
export const teacherModes = [
  { path: '#/teacher', icon: Landmark, label: '光廊', description: '在光影里漫游' },
  { path: '#/teacher/single', icon: GalleryHorizontal, label: '单幅', description: '逐幅欣赏' },
  { path: '#/teacher/spreads', icon: PanelsTopLeft, label: '组照', description: '一组一组地看' },
  { path: '#/teacher/index', icon: LayoutGrid, label: '总览', description: '全部作品' },
]

export const dateModes = [
  { path: '#/dates', label: '年轮', icon: Orbit, description: '转动刻度，回到这一天' },
  { path: '#/dates/calendar', label: '日历', icon: CalendarDays, description: '按年月查找拍摄日' },
  { path: '#/dates/year', label: '年鉴', icon: BookOpen, description: '摊开一整年的照片' },
]
export const routes = [
  ['', '首页'],
  ['teacher', '我的镜头'],
  ['kids', '小小摄影师'],
  ['dates', '时光相册'],
  ['growth', '成长小册'],
  ['future', '写给未来'],
]

export function ways(room: string) {
  if (room === 'teacher') return teacherModes
  if (room === 'kids') return childrenModes
  if (room === 'dates') return dateModes
  return []
}
