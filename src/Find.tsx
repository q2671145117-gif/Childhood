import { TileProof } from './ProofLoss'
import { useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'
import Contact, { type FinderTools } from './Contact'
import type { GalleryProps } from './types'
import './finder.css'

const scopes = [
  ['', '全部'],
  ['teacher', '我的镜头', '老师拍'],
  ['kids', '小小摄影师', '孩子拍'],
] as const

function Finder({
  query,
  search,
  category,
  filter,
  matches,
  current,
  drawn,
  count,
  enter,
  surprise,
}: FinderTools) {
  const input = useRef<HTMLInputElement>(null)
  const scope = useRef<HTMLDivElement>(null)
  const proof = matches[current] ?? matches[0]
  const locate = (drawn ? '定位抽中的照片' : '定位当前照片') + '，第 ' + (current + 1) + ' 张'
  useLayoutEffect(() => {
    if (
      matchMedia('(hover:hover) and (pointer:fine)').matches &&
      !document.querySelector('dialog[open],.top.expanded, .top [data-open]')
    ) {
      input.current?.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    const group = scope.current!
    const selected = group.querySelector<HTMLElement>('[aria-pressed=true]')!
    const align = () => {
      group.style.setProperty('--ink-origin', selected.offsetLeft + 'px')
      group.style.setProperty('--ink-width', selected.offsetWidth + 'px')
    }
    const size = new ResizeObserver(align)
    size.observe(group)
    for (const child of group.children) size.observe(child)
    align()
    return () => size.disconnect()
  }, [category])
  return (
    <>
      <h1>找照片</h1>
      <div
        className="finder-field"
        data-single={matches.length === 1 || undefined}
        data-drawn={drawn || undefined}
      >
        {current >= 0 && (
          <button
            type="button"
            className="finder-locate"
            title={locate}
            aria-label={locate}
            onClick={() => enter(current)}
          >
            <svg viewBox="0 0 18 21" aria-hidden>
              <path d="M1 1h16v19l-8-4-8 4Z" fill="currentColor" stroke="var(--paper)" />
              <path d="M9 4v8m-3.6-3.6L9 12l3.6-3.6" fill="none" stroke="white" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <label>
          <span className="magnifier" aria-hidden>
            <span key={proof?.id}>
              {proof && <TileProof photo={proof} src={proof.thumb} fetchPriority="high" alt="" />}
            </span>
          </span>
          <input
            ref={input}
            className="finder-input"
            value={query}
            type="search"
            maxLength={120}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-label="搜索照片"
            aria-keyshortcuts="/"
            aria-description="可搜索标题、署名、日期或故事"
            placeholder="标题、署名、日期、故事"
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape' && query) {
                e.preventDefault()
                search('')
              } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault()
                enter()
              }
            }}
          />
        </label>
        {query && (
          <button
            className="finder-clear"
            aria-label="清除搜索词"
            title="清除搜索词（Esc）"
            type="button"
            onClick={() => {
              search('')
              input.current?.focus({ preventScroll: true })
            }}
          >
            <X aria-hidden />
          </button>
        )}
        {count}
        <button
          className="finder-shuffle"
          type="button"
          disabled={!matches.length}
          aria-label="随机抽一张"
          title="从当前结果中随机看一张"
          onClick={surprise}
        >
          <svg
            viewBox="0 0 28 26"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M5.5 18 2 4.8 18 1l1.2 4" />
            <g transform="rotate(9 16 15)">
              <path d="M7 7h18v17H7z" />
              <path d="M7 19h18M7 17l5-5 4.3 4 3-2.8L25 18" />
              <circle cx="20" cy="10.6" r="1.35" fill="currentColor" stroke="none" />
            </g>
          </svg>
          <span>抽一张</span>
        </button>
      </div>
      <div ref={scope} className="finder-scope" role="group" aria-label="摄影分类">
        {scopes.map(([id, label, brief]) => (
          <button
            key={id}
            type="button"
            title={label}
            aria-pressed={category === id}
            onClick={() => filter(id)}
          >
            {brief ? (
              <>
                <span>{label}</span>
                <span className="finder-brief">{brief}</span>
              </>
            ) : (
              label
            )}
          </button>
        ))}
      </div>
    </>
  )
}
export default function Find(props: GalleryProps) {
  return (
    <section className="photo-finder">
      <Contact {...props} finder={Finder} />
    </section>
  )
}
