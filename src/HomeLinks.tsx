import { lazy, Suspense, useRef } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { useApproach } from './useApproach'
import ChapterSketch from './ChapterSketch'
import type { Photo } from './types'
import './desk.css'

// A failed decorative chunk must not take the cover and its links with it.
// The small ink drawings are already on the page, in the chapter menu.
const DeskObject = lazy<typeof import('./DeskObjects').default>(() =>
  import('./DeskObjects').catch(() => ({
    default: ({ room }) => (room === 'light' ? <></> : <ChapterSketch path={room} />),
  })),
)
const places = [
  ['teacher', '我的镜头', 'Through my eyes'],
  ['kids', '小小摄影师', 'Little artists'],
  ['dates', '时光相册', 'Photographic diary'],
  ['growth', '成长小册', 'Growing up'],
  ['future', '写给未来', 'Dear future'],
] as const

export function HomeLinks({ photos }: { photos: Photo[] }) {
  const desk = useRef<HTMLElement>(null)
  const near = useApproach(desk, true, 0.9)
  return (
    <nav aria-label="继续浏览" className="indexes" ref={desk}>
      {near && (
        <Suspense fallback={null}>
          <DeskObject room="light" photos={photos} />
        </Suspense>
      )}
      <div className="worktable">
        {places.map(([route, label, caption]) => (
          <a className={'table-' + route} key={route} href={'#/' + route}>
            <div aria-hidden className="desk-object">
              {near && (
                <Suspense fallback={null}>
                  <DeskObject room={route} photos={photos} />
                </Suspense>
              )}
            </div>
            <span>
              {label}
              <ArrowUpRight aria-hidden />
              <em lang="en">{caption}</em>
            </span>
          </a>
        ))}
      </div>
      <a href="#/map" className="folding-map">
        <ChapterSketch path="map" />
        <span>
          童年漫游图
          <ArrowUpRight aria-hidden size={14} />
        </span>
      </a>
      <button
        className="return-plane"
        aria-label="回到开场"
        onClick={() => {
          document.querySelector<HTMLAnchorElement>('.brand')?.focus({ preventScroll: true })
          window.scrollTo({
            top: 0,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          })
        }}
      >
        <svg
          aria-hidden
          width="106"
          viewBox="0 0 118 81"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 78C35 75 31 39 12 55S46 87 86 30" strokeDasharray="3 6" />
          <g>
            <path d="M66 24L111 5 90 48 86 31 80 39 79 29Z" fill="#faf9f2" />
            <path d="M79 29L111 5 85 31 80 39Z" fill="#f7d275" />
          </g>
        </svg>
        回到开场
      </button>
    </nav>
  )
}
