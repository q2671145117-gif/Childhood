import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/caveat'
import '@fontsource-variable/cormorant-garamond'
import './style.css'
import { Camera } from './Marks'
import Sound from './Sound'
import { useLibrary, refreshPublic } from './store'
import { Home } from './Home'
import type { GalleryProps, Photo } from './types'
import { canPrefetch } from './network'
import { Presentation, type Present } from './scene'

const gallery = () => import('./Gallery')
const letters = () => import('./Future')
const Future = lazy(letters)
const books = () => import('./Archive')
const Gallery = lazy(() => gallery().then(({ Gallery }) => ({ default: Gallery })))
const Archive = lazy(() => books().then(({ Archive }) => ({ default: Archive })))
const Growth = lazy(() => books().then(({ Growth }) => ({ default: Growth })))
const Viewer = lazy(() => import('./Viewer'))

// Start a deep link alongside the catalog. An ordinary home visit only needs
// these rooms once a visitor points at a link or brings it into keyboard focus.
function prepare(page: string, direct = false) {
  if (!direct && !canPrefetch()) return
  const load =
    page === 'teacher' || page === 'kids'
      ? gallery
      : page === 'dates' || page === 'growth'
        ? books
        : page === 'future'
          ? letters
          : null
  if (load) void load().catch(() => {})
}
prepare(location.hash.split('/')[1], true)

