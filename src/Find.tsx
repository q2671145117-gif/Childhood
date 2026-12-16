import { useLayoutEffect, useRef } from 'react'
import Contact, { type FinderTools } from './Contact'
import type { GalleryProps } from './types'
import './finder.css'

const scopes = [
  ['', '全部'],
  ['teacher', '我的镜头'],
  ['kids', '小小摄影师'],
] as const

function Finder({ query, search, category, filter, matches, count, enter }: FinderTools) {
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (
      matchMedia('(hover:hover) and (pointer:fine)').matches &&
      !document.querySelector('dialog[open],.top.expanded')
    ) {
      input.current?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <>
      <h1>找照片</h1>
      <label className="finder-field">
        <span className="magnifier" aria-hidden>
          <span>{matches[0] && <img src={matches[0].thumb} alt="" key={matches[0].id} />}</span>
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
          placeholder="标题、署名、拍摄日期"
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault()
              enter()
            }
          }}
        />
        {count}
      </label>
      <div className="finder-scope" role="group" aria-label="摄影分类">
        {scopes.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={category === id} onClick={() => filter(id)}>
            {label}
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
