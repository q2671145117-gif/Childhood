import type { Photo } from '../types'
import { selectable } from '../selection.ts'

export type Reel = {
  scene: 'days' | 'pair' | 'kids' | 'teacher'
  title: string
  note: string
  ids: readonly string[]
  from: string
  until: string
  more: boolean
}
type Stop = { day: string; kids: string[]; teacher: string[]; both: string[] }

// A long trip keeps its first and last day. Several rolls of the same
// programme choose different intermediate dates within each interval.
function stops(days: Stop[], count: number, roll: number) {
  if (count >= days.length) return days
  const out = [days[0]]
  for (let i = 1; i < count - 1; i++) {
    const start = 1 + Math.floor(((i - 1) * (days.length - 2)) / (count - 2))
    const next = 1 + Math.floor((i * (days.length - 2)) / (count - 2))
    out.push(days[start + ((Math.floor((next - start - 1) / 2) + roll) % (next - start))])
  }
  out.push(days[days.length - 1])
  return out
}

// Give a short exhibition several frames per date, never repeating a
// photograph or presenting two different days as one observation.
function run(days: Stop[], scene: Reel['scene'], roll: number) {
  const pair = scene === 'pair'
  const length = pair ? 4 : 8
  const selection = stops(days, length, roll)
  const source = scene === 'days' ? 'both' : scene
  const pieces = selection.map((day) => ({
    at: day,
    used: 0,
    limit: source === 'pair' ? Math.min(day.kids.length, day.teacher.length) : day[source].length,
    ids: [] as string[],
  }))
  let left = length
  const choose = (pool: string[], at: number) => pool[(roll + at) % pool.length]
  while (left) {
    const started = left
    for (const p of pieces) {
      if (p.used >= p.limit) continue
      if (source === 'pair') p.ids.push(choose(p.at.teacher, p.used), choose(p.at.kids, p.used))
      else p.ids.push(choose(p.at[source], p.used))
      p.used++
      if (!--left) break
    }
    if (started === left) break
  }
  return {
    ids: pieces.flatMap((piece) => piece.ids),
    from: selection[0].day,
    until: selection[selection.length - 1].day,
    more:
      days.length > selection.length ||
      pieces.some(({ at, used, limit }) => used < limit || (pair && at.kids.length !== at.teacher.length)),
  }
}

export function programmes(photos: Photo[], roll = 0) {
  const seen = new Set<string>()
  const groups = new Map<string, Stop>()
  for (const photo of photos) {
    if (!selectable(photo) || !photo.id || seen.has(photo.id) || !/^\d{4}-\d\d-\d\d$/.test(photo.date))
      continue
    if (photo.category !== 'teacher' && photo.category !== 'kids') continue
    seen.add(photo.id)
    const stop: Stop = groups.get(photo.date) ?? { day: photo.date, kids: [], teacher: [], both: [] }
    stop[photo.category].push(photo.id)
    stop.both.push(photo.id)
    groups.set(photo.date, stop)
  }
  const days = [...groups.keys()].sort().map((day) => groups.get(day)!)
  const list: Reel[] = []
  function add(scene: Reel['scene'], title: string, note: string, eligible: Stop[]) {
    if (!eligible.length) return
    const reel = run(eligible, scene, roll)
    if (
      reel.ids.length < 2 ||
      list.some((p) => p.ids.length === reel.ids.length && p.ids.every((x, i) => x === reel.ids[i]))
    )
      return
    list.push({ scene, title, note, ...reel })
  }
  add(
    'days',
    days.length > 1 ? '沿着时光走' : '这一天的光',
    days.length > 1 ? '从最早的拍摄日到最近' : '同一个拍摄日',
    days,
  )
  add(
    'pair',
    '同一天，两种目光',
    '老师和孩子轮流拍',
    days.filter((day) => day.kids.length && day.teacher.length),
  )
  const kids = days.filter((day) => day.kids.length)
  const teachers = days.filter((day) => day.teacher.length)
  if (teachers.length && kids.length) {
    add('kids', '低一点的天空', '小小摄影师的作品', kids)
    add('teacher', '陪你慢慢长大', '老师镜头里的日常', teachers)
  }
  return list
}
