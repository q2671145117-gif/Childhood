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
import { ViewerWait } from './ViewerWait'
import { routes } from './chapters'
import { useLibrary, refreshPublic } from './store'
import { usesCopy } from './roomPlan'
import {
  Home,
  Atlas,
  Gallery,
  Archive,
  Growth,
  Future,
  Find,
  Screening,
  Viewer,
  AdminGate,
  RoomUnavailable,
  prepare,
  anticipateViewer,
} from './rooms'
import type { GalleryProps, Photo } from './types'
import { tray, useSelectedPhotos } from './selection'
import { Presentation, galleryPosition } from './scene'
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
if (
  history.state?.chapters ||
  history.state?.light ||
  history.state?.short ||
  history.state?.prism ||
  history.state?.compare ||
  history.state?.postcard ||
  history.state?.letterpress ||
  history.state?.reply ||
  history.state?.meadow ||
  history.state?.turntable ||
  history.state?.orderTicket ||
  history.state?.slideDial ||
  history.state?.rehearsal
)
  history.replaceState(
    {
      ...history.state,
      chapters: undefined,
      light: false,
      short: undefined,
      prism: undefined,
      compare: undefined,
      postcard: undefined,
      letterpress: undefined,
      reply: undefined,
      meadow: undefined,
      turntable: undefined,
      orderTicket: undefined,
      slideDial: undefined,
      sixTickets: undefined,
      rehearsal: undefined,
    },
    '',
  )
type Light = { list: Photo[]; index: number; fromTray?: boolean; autoplay?: boolean; pickedAt?: number }
function followPicks(light: Light, list: Photo[]): Light | null {
  if (!list.length) return null
  const id = light.list[light.index].id
  const index = list.findIndex((p) => p.id === id)
  // A moved print keeps its place on screen. Removing it reveals the next
  // print in the same slot, or the preceding one at the end of the roll.
  return { ...light, list, index: index < 0 ? Math.min(light.index, list.length - 1) : index }
}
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
          : path === '#/dates/train'
            ? '时光列车'
            : page === 'find'
              ? '找照片'
              : page === 'map'
                ? '童年漫游图'
                : page === 'screening'
                  ? '我的放映室'
                  : routes.find((r) => r[0] === page)?.[1] || '首页') + ' · 小小的镜头 | Childhood in Light'
    const y = history.state?.y || 0
    window.scrollTo(0, y)
    // A menu link remains mounted across visits. Put keyboard control back on
    // the room as soon as it is ready, so the first arrow turns a photograph.
    if (
      document.activeElement?.closest('.top') &&
      !document.querySelector('.top.expanded, .top [data-open]')
    ) {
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
  ) : page === 'map' ? (
    <Atlas />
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
class PageBoundary extends Component<{ children: ReactNode; preview?: Photo }> {
  state = { failed: false, unavailable: false, retried: false }
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, unavailable: error instanceof RoomUnavailable }
  }
  componentDidCatch(error: unknown) {
    if (error instanceof RoomUnavailable) error.reset()
  }
  retry = () => this.setState({ failed: false, retried: true })
  render() {
    if (!this.state.failed) return this.props.children
    const { preview } = this.props
    const retry = this.state.unavailable && !this.state.retried ? this.retry : undefined
    if (preview) return <ViewerWait key={preview.id} photo={preview} retry={retry} />
    if (retry) return <Unavailable message="这里暂时没能打开，请再试一次。" again={retry} />
    return <Unavailable message="这个页面暂时没有载入，请重新加载。" again={() => location.reload()} />
  }
}

function App() {
  const library = useLibrary()
  const { photos, settings, ready, cloud, warning } = library
  const catalogue = ready && !warning ? photos : undefined
  useLayoutEffect(() => {
    tray.catalog(catalogue)
  }, [catalogue])
  const { path, present } = usePage()
  const [, page = ''] = path.split('/')
  const [entered, enter] = useState(false)
  useEffect(() => {
    void entrance.then(() => enter(true))
  }, [])
  const copy = usesCopy(path)
  const waiting = !ready || (!entered && path === landing) || (copy && library.waitingForCopy)
  const [opened, setView] = useState<Light | null>(null)
  const picks = useSelectedPhotos(opened?.fromTray ? catalogue : undefined)
  // Resolve the live order before rendering, including on browser Forward.
  // A regular gallery keeps its own list even when every print is starred.
  const view = opened?.fromTray && catalogue && opened.list !== picks ? followPicks(opened, picks) : opened
  const last = useRef<Light | null>(null)
  const returning = useRef(false)
  useEffect(anticipateViewer, [])
  const show = useCallback<GalleryProps['open']>((list, index, mode) => {
    void Viewer.prepare().catch(() => undefined)
    savePosition()
    history.pushState({ ...history.state, light: true }, '', location.href)
    returning.current = false
    last.current = { list, index, fromTray: mode === 'tray' }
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
    if (catalogue && last.current.fromTray && history.state?.light) return
    if (catalogue && !last.current.list.some((p) => p.cloud)) return
    const visible = new Map(catalogue?.map((p) => [p.id, p]))
    const updated = last.current.list.flatMap((p) => visible.get(p.id) ?? [])
    if (updated.length !== last.current.list.length) {
      last.current = null
      if (history.state?.light) history.replaceState({ ...history.state, light: false }, '')
    } else {
      last.current = { ...last.current, list: updated }
    }
    setView(history.state?.light ? last.current : null)
  }, [cloud, catalogue])
  useLayoutEffect(() => {
    if (opened === view) return
    last.current = view && { list: view.list, index: view.index, fromTray: true }
    setView(view)
    if (!view && history.state?.light) {
      // The final pick was removed. Release the one viewer entry and
      // prevent Forward from reviving a now-empty preview.
      history.replaceState({ ...history.state, light: false }, '')
      history.back()
    }
  }, [opened, view])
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
      />
      <main key={path} tabIndex={-1}>
        {waiting && page !== 'map' ? (
          <Waiting path={path} />
        ) : warning && page !== 'map' ? (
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
        !['teacher', 'kids', 'find', 'screening', 'map'].includes(page) &&
        path !== '#/dates' &&
        path !== '#/dates/train' && (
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
      {view && catalogue && (
        <PageBoundary preview={view.list[view.index]}>
          <Suspense fallback={<ViewerWait />}>
            <Viewer
              {...view}
              restoreSlide={page === 'screening'}
              returning={() => returning.current && !!last.current}
              onClose={() => history.back()}
              onDay={(print) => {
                // Follow the public day's ordering, not the order of a search
                // result or the visitor's tray. No photo ID goes into history.
                const dayPick = photos
                  .filter((p) => p.date === print.date)
                  .findIndex((p) => p.id === print.id)
                if (dayPick < 0) return
                last.current = null
                setView(null)
                present('#/dates/' + print.date, { light: false, dayCategory: undefined, dayPick })
              }}
              onPassage={
                page !== 'teacher' && page !== 'kids' && !warning
                  ? (photo) => {
                      const position = galleryPosition(photos, photo)
                      if (position < 0) return
                      last.current = null
                      setView(null)
                      present('#/' + photo.category + '/passage', {
                        light: false,
                        position,
                        author: '',
                        dimmed: false,
                      })
                    }
                  : undefined
              }
              onScreening={
                page !== 'screening'
                  ? (fromPick) => {
                      // Replace just the viewer. Back lands on the original spread.
                      last.current = null
                      setView(null)
                      present('#/screening', { light: false, fromPick })
                    }
                  : undefined
              }
              onIndex={(index) => {
                last.current = { list: view.list, index, fromTray: view.fromTray }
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
