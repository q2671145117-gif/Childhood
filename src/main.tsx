import {
  Component,
  type ReactNode,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/caveat'
import '@fontsource-variable/cormorant-garamond'
import './fonts/labels.css'
import './style.css'
import { Camera } from './Marks'
import { Header } from './Header'
import { routes } from './chapters'
import { useLibrary, refreshPublic } from './store'
import { usesCopy } from './roomPlan'
import {
  Home,
  Gallery,
  Archive,
  Growth,
  Future,
  Find,
  Screening,
  Viewer,
  AdminGate,
  prepare,
  anticipateViewer,
} from './rooms'
import type { GalleryProps, Photo } from './types'
import { tray } from './selection'
import { Presentation } from './scene'
import { href, usePage } from './passage'

// Avoid suspending a fresh lazy component for another paint delay when the
// catalogue and the room finish within milliseconds of one another. The
// header is interactive throughout. A failed import still reaches PageBoundary.
const landing = href()
const entrance = prepare(landing, true)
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
type Light = { list: Photo[]; index: number; autoplay?: boolean; pickedAt?: number }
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
        : /^#\/dates\/.+\/duet$/.test(path)
          ? '同一天，两种目光'
          : page === 'find'
            ? '找照片'
            : page === 'screening'
              ? '我的放映室'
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
  photos,
  people,
  settings,
  open,
}: {
  path: string
  photos: Photo[]
  people: ReturnType<typeof useLibrary>['people']
  settings?: ReturnType<typeof useLibrary>['settings']
  open: GalleryProps['open']
}) {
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
  ) : page === 'screening' ? (
    <Screening {...props} />
  ) : page === 'dates' ? (
    <Archive {...props} reading={reading} />
  ) : page === 'growth' ? (
    <Growth {...props} people={people} reading={reading} />
  ) : !settings ? (
    <Waiting path={path} />
  ) : page === 'future' ? (
    <Future letter={settings.letter} stamp={photos.find((p) => p.id === settings.covers[0])} />
  ) : (
    <Home {...props} settings={settings} />
  )
})

function Waiting({ path }: { path: string }) {
  return (
    <div
      className="opening-wait"
      data-room={path}
      role="status"
      aria-label={path === '#/' ? '正在加载封面' : '正在打开展厅'}
    />
  )
}
function Unavailable({ message, again }: { message: string; again: () => void }) {
  return (
    <div className="unavailable" role="alert">
      <Camera />
      <p>{message}</p>
      <button onClick={again}>重新加载</button>
      <a href="#/admin">照片管理</a>
    </div>
  )
}
// A visitor might still have the previous edition open after a Pages
// deployment. Offer an explicit refresh if a deferred module has expired.
class PageBoundary extends Component<{ children: ReactNode; overlay?: boolean }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className={this.props.overlay ? 'viewer-wait' : undefined}>
        <Unavailable message="这个页面暂时没有载入，请重新加载。" again={() => location.reload()} />
      </div>
    ) : (
      this.props.children
    )
  }
}

function App() {
  const library = useLibrary()
  const { photos, settings, ready, cloud, warning } = library
  useLayoutEffect(() => {
    if (ready) tray.catalog(warning ? [] : photos)
  }, [ready, warning, photos])
  const { path, present } = usePage()
  const [, page = ''] = path.split('/')
  const [entered, enter] = useState(false)
  useEffect(() => {
    void entrance.then(() => enter(true))
  }, [])
  const copy = usesCopy(path)
  const waiting = !ready || (!entered && path === landing) || (copy && library.waitingForCopy)
  const [view, setView] = useState<Light | null>(null)
  const last = useRef<Light | null>(null)
  const returning = useRef(false)
  useEffect(anticipateViewer, [])
  const show = useCallback<GalleryProps['open']>((list, index, mode) => {
    void Viewer.prepare().catch(() => undefined)
    savePosition()
    history.pushState({ ...history.state, light: true }, '', location.href)
    returning.current = false
    last.current = { list, index }
    // Playback is a gesture, not a history preference. Forward opens still.
    setView({ ...last.current, autoplay: mode === 'play', pickedAt: performance.now() })
  }, [])
  useEffect(() => {
    const update = () => {
      returning.current = !history.state?.light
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
  if (page === 'admin')
    return (
      <PageBoundary>
        <Suspense fallback={<p className="empty">正在打开照片管理…</p>}>
          {(ready || cloud) && (entered || path !== landing) ? (
            <AdminGate />
          ) : (
            <p className="empty">正在打开照片管理…</p>
          )}
          <RoutePosition path={path} page={page} />
        </Suspense>
      </PageBoundary>
    )
  return (
    <>
      <Header
        film={ready && !warning && !library.waitingForCopy}
        covered={!!view}
        page={page}
        prepare={prepare}
        photos={photos}
      />
      <main key={path} tabIndex={-1}>
        {waiting ? (
          <Waiting path={path} />
        ) : warning ? (
          <Unavailable message={warning} again={() => void refreshPublic()} />
        ) : (
          <PageBoundary>
            <Suspense fallback={<Waiting path={path} />}>
              <Presentation.Provider value={present}>
                <Exhibition
                  path={path}
                  photos={photos}
                  people={library.people}
                  settings={copy ? settings : undefined}
                  open={show}
                />
              </Presentation.Provider>
              <RoutePosition path={path} page={page} />
            </Suspense>
          </PageBoundary>
        )}
      </main>
      {!waiting &&
        !warning &&
        !['teacher', 'kids', 'find', 'screening'].includes(page) &&
        path !== '#/dates' && (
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
        <PageBoundary overlay>
          <Suspense
            fallback={
              <div className="viewer-wait" role="status" aria-label="正在打开原幅">
                <Camera />
              </div>
            }
          >
            <Viewer
              {...view}
              returning={() => returning.current && !!last.current}
              onClose={() => history.back()}
              onDay={(date: string) => {
                last.current = null
                setView(null)
                present('#/dates/' + date, { light: false })
              }}
              onScreening={
                page !== 'screening'
                  ? () => {
                      // Replace just the viewer. Back lands on the original spread.
                      last.current = null
                      setView(null)
                      present('#/screening', { light: false })
                    }
                  : undefined
              }
              onIndex={(index) => {
                last.current = { list: view.list, index }
                setView(last.current)
              }}
            />
          </Suspense>
        </PageBoundary>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
