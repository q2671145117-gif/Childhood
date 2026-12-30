import {
  LayoutGrid,
  Waypoints,
  GalleryHorizontal,
  PanelsTopLeft,
  Wind,
  Landmark,
  Palette,
  Pin,
  Orbit,
  CalendarDays,
  BookOpen,
  TramFront,
} from 'lucide-react'
export const childrenModes = [
  { path: '#/kids', icon: Wind, label: '晒照片', description: '晾在风里的照片' },
  { path: '#/kids/wall', icon: Pin, label: '画布', description: '在方格纸上拖动、缩放' },
  { path: '#/kids/colors', icon: Palette, label: '拾色', description: '用照片里的颜色找同色作品' },
  { path: '#/kids/passage', icon: Waypoints, label: '穿行', description: '沿着光轨，穿行于照片间' },
  { path: '#/kids/index', icon: LayoutGrid, label: '总览', description: '按日期或关键词找照片' },
]
export const teacherModes = [
  { path: '#/teacher', icon: Landmark, label: '光廊', description: '在光影里漫游' },
  { path: '#/teacher/single', icon: GalleryHorizontal, label: '单幅', description: '逐幅欣赏' },
  { path: '#/teacher/spreads', icon: PanelsTopLeft, label: '组照', description: '一组一组地看' },
  { path: '#/teacher/passage', icon: Waypoints, label: '穿行', description: '沿着光轨，穿行于照片间' },
  { path: '#/teacher/index', icon: LayoutGrid, label: '总览', description: '按日期或关键词找照片' },
]

export const dateModes = [
  { path: '#/dates', label: '年轮', icon: Orbit, description: '转动刻度，回到这一天' },
  { path: '#/dates/calendar', label: '日历', icon: CalendarDays, description: '按年月查找拍摄日' },
  { path: '#/dates/year', label: '年鉴', icon: BookOpen, description: '摊开一整年的照片' },
  {
    path: '#/dates/train',
    label: '列车',
    icon: TramFront,
    description: '坐上时光列车，每一站都是一个拍摄日',
  },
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
  if (!room)
    return [
      { path: '#/map', label: '童年漫游图', description: '点亮海边的六个去处' },
      { path: '#/screening', label: '放映室', description: '挑一场电影，或自己选片' },
    ]
  if (room === 'teacher') return teacherModes
  if (room === 'kids') return childrenModes
  if (room === 'dates') return dateModes
  return []
}
