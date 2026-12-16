import type { Photo } from './types'

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
const compact = (value: string) => value.replace(/[\s./·\-—–]+/g, '')

// Keep only exhibition text. In particular, do not index the serialized
// metadata, people IDs, private notes, filenames or any part of a URL.
export function indexPrints(photos: Photo[]) {
  return photos.map((p, index) => {
    const [year, month, day] = p.date.split('-')
    const labels = [
      p.title,
      p.child,
      p.caption,
      p.photographerLabel,
      p.creator?.name,
      p.photographer?.name,
      p.date,
    ]
    const words = labels
      .filter((s): s is string => !!s)
      .map((s) => compact(normalize(s)))
      .join(' ')
    return { p, index, words, year, month, day }
  })
}

type RecordOfPrint = ReturnType<typeof indexPrints>[number]
type Test = (item: RecordOfPrint) => boolean
const two = (n: string) => n.padStart(2, '0')

function criterion(term: string): Test {
  const period = /^(\d{4})[./-](\d{1,2})$/.exec(term)
  if (period) return (item) => item.year === period[1] && item.month === two(period[2])
  const date = term.match(/^(?:(\d{4})[年./-])?(?:(\d{1,2})[月./-])?(?:(\d{1,2})[日号]?)?$/)
  if (date && /年|月|日|号|\d[./-]\d/.test(term)) {
    const [, year, month, day] = date
    return (item) =>
      (!year || item.year === year) &&
      (!month || item.month === two(month)) &&
      (!day || item.day === two(day))
  }
  const word = compact(term)
  return (item) => item.words.includes(word)
}
export function searchPrints(
  data: RecordOfPrint[],
  query: string,
  date = '',
  category: Photo['category'] | '' = '',
) {
  const terms = normalize(query)
    .trim()
    .split(/[\s,、]+/)
    .filter(Boolean)
    .map(criterion)
  return data.filter(
    (item) =>
      (!date || item.p.date === date) &&
      (!category || item.p.category === category) &&
      terms.every((test) => test(item)),
  )
}
