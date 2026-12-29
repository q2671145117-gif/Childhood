import { useState, useEffect, useRef, useMemo, useLayoutEffect, type CSSProperties } from 'react'
import { Search, ArrowUpRight, Camera as Optical, BookOpen, Mail, Calendar } from 'lucide-react'
import { Proof } from './Proof'
import { Star } from './Star'
import { useSelection } from './selection'
import { Camera } from './Marks'
import { routes, ways } from './chapters'
import ChapterSketch from './ChapterSketch'
import AmbientFilm from './AmbientFilm'
import Sound from './Sound'
import type { Photo } from './types'
import './header.css'

type HeaderProps = {
  film: boolean
  covered: boolean
  page: string
  prepare: (page: string) => void
  photos: Photo[]
}
const signatures = [
  'Childhood in Light',
  'Through my eyes',
  'Little artists',
  'Photographic diary',
  'Growing up',
  'Dear future',
]
const symbols = [Optical, Optical, Optical, Calendar, BookOpen, Mail]
const compactScreen = '(max-width: 850px), (hover: none) and (max-height: 500px)'

function prints(photos: Photo[]) {
  const used = new Set<string>()
  const days = new Set<string>()
  const pick = (category?: Photo['category']) => {
    // Each thumbnail opens a different room. Avoid filling the entire strip
    // with adjacent exposures from one burst when other days are available.
    const available = (p: Photo) => !used.has(p.id) && (!category || category === p.category)
    const fresh = (p: Photo) => !days.has(p.date) && available(p)
    // A vertical negative retains the edges of upright photographs. The
    // supplied wide covers have their own focal positions on this strip.
    const p =
      photos.find((p) => fresh(p) && (p.width <= p.height * 1.12 || p.thumb.startsWith('./photos/h'))) ??
      photos.find(fresh) ??
      photos.find(available)
    if (p) {
      used.add(p.id)
      days.add(p.date)
    }
    return p
  }
  const teacher = pick('teacher'),
    children = pick('kids')
  return [pick(), teacher, children, pick(), pick(), pick()]
}

