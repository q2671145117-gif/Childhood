import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/caveat'
import '@fontsource-variable/cormorant-garamond'
import './style.css'
import { Camera } from './Marks'
import { Header } from './Header'
import { routes } from './chapters'
import { useLibrary, refreshPublic } from './store'
import { Home } from './Home'
import type { GalleryProps, Photo } from './types'
import { canPrefetch } from './network'
import { Presentation, type Present } from './scene'

const gallery = () => import('./Gallery')
const finder = () => import('./Find')
const Find = lazy(finder)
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
          : page === 'find'
            ? finder
            : null
  if (load) void load().catch(() => {})
}
prepare(location.hash.split('/')[1], true)

const Admin = lazy(() => import('./AdminGate'))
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
      (page === 'admin'
        ? '照片管理'
        : page === 'find'
          ? '找照片'
          : routes.find((r) => r[0] === page)?.[1] || '首页') + ' · 小小的镜头 | Childhood in Light'
    const y = history.state?.y || 0
    window.scrollTo(0, y)
    // A menu link remains mounted across visits. Put keyboard control back on
    // the room as soon as it is ready, so the first arrow turns a photograph.
    if (document.activeElement?.closest('.top') && !document.querySelector('.top.expanded')) {
      document.querySelector('main')?.focus({ preventScroll: true })
    }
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
  ) : page === 'find' ? (
    <Find {...props} />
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
        <Header page="" prepare={prepare} photos={photos} />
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
      <Header page={page} prepare={prepare} photos={photos} />
      <main key={path} tabIndex={-1}>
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
      {!['teacher', 'kids', 'find'].includes(page) && path !== '#/dates' && (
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
