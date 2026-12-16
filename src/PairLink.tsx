import { useContext } from 'react'
import { ArrowUpRight, Columns2 } from 'lucide-react'
import { Presentation } from './scene'
import { prepare } from './rooms'
import type { Photo } from './types'
import type { Pair } from './homeSequence'

export function PairLink({ date, pair, photos }: { date: string; pair?: Pair; photos?: Photo[] }) {
  const present = useContext(Presentation)
  const path = '#/dates/' + date + '/duet'
  return (
    <a
      href={path}
      className={pair ? 'duet-enter' : 'day-duet'}
      title="打开双轨观片台"
      aria-label={(pair ? '同一天，' : '') + '两种目光，打开双轨观片台'}
      onPointerEnter={() => prepare(path)}
      onFocus={() => prepare(path)}
      onClick={(e) => {
        if (e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
        e.preventDefault()
        // Carry only the two frame numbers in this visit. Nothing about a
        // photographer or a person is written into the shared address.
        const position = (category: Photo['category']) =>
          pair && photos
            ? Math.max(
                0,
                photos
                  .filter((p) => p.category === category && p.date === date)
                  .findIndex((p) => p.id === pair[category].id),
              )
            : 0
        present(
          path,
          { pairParent: location.hash || '#/', leftPrint: position('teacher'), rightPrint: position('kids') },
          true,
        )
      }}
    >
      {pair ? (
        <>
          同一天，两种目光 <ArrowUpRight aria-hidden />
        </>
      ) : (
        <>
          <Columns2 aria-hidden />
          两种目光
        </>
      )}
    </a>
  )
}
