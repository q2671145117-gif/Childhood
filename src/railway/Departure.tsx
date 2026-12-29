import { memo, useRef } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useApproach } from '../useApproach'
import type { Photo } from '../types'
import './departure.css'

// The timetable belongs to the current public selection. No titles,
// people's names or image requests are needed for the illustrated ticket.
export const Departure = memo(function Departure({ photos }: { photos: Photo[] }) {
  const ticket = useRef<HTMLAnchorElement>(null)
  const dates = new Set<string>()
  let first = '',
    last = ''
  for (const { date } of photos) {
    if (!date) continue
    dates.add(date)
    if (!first || date < first) first = date
    if (date > last) last = date
  }
  const near = useApproach(ticket, !!first, 0.14)
  if (!first) return null
  return (
    <section className="departure">
      <a
        ref={ticket}
        href="#/dates/train"
        data-near={near || undefined}
        aria-description={'共 ' + dates.size + ' 站'}
      >
        <div className="departure-land" aria-hidden>
          <i />
        </div>
        <div className="departure-name">
          <em lang="en">The Memory Line</em>
          <h2>下一站，童年</h2>
          <span>
            {first.replaceAll('-', '.')}
            {first !== last && (
              <>
                {' '}
                <i /> {last.replaceAll('-', '.')}
              </>
            )}
          </span>
        </div>
        <div className="departure-stub">
          <strong>登上时光列车</strong>
          <ArrowUpRight aria-hidden size={26} strokeWidth={1.3} />
        </div>
      </a>
    </section>
  )
})
