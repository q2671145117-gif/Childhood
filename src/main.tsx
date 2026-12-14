import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/caveat'
import '@fontsource-variable/cormorant-garamond'
import './style.css'
import { Camera } from './Marks'
import Sound from './Sound'
import { useLibrary, refreshPublic } from './store'
import { Home, Future } from './Home'
import { Gallery } from './Gallery'
import { Archive, Growth } from './Archive'
import Viewer from './Viewer'
import type { Photo } from './types'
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
  const [below, setBelow] = useState(scrollY > 40)
  useLayoutEffect(() => {
    const scroll = () => setBelow(scrollY > 40)
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [page])
  useEffect(() => {
    if (!expanded) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', close)
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', close)
    }
  }, [expanded])
  return (
    <header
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
function App() {
  const { photos, settings, ready, cloud, warning, people } = useLibrary()
  const [path, setPath] = useState(href)
  const [, page = '', selection] = path.split('/')
  const [view, setView] = useState<Light | null>(null)
  const last = useRef<Light | null>(null)
  const show = (list: Photo[], index: number) => {
    savePosition()
    history.pushState({ ...history.state, light: true }, '', location.href)
    last.current = { list, index }
    setView(last.current)
  }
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
    if (!ready) return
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
  }, [path, ready])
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
  const props = { photos, open: show, selection: decode(selection) }
  return (
    <>
      <Header page={page} />
      <main key={path}>
        {page === 'teacher' || page === 'kids' ? (
          <Gallery photos={photos.filter((p) => p.category === page)} open={show} kids={page === 'kids'} />
        ) : page === 'dates' ? (
          <Archive {...props} />
        ) : page === 'growth' ? (
          <Growth {...props} people={people} />
        ) : page === 'future' ? (
          <Future letter={settings.letter} photos={photos} />
        ) : (
          <Home {...props} settings={settings} />
        )}
      </main>
      {!['teacher', 'kids'].includes(page) && (
        <footer>
          <a href="#/">Childhood in Light</a>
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
        <Viewer
          {...view}
          onClose={() => history.back()}
          onIndex={(index) => {
            last.current = { ...view, index }
            setView(last.current)
          }}
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
