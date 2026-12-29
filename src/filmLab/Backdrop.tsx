import { memo } from 'react'
import { ChevronDown } from 'lucide-react'
import type { FilmOptions } from '../film'

// These are audition surfaces, not additional publishing destinations. No
// archive photographs, nicknames or draft media are needed by this prop.
const looks = { cover: '首页', line: '晒照片', wall: '画布' }
export type Look = keyof typeof looks
export function screenFor(mode: FilmOptions['mode'], choice?: Look): Look {
  if (mode === 'home') return 'cover'
  if (mode === 'rooms') return choice === 'wall' ? 'wall' : 'line'
  return choice ?? 'cover'
}
export function Audition({
  mode,
  look,
  change,
}: {
  mode: FilmOptions['mode']
  look: Look
  change: (v: Look) => void
}) {
  const allowed = Object.entries(looks).filter(([id]) => id !== 'cover' || mode === 'all')
  return (
    <label className="film-where" title="仅切换试放场景，不更改展示位置">
      <span aria-hidden>试放</span>
      <b aria-hidden>{looks[look]}</b>
      <ChevronDown size={14} aria-hidden />
      <select value={look} aria-label="试放场景" onChange={(e) => change(e.target.value as Look)}>
        {allowed.map(([id, title]) => (
          <option value={id} key={id}>
            {title}
          </option>
        ))}
      </select>
    </label>
  )
}

export const Backdrop = memo(function Backdrop({ wall }: { wall: boolean }) {
  return (
    <div aria-hidden className="film-panorama">
      {!wall && (
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
          <path d="M-5 8 Q470 289 1005 13" fill="none" stroke="#936a3b" strokeWidth="2.4" />
          <path d="M-5 5 Q470 286 1005 10" fill="none" stroke="#fff2ba" strokeWidth="1.7" />
        </svg>
      )}
      <div className="film-hanging">
        {Array.from({ length: wall ? 8 : 3 }, (_, i) => (
          <i key={i}>
            <span />
          </i>
        ))}
      </div>
    </div>
  )
})