const Admin = lazy(() => import('./AdminGate'))
const routes = [
  ['', '首页'],
  ['teacher', '我的镜头'],
  ['kids', '小小摄影师'],
  ['dates', '时光相册'],
  ['growth', '成长小册'],
  ['future', '写给未来'],
]
const href = () => location.hash || '#/'
const decode = (token = '') => {
  try {
    return decodeURIComponent(token)
  } catch {
    return ''
  }
}
history.scrollRestoration = 'manual'
// A viewer history entry holds no picture data. Discard a stale marker on reload.
if (history.state?.light) history.replaceState({ ...history.state, light: false }, '')
function Header({ page }: { page: string }) {
  const [expanded, expand] = useState(false)
  const header = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [below, setBelow] = useState(scrollY > 40)
  useLayoutEffect(() => {
    const scroll = () => setBelow(scrollY > 40)
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [page])
  useLayoutEffect(() => expand(false), [page])
  useEffect(() => {
    if (!expanded) return
    const wider = matchMedia('(min-width: 851px)')
    const collapse = () => expand(false)
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        collapse()
        toggle.current?.focus()
      }
    }
    // Keep keyboard and screen-reader focus on the menu while it covers the page.
    const behind = document.querySelectorAll<HTMLElement>('main, footer')
    behind.forEach((el) => (el.inert = true))
    header.current?.querySelector<HTMLAnchorElement>('nav [aria-current]')?.focus({ preventScroll: true })
    wider.addEventListener('change', collapse)
    window.addEventListener('keydown', close)
    document.body.style.overflow = 'hidden'
    return () => {
      behind.forEach((el) => (el.inert = false))
      wider.removeEventListener('change', collapse)
      document.body.style.overflow = ''
      window.removeEventListener('keydown', close)
    }
  }, [expanded])
  return (
    <header
      ref={header}
      className={'top ' + (expanded ? 'expanded' : page === '' && !below ? 'sky' : below ? 'below' : '')}
    >
      <a
        className="brand"
        aria-label="小小的镜头 首页"
        href="#/"
        onClick={() => {
          expand(false)
          window.scrollTo(0, 0)
        }}
      >
        <Camera />
      </a>
      <nav aria-label="主导航">
        {routes.map(([route, title]) => (
          <a
            href={'#/' + route}
            key={route}
            onPointerEnter={() => prepare(route)}
            onFocus={() => prepare(route)}
            aria-current={page === route ? 'page' : undefined}
            onClick={() => {
              expand(false)
              if (href() === '#/' + route) window.scrollTo(0, 0)
            }}
          >
            {title}
          </a>
        ))}
        <a className="mobile-admin" href="#/admin" onClick={() => expand(false)}>
          照片管理
        </a>
      </nav>
      <Sound />
      <button
        ref={toggle}
        className="toggle"
        aria-label={expanded ? '关闭菜单' : '打开菜单'}
        aria-expanded={expanded}
        onClick={() => expand(!expanded)}
      >
        <i />
        <i />
      </button>
    </header>
  )
}
type Light = { list: Photo[]; index: number }
function savePosition() {
  if (!history.state?.light && (history.state?.y ?? 0) !== scrollY)
    history.replaceState({ ...history.state, y: scrollY }, '')
}
// A suspended screen has no final height yet. Restore only when the actual
// content has mounted, including on reload and when navigating via Back.
function RoutePosition({ path, page }: { path: string; page: string }) {
  useLayoutEffect(() => {
    document.title =
      (page === 'admin' ? '照片管理' : routes.find((r) => r[0] === page)?.[1] || '首页') +
      ' · 小小的镜头 | Childhood in Light'
    const y = history.state?.y || 0
    window.scrollTo(0, y)
    // Long scroll sequences can exhaust WebKit's History API rate limit.
    // Persist at rest and immediately before following a link or opening a photo.
    let timer: number | undefined
    const save = () => {
      clearTimeout(timer)
      if (path === href()) savePosition()
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = window.setTimeout(save, 140)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('pagehide', save)
    document.addEventListener('click', save, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('click', save, true)
    }
  }, [path, page])
  return null
}
// A change of frame inside the viewer must not rebuild a large wall or
// re-index all the dates and people in the exhibition underneath it.
const Exhibition = memo(function Exhibition({
  path,
  library,
  open,
}: {
  path: string
  library: ReturnType<typeof useLibrary>
  open: GalleryProps['open']
}) {
  const { photos, settings, people } = library
  const [, page = '', selection, reading] = path.split('/')
  const props = { photos, open, selection: decode(selection) }
  return page === 'teacher' || page === 'kids' ? (
    <Gallery
      photos={photos.filter((p) => p.category === page)}
      open={open}
      kids={page === 'kids'}
      selection={props.selection}
    />
  ) : page === 'dates' ? (
    <Archive {...props} />
  ) : page === 'growth' ? (
    <Growth {...props} people={people} reading={reading} />
  ) : page === 'future' ? (
    <Future letter={settings.letter} stamp={photos.find((p) => p.id === settings.covers[0])} />
  ) : (
    <Home {...props} settings={settings} />
  )
})

function App() {
  const library = useLibrary()
  const { photos, settings, ready, cloud, warning } = library
  const [path, setPath] = useState(href)
  const [, page = ''] = path.split('/')
  const present = useCallback<Present>((next, state, push) => {
    if (push) history.pushState(state, '', next)
    else history.replaceState({ ...history.state, ...state, y: 0 }, '', next)
    setPath(next)
  }, [])
  const [view, setView] = useState<Light | null>(null)
  const last = useRef<Light | null>(null)
  const show = useCallback((list: Photo[], index: number) => {
    savePosition()
    history.pushState({ ...history.state, light: true }, '', location.href)
    last.current = { list, index }
    setView(last.current)
  }, [])
  useEffect(() => {
    const update = () => {
      setPath(href())
      setView(history.state?.light ? last.current : null)
    }
    window.addEventListener('popstate', update)
    window.addEventListener('hashchange', update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('hashchange', update)
    }
  }, [])
  useLayoutEffect(() => {
    if (!cloud || !last.current) return
    if (!last.current.list.some((p) => p.cloud)) return
    const visible = new Map(photos.map((p) => [p.id, p]))
    const updated = last.current.list.flatMap((p) => visible.get(p.id) ?? [])
    if (updated.length !== last.current.list.length) {
      last.current = null
      if (history.state?.light) history.replaceState({ ...history.state, light: false }, '')
    } else {
      last.current = { ...last.current, list: updated }
    }
    setView(history.state?.light ? last.current : null)
  }, [cloud, photos])
  if (!ready && page === '')
    return (
      <>
        <Header page="" />
        <main key={path} className="opening-wait" role="status" aria-label="正在加载封面" />
      </>
    )
  if (!ready && !(cloud && page === 'admin'))
    return (
      <div className="empty" role="status" aria-label="正在加载照片">
        <Camera />
      </div>
    )
  if (page === 'admin')
    return (
      <Suspense fallback={<p className="empty">正在打开照片管理…</p>}>
        <Admin />
        <RoutePosition path={path} page={page} />
      </Suspense>
    )
  if (warning)
    return (
      <div className="empty" role="alert">
        <p>{warning}</p>
        <button onClick={() => void refreshPublic()}>重新加载</button>
        <a href="#/admin">照片管理</a>
      </div>
    )
  return (
    <>
      <Header page={page} />
      <main key={path}>
        <Suspense
          fallback={
            <div className="empty" role="status" aria-label="正在打开展厅">
              <Camera />
            </div>
          }
        >
          <Presentation.Provider value={present}>
            <Exhibition path={path} library={library} open={show} />
          </Presentation.Provider>
          <RoutePosition path={path} page={page} />
        </Suspense>
      </main>
      {!['teacher', 'kids'].includes(page) && path !== '#/dates' && (
        <footer>
          <a
            href="#/"
            onClick={() => {
              if (page === '') window.scrollTo(0, 0)
            }}
          >
            Childhood in Light
          </a>
          <small>
            {!cloud
              ? 'AI 生成样片 · 人物与档案均为虚构'
              : !settings.covers.length && page === ''
                ? '默认封面为 AI 生成样片'
                : ''}
          </small>
          <a href="#/admin">照片管理</a>
        </footer>
      )}
      {view && (
        <Suspense
          fallback={
            <div className="viewer-wait" role="status" aria-label="正在打开原幅">
              <Camera />
            </div>
          }
        >
          <Viewer
            {...view}
            onClose={() => history.back()}
            onIndex={(index) => {
              last.current = { ...view, index }
              setView(last.current)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
