import type { Photo } from './types'

export type Pair = { teacher: Photo; kids: Photo }

// Only pair images which still share a shooting day. Never guess that a child
// depicted in the first photograph is the author of the second.
function collectPairs(photos: Photo[]) {
  const days = new Map<string, Partial<Pair>>()
  // Pair the original prints by subject, but give newly added work priority.
  const prints = new Map([
    ['h4', 'k8'], // the last ray of sunlight and the box of crayons
    ['p6', 'k6'], // the butterfly net and the cloud
    ['h3', 'k3'], // raincoat and reflections in a puddle
    ['h5', 'k10'], // sunset and long shadows
  ])
  const priority = new Set([...prints.keys(), ...prints.values()])
  const recent = new Set<string>()
  for (const photo of photos) {
    if (photo.src.startsWith('blob:')) recent.add(photo.date)
    const day = days.get(photo.date) ?? {}
    const previous = day[photo.category]
    if (!previous || (priority.has(photo.id) && !previous.src.startsWith('blob:'))) {
      day[photo.category] = photo
    }
    days.set(photo.date, day)
  }
  const rank = (pair: Pair) =>
    recent.has(pair.teacher.date) ? 0 : prints.get(pair.teacher.id) === pair.kids.id ? 1 : 2
  const newest = (a: Pair, b: Pair) => b.teacher.date.localeCompare(a.teacher.date)
  const pairs = Array.from(days.values())
    .filter((day): day is Pair => !!day.teacher && !!day.kids)
    .sort((a, b) => rank(a) - rank(b) || newest(a, b))
    .slice(0, 4)
    .sort(newest)
  // When only one day has both perspectives, give the reader a few more
  // photographs to compare by hand without pinning that date for four screens.
  if (pairs.length === 1) {
    const { teacher, kids } = pairs[0]
    const others = photos.filter((p) => p.date === teacher.date && p !== teacher && p !== kids)
    const teachers = others.filter((p) => p.category === 'teacher')
    const children = others.filter((p) => p.category === 'kids')
    for (let i = 0; i < Math.min(3, teachers.length, children.length); i++) {
      pairs.push({ teacher: teachers[i], kids: children[i] })
    }
  }
  return pairs
}

// Draw from several shooting days before taking another burst from a single day.
// Alternating dates between rows lets a long season unfold even in a short loop.
export function sequence(photos: Photo[], coverIds: string[]) {
  const pairs = collectPairs(photos)
  const featured = new Set([...coverIds, ...pairs.flatMap(({ teacher, kids }) => [teacher.id, kids.id])])
  const rest = photos.filter((p) => !featured.has(p.id))
  const days = new Map<string, Photo[]>()
  for (const p of rest) {
    if (!days.has(p.date)) days.set(p.date, [])
    days.get(p.date)!.push(p)
  }
  const groups = [...days.values()].sort((a, b) => b[0].date.localeCompare(a[0].date))
  const candidates: Photo[] = []
  for (let pass = 0; candidates.length < 28 && pass < rest.length; pass++) {
    for (const group of groups) {
      if (group[pass]) candidates.push(group[pass])
      if (candidates.length === 28) break
    }
  }
  // A tiny archive can run out of non-cover pictures. Fill each remaining
  // spot from the other prints exactly once, even when a cover is first.
  const picks: Photo[] = []
  const unused = (p: Photo) => !picks.includes(p)
  for (const id of ['p3', 'p1', 'k5', 'p5']) {
    const next =
      photos.find((p) => !p.cloud && p.id === id && unused(p)) ??
      candidates.find(unused) ??
      photos.find(unused)
    if (next) picks.push(next)
  }

  if (rest.length <= 24) {
    const pool = rest.length >= 4 ? rest : photos
    return {
      pairs,
      picks,
      ribbon: pool
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-24),
    }
  }

  // Keep a few upright frames in the two rows even if most of the newest
  // uploads are landscape. Stagger them, starting near the visible openings.
  const portraits = rest.filter((p) => p.width < p.height && !picks.includes(p)).slice(0, 4)
  const selected = [...new Set([...candidates.filter((p) => !picks.includes(p)), ...candidates])].filter(
    (p) => !portraits.includes(p),
  )
  const slots = [2, 9, 14, 19]
  portraits.forEach((p, i) => selected.splice(slots[i], 0, p))
  const strip = selected.slice(0, 24)
  const upper = strip.filter((_, i) => i % 2 === 0)
  const lower = strip.filter((_, i) => i % 2 === 1)
  return { pairs, picks, ribbon: [...upper, ...lower] }
}

// Keep the initial edit. Each new handful comes from different shooting
// days while possible, even when the latest upload is a long burst.
export function memoryRoll(photos: Photo[], picks: Photo[], covers: Photo[]) {
  if (picks.length < 4) return picks
  const used = new Set([...picks, ...covers].map((p) => p.id))
  const days = new Map<string, Photo[]>()
  for (const photo of photos) {
    if (used.has(photo.id)) continue
    used.add(photo.id)
    if (!days.has(photo.date)) days.set(photo.date, [])
    days.get(photo.date)!.push(photo)
  }
  const roll = [...picks]
  let groups = [...days.values()]
  for (let round = 0; groups.length; round++) {
    const next: Photo[][] = []
    for (const day of groups) {
      roll.push(day[round])
      if (day.length > round + 1) next.push(day)
    }
    groups = next
  }
  return roll.length >= 8 ? roll : picks
}
