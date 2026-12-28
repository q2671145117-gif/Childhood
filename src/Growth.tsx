import { Proof } from './Proof'
import { useMemo, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import { ArrowUpRight, BookOpen, ScrollText, Search } from 'lucide-react'
import type { GalleryProps, Person, Photo } from './types'
import { growthBooks, type BookGroup } from './cloud/catalog'
import { sceneStyle, Presentation, Scenes } from './scene'
import { dateCover, formatted } from './days'
import { Back, Empty, More, groupByDay, preview, useView } from './archiveTools'
import { GrowthReel, Sprout } from './GrowthReel'
import Album, { BookLight } from './Album'
type Props = GalleryProps & { selection: string }
const childRoute = (id: string) => '#/growth/' + encodeURIComponent(id)
type JournalInfo = Pick<Person, 'name' | 'wish' | 'letter' | 'entries'>
function summary(person: JournalInfo, photos: Photo[]) {
  if (photos.length) return photos.length + ' 张照片'
  return person.entries?.length ? person.entries.length + ' 则手记' : '成长寄语'
}

function bookYears(person: JournalInfo, photos: Photo[]) {
  return [...new Set([...photos, ...(person.entries ?? [])].map((p) => p.date.slice(0, 4)))].sort()
}

function Book({ person, photos }: BookGroup) {
  const years = bookYears(person, photos)
  const first = years[0]
  const last = years.at(-1)
  const portraits = [...photos].reverse().filter((p) => p.category === 'teacher')
  const cover =
    photos.find((p) => p.id === person.coverId) ??
    portraits.find((p) => p.height > p.width) ??
    portraits[0] ??
    photos.at(-1)
  const inside = photos.find((p) => p !== cover)
  return (
    <a className="ar-book" href={childRoute(person.id)}>
      <span className="ar-binding" aria-hidden>
        <span className="ar-paper">
          {inside && <Proof photo={inside} loading="lazy" src={inside.thumb} alt="" />}
        </span>
        <span className="ar-cover">
          {cover ? (
            <img loading="lazy" {...preview(cover, '(max-width: 740px) 42vw, 24vw')} alt="" />
          ) : (
            <span className="ar-book-title">{person.entries?.length ? '手记' : '寄语'}</span>
          )}
        </span>
      </span>
      <span className="ar-book-title">{person.name}</span>
      <span className="ar-years">
        {first && (first === last ? first : first + ' — ' + last) + '　/　'}
        {photos.length ? photos.length + ' 张' : summary(person, photos)}
      </span>
    </a>
  )
}

function Shelf({ groups }: { groups: Map<string, BookGroup> }) {
  const present = useContext(Presentation)
  const { limit, more, filter, select } = useView(24)
  const books = [...groups.values()].filter(({ person }) =>
    person.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <section
      className="ar ar-shelf"
      onClick={(e) => {
        const link = (e.target as HTMLElement).closest('a[href^="#/growth/"]') as HTMLAnchorElement | null
        if (!link || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        present(link.hash, { bookShelf: true }, true)
      }}
    >
      <BookLight />
      <div className="ar-bar">
        <div>
          <p className="ar-kicker">Growing up</p>
          <h1>
            成长小册
            <Sprout />
          </h1>
        </div>
        <div className="shelf-index">
          <a href="#/growth/all/album">
            <BookOpen size={18} strokeWidth={1.36} />
            时光合辑
          </a>
          <label className="ar-search">
            <Search size={18} />
            <input
              aria-label="查找小朋友"
              placeholder="查找小朋友"
              type="search"
              value={filter}
              onChange={(e) => select(e.target.value)}
            />
          </label>
        </div>
      </div>
      <div className="ar-books">
        {books.slice(0, limit).map((book) => (
          <Book key={book.person.id} {...book} />
        ))}
      </div>
      {!books.length && <p className="ar-missing">没有找到这本小册。</p>}
      {books.length > limit && <More load={more} />}
    </section>
  )
}

function Journal({
  photos,
  open,
  person,
  base,
  shared = false,
  shelf = true,
  roll,
}: GalleryProps & {
  person: JournalInfo
  base: string
  shared?: boolean
  shelf?: boolean
  roll: boolean
}) {
  const { filter, select, limit, more, start = 0, earlier } = useView(16)
  const pagesRef = useRef<HTMLDivElement>(null)
  const present = useContext(Presentation)
  // Enter a long roll at the same leaf without mounting every preceding photo.
  // Normal history restoration owns Back, reloading and closing the viewer.
  useLayoutEffect(() => {
    const anchor = history.state?.rollAnchor
    if (!roll || !Number.isInteger(anchor)) return
    const id = requestAnimationFrame(() => {
      const el = pagesRef.current?.querySelector<HTMLElement>('[data-leaf="' + anchor + '"]')
      if (!el) return
      el.scrollIntoView({ block: 'start', behavior: 'instant' })
      history.replaceState({ ...history.state, rollAnchor: undefined }, '')
    })
    return () => cancelAnimationFrame(id)
  }, [roll])
  const notes = person.entries ?? []
  const years = bookYears(person, photos)
  const active = years.includes(filter) ? filter : ''
  const moments = active ? photos.filter((p) => p.date.startsWith(active)) : photos
  // Written entries have their own dates; only photo indices belong in the viewer.
  const pages = [
    ...moments.map((photo, index) => ({ date: photo.date, photo, index })),
    ...notes.filter((n) => n.date.startsWith(active)).map((note, index) => ({ ...note, index })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  const photoRoll = shared ? '#/growth/all/diary' : base + '/journal'
  const finalPage = !active && (person.letter || person.wish)
  const all = finalPage ? [...pages, { date: '', heading: person.wish, text: person.letter || '' }] : pages
  // Existing leaves stay legible when returning from a photograph, moving
  // backwards or switching from a spread partway through a long journal.
  useEffect(() => {
    const column = pagesRef.current
    if (!column || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const leaf = entry.target
        const arriving = entry.boundingClientRect.top > innerHeight * 0.56 && !leaf.matches(':focus-within')
        leaf.setAttribute('data-arrived', arriving ? 'print' : 'read')
        observer.unobserve(leaf)
      }
    })
    column.querySelectorAll('[data-leaf]:not([data-arrived])').forEach((leaf) => observer.observe(leaf))
    return () => observer.disconnect()
  }, [roll, start, limit, active, all.length])
  function setYear(value: string) {
    history.replaceState({ ...history.state, bookPosition: 0 }, '')
    select(value)
    window.scrollTo(0, 0)
  }
  function viewAt(hash: string, page: number) {
    const first = page > 24 ? page - 6 : 0
    return {
      bookPosition: page,
      rollAnchor: roll || !page ? undefined : page,
      archiveView: { hash, filter: active, start: first, limit: Math.max(16, page + 12) },
    }
  }
  const modes = (
    <Scenes
      choices={[
        { path: base, icon: BookOpen, label: '翻阅' },
        { path: photoRoll, icon: ScrollText, label: '长卷' },
      ]}
      active={roll ? photoRoll : base}
      label="小册浏览方式"
      state={(hash) => {
        let page = history.state?.bookPosition ?? 0
        if (roll && pagesRef.current) {
          const middle = innerHeight * 0.5
          let near = Infinity
          for (const leaf of pagesRef.current.querySelectorAll<HTMLElement>('[data-leaf]')) {
            const { top, bottom } = leaf.getBoundingClientRect()
            // Retain the current leaf at the very end of a short roll,
            // where the last print cannot scroll as high as the centre.
            if (
              Number(leaf.dataset.leaf) === history.state?.bookPosition &&
              top <= innerHeight * 0.63 &&
              bottom >= innerHeight * 0.37
            ) {
              page = Number(leaf.dataset.leaf)
              break
            }
            const gap = Math.max(0, top - middle, middle - bottom)
            if (gap < near) {
              near = gap
              page = Number(leaf.dataset.leaf)
            }
          }
        }
        return viewAt(hash, page)
      }}
    />
  )
  const projector = (
    <GrowthReel
      key={active}
      name={person.name}
      pages={pages}
      photos={moments}
      open={open}
      wish={!active ? person.wish : undefined}
      letter={!active ? person.letter : undefined}
    />
  )
  if (!roll && all.length)
    return (
      <Album
        name={person.name}
        pages={all}
        shared={shared}
        back={shelf && <Back compact />}
        years={years}
        year={active}
        select={setYear}
        modes={modes}
        read={(n) => present(photoRoll, { ...viewAt(photoRoll, n), rollAnchor: n }, true)}
        projector={projector}
        photos={moments}
        open={open}
      />
    )
  return (
    <section className="ar ar-journal">
      <div className="ar-split">
        <aside className="ar-side">
          {shelf && <Back />}
          <div className="ar-journal-heading">
            <div>
              <h1>{person.name}</h1>
              <p className="ar-total">{shared ? photos.length + ' 个拍摄日' : summary(person, photos)}</p>
            </div>
            {projector}
          </div>
          {modes}
          {years.length > 1 && (
            <div className="ar-chapters" aria-label="成长年份">
              {['', ...years].map((year) => (
                <button key={year} aria-pressed={active === year} onClick={() => setYear(year)}>
                  {year || '全部'}
                </button>
              ))}
            </div>
          )}
        </aside>
        <div
          className="ar-pages"
          ref={pagesRef}
          key={active}
          onFocusCapture={(e) => {
            const leaf = e.target.closest<HTMLElement>('[data-leaf]')
            if (leaf) leaf.dataset.arrived = 'read'
          }}
        >
          {start > 0 && (
            <button className="ar-more" onClick={earlier}>
              更早的记录
            </button>
          )}
          {pages.slice(start, limit).map((page, i) => {
            if ('text' in page)
              return (
                <article data-leaf={i + start} key={'note-' + page.index}>
                  <time dateTime={page.date}>{formatted(page.date)}</time>
                  <p>{page.text}</p>
                </article>
              )
            const p = page.photo
            return (
              <article data-leaf={i + start} key={'photo-' + p.id}>
                <button
                  style={sceneStyle({ '--page-aspect': p.width / p.height })}
                  onClick={() => open(moments, page.index)}
                  aria-label={'查看原幅，' + p.title}
                >
                  <img
                    data-print-source={p.id}
                    loading="lazy"
                    {...preview(p, '(max-width: 740px) 88vw, 56vw')}
                    alt={p.title}
                    width={p.width}
                    height={p.height}
                  />
                </button>
                <a className="ar-shoot-day" href={'#/dates/' + p.date} aria-label={'查看拍摄日 ' + p.date}>
                  <time dateTime={p.date}>{formatted(p.date)}</time>
                  <ArrowUpRight size={15} aria-hidden />
                </a>
                <h2>{p.title}</h2>
                {p.caption && <p>{p.caption}</p>}
              </article>
            )
          })}
          {pages.length > limit ? (
            <More load={more} />
          ) : (
            !active &&
            (person.wish || person.letter) && (
              <article data-leaf={pages.length}>
                {person.wish && <h2>{person.wish}</h2>}
                {person.letter && <p>{person.letter}</p>}
              </article>
            )
          )}
        </div>
      </div>
    </section>
  )
}

// The shared book has only one published cover per day. It does not create
// an identity or imply that different photographs show the same subject.
function SharedJournal({ photos, open, roll, shelf }: GalleryProps & { roll: boolean; shelf: boolean }) {
  const days = groupByDay(photos.filter((p) => (!p.cloud || p.published) && !p.deleted && !p.homeOnly))
  const prints = Array.from(days.values(), dateCover).sort((a, b) => a.date.localeCompare(b.date))
  if (!prints.length) return <Empty />
  return (
    <Journal
      person={{ name: '时光合辑' }}
      base={shelf ? '#/growth/all/album' : '#/growth'}
      shared
      photos={prints}
      open={open}
      roll={roll}
      shelf={shelf}
    />
  )
}

export default function Growth({
  photos,
  open,
  selection,
  people,
  reading,
}: Props & { people?: Person[]; reading?: string }) {
  const groups = useMemo(() => growthBooks(photos, people), [photos, people])
  if (!selection && groups.size) return <Shelf groups={groups} />
  if (!selection || (selection === 'all' && ['album', 'diary'].includes(reading || '')))
    return <SharedJournal photos={photos} open={open} shelf={!!groups.size} roll={reading === 'diary'} />
  const group = groups.get(selection)
  return group ? (
    <Journal
      key={selection}
      {...group}
      base={childRoute(selection)}
      open={open}
      roll={reading === 'journal'}
    />
  ) : (
    <Empty detail />
  )
}
