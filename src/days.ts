import type { Photo } from './types'
export const weekdays = ['日', '一', '二', '三', '四', '五', '六']
export const dayLabel = (date: string) => '星期' + weekdays[new Date(date + 'T12:00:00').getDay()]
export const formatted = (date: string) => date.replaceAll('-', ' . ')
export const monthText = (date: string) => date.slice(0, 4) + ' 年 ' + date.slice(5, 7) + ' 月'
export function dateCover(photos: Photo[]) {
  const coverId = photos[0]?.album?.coverId
  return (
    photos.find((p) => p.id === coverId) ??
    photos.find((p) => p.width > p.height && p.category === 'teacher') ??
    photos.find((p) => p.width > p.height) ??
    photos[0]
  )
}
export type ArchiveSet = { groups: Map<string, Photo[]>; dates: string[] }

// A small illustration, not an ephemeris. Mean lunar age at noon in China,
// reckoned from the new moon on 6 January 2000.
export function moonAt(day: string) {
  const epoch = Date.UTC(2000, 0, 6, 18, 14)
  const elapsed = (Date.parse(day + 'T12:00:00+08:00') - epoch) / 86400000
  const phase = (((elapsed / 29.530588853) % 1) + 1) % 1
  const name = ['新月', '蛾眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'][
    Math.round(phase * 8) % 8
  ]
  return { phase, name }
}

export function yearPages(dates: string[]) {
  const years = new Map<string, Map<string, string[]>>()
  for (const d of dates) {
    const year = d.slice(0, 4)
    const month = d.slice(0, 7)
    if (!years.has(year)) years.set(year, new Map())
    const page = years.get(year)!
    if (!page.has(month)) page.set(month, [])
    page.get(month)!.push(d)
  }
  return years
}
