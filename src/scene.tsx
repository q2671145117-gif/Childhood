import { createContext, useContext, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { Photo } from './types'
import type { LucideIcon } from 'lucide-react'
import { prepare } from './rooms'
import './scene.css'

// A change of presentation is still the same visit. Keep a shareable URL
// without making Back step through every layout the visitor tried.
export type Carry = (prior: HTMLElement, change: () => void) => boolean
export type Present = (path: string, state: Record<string, unknown>, push?: boolean, carry?: Carry) => void
export const Presentation = createContext<Present>(() => {})
// A copied URL opens the room without exposing an ID or a name. Carry
// the offset in the public exhibition, never a position in a filtered list.
export function galleryPosition(photos: Photo[], photo: Photo) {
  let position = 0
  for (const p of photos) {
    if (p.category !== photo.category) continue
    if (p.id === photo.id) return position
    position++
  }
  return -1
}

type Choice = { path: string; label: string; icon: LucideIcon; description?: string }
export function Scenes({
  choices,
  active,
  children,
  state,
  carry,
  label = '浏览方式',
}: {
  choices: Choice[]
  active: string
  children?: ReactNode
  carry?: Carry
  state?: (path: string) => Record<string, unknown>
  label?: string
}) {
  const present = useContext(Presentation)
  function activate(e: MouseEvent<HTMLAnchorElement>, next: string) {
    if (e.button || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (next !== active) present(next, state?.(next) ?? {}, false, carry)
  }
  return (
    <nav className="scene-links" aria-label={label}>
      {choices.map(({ path, label, icon: Icon, description }) => (
        <a
          href={path}
          key={path}
          aria-current={active === path ? 'page' : undefined}
          title={description}
          onPointerEnter={() => prepare(path)}
          onFocus={() => prepare(path)}
          onClick={(e) => activate(e, path)}
          aria-label={label}
        >
          <Icon size={17} strokeWidth={1.45} aria-hidden />
          <span>{label}</span>
          <svg aria-hidden className="scene-trace" viewBox="0 0 80 6" preserveAspectRatio="none">
            <path pathLength={1} fill="none" d="M2 4 Q31 0.5 78 2.6 Q49 2.5 26 5" strokeLinecap="round" />
          </svg>
        </a>
      ))}
      {children}
    </nav>
  )
}

export function sceneStyle(style: Record<`--${string}`, string | number>): CSSProperties {
  return style as CSSProperties
}