export function Header({ page, prepare, photos, film, covered }: HeaderProps) {
  const [expanded, expand] = useState(false)
  const [fold, open] = useState<string>()
  const header = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const menuKey = useRef<string | undefined>(undefined)
  const returning = useRef(false)
  const timer = useRef<number>(0)
  const hover = useRef<number>(0)
  // A view transition can report leave and enter via <html> at the
  // cursor where a link was clicked, without any real pointer motion.
  const parked = useRef<{ x: number; y: number } | null>(null)
  function stationary(e: { clientX: number; clientY: number }) {
    const point = parked.current
    if (!point) return false
    if (Math.abs(point.x - e.clientX) < 2 && Math.abs(point.y - e.clientY) < 2) return true
    parked.current = null
    return false
  }
  const [below, setBelow] = useState(scrollY > 40)
  const selected = useSelection()
  const images = useMemo(() => (expanded ? prints(photos) : []), [expanded, photos])
  const path = location.hash || '#/'
  function close() {
    clearTimeout(timer.current)
    clearTimeout(hover.current)
    open(undefined)
    expand(false)
  }
  function dismiss() {
    if (history.state?.chapters) {
      if (!returning.current) history.back()
      returning.current = true
    } else close()
  }
  function focusSearch() {
    const focus = () => document.querySelector<HTMLInputElement>('.finder-input')?.focus()
    // While the menu is open, the sheet behind it is inert. Return to the
    // current search entry first, including when it is in picking mode.
    if (history.state?.chapters)
      window.addEventListener('popstate', () => requestAnimationFrame(focus), { once: true })
    else if (expanded) requestAnimationFrame(focus)
    else focus()
    dismiss()
  }
  function follow(link: string) {
    // WebKit keeps history.state on a same-document location.replace().
    // The new chapter must not inherit a filter, scroll position or open menu.
    history.replaceState(null, '')
    location.replace(link)
  }
  function unfold() {
    // On a fresh visit Back should fold the menu before leaving this room.
    // Never discard a real Forward destination (e.g. a just closed viewer).
    const nav = window.navigation
    const at = nav?.currentEntry
    if (at && (!nav.canGoForward || nav.entries()[at.index + 1]?.key === menuKey.current)) {
      history.pushState({ ...history.state, chapters: true }, '')
      menuKey.current = nav.currentEntry?.key
    }
    open(undefined)
    expand(true)
  }
  function waitFor(room?: string) {
    clearTimeout(timer.current)
    if (expanded || !matchMedia('(min-width:851px) and (hover:hover)').matches) return
    timer.current = window.setTimeout(() => open(room), room !== undefined ? 275 : 135)
  }
  function go(dest: string) {
    close()
    if (dest === path) {
      window.scrollTo(0, 0)
      requestAnimationFrame(() => document.querySelector('main')?.focus({ preventScroll: true }))
    }
  }
  useLayoutEffect(() => {
    const scroll = () => setBelow(scrollY > 40)
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [page])
  useLayoutEffect(() => {
    close()
    const sync = () => {
      returning.current = false
      const active = header.current?.classList.contains('expanded')
      close()
      if (history.state?.chapters && matchMedia(compactScreen).matches) expand(true)
      else if (active && !document.querySelector('dialog[open]'))
        toggle.current?.focus({ preventScroll: true })
    }
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      clearTimeout(timer.current)
      clearTimeout(hover.current)
    }
  }, [path])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (document.querySelector('.record-deck[open]')) return
      if (e.key === 'Escape' && expanded) {
        dismiss()
        toggle.current?.focus({ preventScroll: true })
      } else if (e.key === 'Escape' && fold !== undefined) {
        header.current
          ?.querySelector<HTMLAnchorElement>('[data-open] .chapter-link')
          ?.focus({ preventScroll: true })
        close()
      } else if (
        e.key === '/' &&
        !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]') &&
        !document.querySelector('dialog[open], .viewer-wait, .future.reading')
      ) {
        e.preventDefault()
        if (page === 'find') focusSearch()
        else if (history.state?.chapters) follow('#/find')
        else location.hash = '#/find'
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [expanded, fold, page])
  useLayoutEffect(() => {
    if (!expanded && fold === undefined) return
    const compact = matchMedia(compactScreen)
    const outside = (e: Event) => {
      if (fold !== undefined && !(e.target as HTMLElement).closest?.('[data-open]')) close()
    }
    // The mobile menu is a single reading surface, including the existing
    // camera and audio switch. Keep everything behind it out of the tab order.
    const behind = expanded ? Array.from(document.querySelectorAll<HTMLElement>('main,footer')) : []
    if (expanded) {
      behind.forEach((el) => (el.inert = true))
      const current = header.current?.querySelector<HTMLAnchorElement>('nav .chapter-link[aria-current]')
      const link = current ?? header.current?.querySelector<HTMLAnchorElement>('nav .chapter-link')
      link?.focus({ preventScroll: true })
      link?.closest('.chapter')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
    const handleClose = () => {
      close()
      toggle.current?.focus({ preventScroll: true })
    }
    type Watcher = EventTarget & { destroy: () => void }
    const Watch = (window as { CloseWatcher?: new () => Watcher }).CloseWatcher
    const watcher = expanded && !history.state?.chapters && Watch ? new Watch() : undefined
    watcher?.addEventListener('close', handleClose)
    compact.addEventListener('change', dismiss)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      watcher?.destroy()
      behind.forEach((el) => (el.inert = false))
      compact.removeEventListener('change', dismiss)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [expanded, fold])

  return (
    <header
      ref={header}
      onClickCapture={(event) => {
        if (event.defaultPrevented) return
        if (!expanded) {
          parked.current = event.detail ? { x: event.clientX, y: event.clientY } : null
          return
        }
        const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#/"]')
        if (!link) return
        if (event.button || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) {
          event.stopPropagation()
          return
        }
        if (!history.state?.chapters || (page === 'find' && link.hash === '#/find')) return
        // Following a chapter should leave one step back to the previous room.
        event.preventDefault()
        if (link.hash === path) dismiss()
        else follow(link.hash)
      }}
      className={'top ' + (expanded ? 'expanded' : page === '' && !below ? 'sky' : below ? 'below' : '')}
    >
      <button
        type="button"
        className="skip-exhibition"
        onClick={() => document.querySelector('main')?.focus({ preventScroll: true })}
      >
        跳过导航
      </button>
      <a className="brand" aria-label="小小的镜头 首页" href="#/" onClick={() => go('#/')}>
        <Camera />
      </a>
      <nav
        aria-label="主导航"
        id="chapters"
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
          if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
          e.stopPropagation()
          if (e.defaultPrevented || expanded) return
          const el = e.target as HTMLElement
          const group = el.closest('[data-open]')
          const sub = el.closest('.quick-links')
          if (['ArrowUp', 'ArrowDown'].includes(e.key) && group && sub) {
            e.preventDefault()
            const choices = Array.from(group.querySelectorAll<HTMLAnchorElement>('a'))
            const next = choices.findIndex((a) => a === el) + (e.key === 'ArrowUp' ? -1 : 1)
            choices[next % choices.length]?.focus({ preventScroll: true })
          } else if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
            e.preventDefault()
            const list = Array.from(e.currentTarget.querySelectorAll<HTMLAnchorElement>('.chapter-link'))
            const index = list.findIndex((a) => a.parentElement?.contains(el))
            const next =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? list.length - 1
                  : index + (e.key === 'ArrowRight' ? 1 : -1)
            list[(next + list.length) % list.length]?.focus({ preventScroll: true })
          }
        }}
      >
        {routes.map(([route, title], index) => {
          const target = '#/' + route
          const methods = ways(route)
          const visible = expanded || fold === route
          const Stamp = symbols[index]
          return (
            <div
              className="chapter"
              key={route}
              data-open={fold === route || undefined}
              style={{ '--order': index } as CSSProperties}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse' || stationary(e)) return
                // Ignore the chapters crossed on the way to another link.
                clearTimeout(hover.current)
                hover.current = window.setTimeout(() => prepare(route), 85)
                waitFor(methods.length ? route : undefined)
              }}
              onPointerLeave={(e) => {
                stationary(e)
                clearTimeout(hover.current)
                if (!e.currentTarget.querySelector('.quick-links :focus-visible')) waitFor()
              }}
            >
              <a
                className="chapter-link"
                aria-label={title}
                href={target}
                aria-current={page === route ? 'page' : page === 'map' && !route ? 'location' : undefined}
                aria-expanded={!expanded && methods.length ? visible : undefined}
                onFocus={() => {
                  if (!expanded) prepare(route)
                }}
                onKeyDown={(e) => {
                  if (!expanded && e.key === 'ArrowDown' && methods.length) {
                    e.preventDefault()
                    clearTimeout(timer.current)
                    open(route)
                    requestAnimationFrame(() =>
                      header.current
                        ?.querySelector<HTMLAnchorElement>('[data-open] .quick-links a')
                        ?.focus({ preventScroll: true }),
                    )
                  }
                }}
                onClick={() => go(target)}
              >
                {expanded && (
                  <div className="nav-negative" aria-hidden>
                    <div className="nav-print">
                      <Stamp strokeWidth={1.3} />
                      {images[index] && (
                        <Proof
                          key={images[index].thumb}
                          photo={images[index]}
                          src={images[index].thumb}
                          alt=""
                          draggable={false}
                          decoding="async"
                          onLoad={(e) => e.currentTarget.setAttribute('data-developed', '')}
                        />
                      )}
                    </div>
                  </div>
                )}
                <span>{title}</span>
                {expanded && <ArrowUpRight className="nav-arrow" aria-hidden />}
              </a>
              {visible &&
                (methods.length ? (
                  <div className="quick-links" role="group" aria-label={title + '的浏览方式'}>
                    {methods.map(({ path: link, label, description }) => (
                      <a
                        key={link}
                        onPointerEnter={() => prepare(link)}
                        onFocus={() => prepare(link)}
                        href={link}
                        onClick={() => go(link)}
                        aria-current={link === path ? 'location' : undefined}
                      >
                        {!expanded && <ChapterSketch path={link} />}
                        <span>
                          {label}
                          {!expanded && <small>{description}</small>}
                        </span>
                        {!expanded && <ArrowUpRight aria-hidden />}
                      </a>
                    ))}
                  </div>
                ) : (
                  <em aria-hidden>{signatures[index]}</em>
                ))}
            </div>
          )
        })}
        <a className="mobile-admin" href="#/admin" onClick={close}>
          照片管理
          <ArrowUpRight aria-hidden size={15} />
        </a>
      </nav>
      <a
        href="#/find"
        className="lookup"
        aria-label="找照片"
        title="找照片  /"
        aria-keyshortcuts="/"
        aria-current={page === 'find' ? 'page' : undefined}
        onClick={(e) => {
          if (page !== 'find') return go('#/find')
          if (e.button || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
          e.preventDefault()
          focusSearch()
        }}
        onPointerEnter={() => prepare('find')}
        onFocus={() => prepare('find')}
      >
        <Search aria-hidden strokeWidth={1.55} />
      </a>
      {selected.length > 0 && (
        <a
          className="projection-link"
          href="#/screening"
          onClick={() => go('#/screening')}
          onPointerEnter={() => prepare('screening')}
          onFocus={() => prepare('screening')}
          aria-label={'我的放映室，已选' + selected.length + '张'}
          title={'我的放映室 · ' + selected.length + ' 张'}
          aria-current={page === 'screening' ? 'page' : undefined}
        >
          <Star lit />
          <span aria-hidden>{selected.length}</span>
        </a>
      )}
      {film && <AmbientFilm path={path} covered={covered || expanded} />}
      <Sound page={page} />
      <button
        ref={toggle}
        className="toggle"
        aria-label={expanded ? '关闭菜单' : '打开菜单'}
        aria-controls="chapters"
        aria-expanded={expanded}
        onClick={expanded ? dismiss : unfold}
      >
        <i />
        <i />
      </button>
    </header>
  )
}
