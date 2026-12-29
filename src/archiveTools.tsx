import { useRef, useState, useEffect } from 'react'
import { dateModes } from './chapters'
import { ArrowLeft, ChevronDown } from 'lucide-react'
import type { Photo } from './types'
import './archive.css'
type View = { filter: string; limit: number; start?: number; expanded?: boolean }
// Bundled images are already web-sized. Uploaded originals may be several megabytes.
export function preview(photo: Photo, sizes: string) {
  const srcSet = photo.metadata?.srcSet
  return {
    src: photo.src.startsWith('blob:') ? photo.thumb : photo.src,
    ...(typeof srcSet === 'string' && { srcSet, sizes }),
  }
}

export function groupByDay(photos: Photo[]) {
  const groups = new Map<string, Photo[]>()
  for (const photo of photos) {
    const name = photo.date
    if (!name) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(photo)
  }
  return groups
}

// Keep the rendered length as well as the filter so the previous scroll position exists on Back.
export function useView(size: number) {
  const hash = location.hash
  const initial = history.state?.archiveView
  const [view, setView] = useState<View>(() =>
    initial?.hash === hash ? initial : { filter: '', limit: size },
  )
  function update(next: View) {
    setView(next)
    if (hash === location.hash) history.replaceState({ ...history.state, archiveView: { ...next, hash } }, '')
  }
  return {
    ...view,
    select: (filter: string) => update({ ...view, filter, start: 0, limit: size }),
    earlier: () => update({ ...view, start: Math.max(0, (view.start || 0) - size) }),
    toggle: () => update({ ...view, expanded: !view.expanded }),
    more: () => update({ ...view, limit: view.limit + size }),
  }
}

export function More({ load }: { load: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) load()
      },
      { rootMargin: '480px 0px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [load])
  return (
    <button ref={ref} className="ar-more" onClick={load}>
      继续浏览 <ChevronDown size={15} />
    </button>
  )
}

export const isDateIndex = (path: unknown) => dateModes.some((mode) => mode.path === path)

export function Back({ isDate = false, compact = false }: { isDate?: boolean; compact?: boolean }) {
  const origin = isDate && history.state?.dateParent
  const back = isDateIndex(origin)
  return (
    <a
      className="ar-back"
      aria-label={isDate ? '回到时光相册' : '回到成长小册'}
      href={back ? origin : isDate ? '#/dates' : '#/growth'}
      onClick={(e) => {
        if (e.button || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
        if (!isDate && history.state?.bookShelf) {
          e.preventDefault()
          history.back()
        } else if (back) {
          e.preventDefault()
          history.go(-history.state.dateDepth)
        }
      }}
    >
      <ArrowLeft size={compact ? 23 : 17} /> {!compact && (isDate ? '时光相册' : '成长小册')}
    </a>
  )
}

export function Empty({ isDate, detail }: { isDate?: boolean; detail?: boolean }) {
  return (
    <section className="ar ar-empty">
      <h1>{isDate ? '暂无这一天的照片' : '还没有成长记录'}</h1>
      {detail ? (
        <Back isDate={isDate} />
      ) : (
        <a href="#/" className="ar-back">
          <ArrowLeft size={17} /> 回到首页
        </a>
      )}
    </section>
  )
}
