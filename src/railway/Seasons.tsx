import { memo, useLayoutEffect, useState } from 'react'
import { sceneStyle } from '../scene'
import spring from './art/spring.webp'
import summer from './art/meadow.webp'
import autumn from './art/fall.webp'
import winter from './art/winter.webp'

export const brush = { spring, summer, autumn, winter }
type Season = keyof typeof brush
const seasons = Object.keys(brush) as Season[]
export const seasonFor = (month: number) => seasons[Math.floor(((month + 9) % 12) / 3)] ?? 'summer'

// Load only the season we reach. Keep the old verge visible while its
// replacement travels over a slower connection. Static plates are shared
// by both halves of the moving strip and never tied to a photo URL.
export const Verge = memo(function Verge({ season }: { season: Season }) {
  const [visited, keep] = useState<Season[]>([])
  const [last, show] = useState<Season>()
  const visible = visited.includes(season) ? season : last
  useLayoutEffect(() => {
    if (visible) show(visible)
  }, [visible])
  return (
    <div className="coast-flowers coast-travel">
      {seasons.map(
        (mark) =>
          (season === mark || visited.includes(mark)) && (
            <div key={mark} data-lit={mark === visible || undefined}>
              <img
                src={brush[mark]}
                alt=""
                decoding="async"
                onLoad={() => keep((v) => (v.includes(mark) ? v : [...v, mark]))}
              />
              <img src={brush[mark]} alt="" decoding="async" />
            </div>
          ),
      )}
    </div>
  )
})

const scatter = Array.from({ length: 24 }, (_, i) =>
  sceneStyle({
    '--x': ((i * 31.623) % 123) - 4 + '%',
    '--y': ((i * 22.577) % 88) + 7 + '%',
    '--z': ((i * 2.58) % 1.25) + 0.48,
    '--delay': -(((i * 1.95) % 9) + 1) + 's',
    '--speed': 7 + ((i * 2.9) % 4.4) + 's',
  }),
)
export const Weather = memo(function Weather() {
  return (
    <div className="coast-weather">
      {scatter.map((style, i) => (
        <i style={style} key={i} />
      ))}
    </div>
  )
})
