import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { parse } from 'exifr'
import {
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Images,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import { save, useLibrary, type Upload } from './store'
import type { Photo, Settings } from './types'
import './admin.css'

const categories = { teacher: '我的镜头', kids: '小小摄影师' }
const pageSize = 30
type Commit = (change: Parameters<typeof save>[0], message: string) => void
type FormProps = { busy: boolean; commit: Commit; error: string; close: () => void }

function Sheet({
  title,
  close,
  busy,
  children,
  compact = false,
}: {
  title: string
  close: () => void
  busy: boolean
  children: ReactNode
  compact?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={compact ? 'adm-compact' : ''}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭" disabled={busy} onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}

function Actions({
  busy,
  error,
  close,
  label = '保存修改',
  disabled = false,
}: FormProps & { label?: string; disabled?: boolean }) {
  return (
    <footer>
      {error && <span role="alert">{error}</span>}
      <button type="button" className="adm-btn" onClick={close} disabled={busy}>
        取消
      </button>
      <button type="submit" className="adm-btn adm-primary" disabled={busy || disabled}>
        {busy && <LoaderCircle className="adm-spinner" />}
        {label}
      </button>
    </footer>
  )
}

function Classification({
  category,
  setCategory,
  child,
  setChild,
  multiple = false,
}: {
  category: string
  setCategory: (value: string) => void
  child: string | null
  setChild: (value: string | null) => void
  multiple?: boolean
}) {
  return (
    <div className="adm-pair">
      <label>
        摄影分类
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {multiple && <option value="">保留原分类</option>}
          <option value="teacher">{categories.teacher}</option>
          <option value="kids">{categories.kids}</option>
        </select>
      </label>
      <div>
        {multiple ? (
          <label className="adm-inline">
            <input
              type="checkbox"
              checked={child !== null}
              onChange={(e) => setChild(e.target.checked ? '' : null)}
            />
            更改成长小册
          </label>
        ) : (
          <label htmlFor="adm-child">成长小册</label>
        )}
        <input
          id="adm-child"
          list="adm-children"
          placeholder={child !== null ? '选择或输入化名，留空不归档' : '保留原小册'}
          disabled={child === null}
          maxLength={20}
          value={child ?? ''}
          onChange={(e) => setChild(e.target.value)}
        />
      </div>
    </div>
  )
}

function PhotoEditor({ items, ...form }: FormProps & { items: Photo[] }) {
  const one = items.length === 1 ? items[0] : null
  const [title, setTitle] = useState(one?.title ?? '')
  const [caption, setCaption] = useState(one?.caption ?? '')
  const [category, setCategory] = useState<string>(one?.category ?? '')
  const [child, setChild] = useState<string | null>(one?.child ?? null)
  const [date, setDate] = useState(one?.date ?? '')
  return (
    <Sheet title={one ? '编辑照片' : '批量移动 · ' + items.length + ' 张'} {...form}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const patch = {
            ...(category ? { category: category as Photo['category'] } : {}),
            ...(date ? { date } : {}),
            ...(child !== null ? { child: child.trim() } : {}),
            ...(one ? { title: title.trim(), caption: caption.trim() } : {}),
          }
          form.commit({ ids: items.map((p) => p.id), patch }, '已保存 ' + items.length + ' 张照片')
        }}
      >
        <div className="adm-body adm-editor">
          {one ? (
            <div className="adm-preview">
              <img src={one.src} alt={one.title} />
              <span>
                {one.width} × {one.height}
              </span>
            </div>
          ) : (
            <div className="adm-stack">
              {items.map((p) => (
                <img key={p.id} src={p.thumb} alt={p.title} loading="lazy" />
              ))}
            </div>
          )}
          <div className="adm-fields">
            {one && (
              <label>
                照片标题
                <input required maxLength={50} value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
            )}
            <Classification {...{ category, setCategory, child, setChild }} multiple={!one} />
            <label>
              拍摄日期{!one && ' · 留空保留原日期'}
              <input
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                required={!!one}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            {one && (
              <label>
                照片说明
                <textarea
                  rows={4}
                  maxLength={600}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </label>
            )}
          </div>
        </div>
        <Actions {...form} disabled={one ? !title.trim() : !date && !category && child === null} />
      </form>
    </Sheet>
  )
}

async function prepare(file: File): Promise<Upload> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('不支持的格式')
  const url = URL.createObjectURL(file)
  const img = new Image()
  try {
    img.src = url
    await img.decode()
    const width = img.naturalWidth,
      height = img.naturalHeight
    const ratio = Math.min(1, 720 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * ratio))
    canvas.height = Math.max(1, Math.round(height * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const thumb = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('无法生成缩略图'))),
        'image/webp',
        0.84,
      ),
    )
    const info = await parse(file, { pick: ['DateTimeOriginal', 'CreateDate'], reviveValues: false }).catch(
      () => undefined,
    )
    const match = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(String(info?.DateTimeOriginal ?? info?.CreateDate))
    // Keep the local camera date, including photographs taken around midnight.
    const shot = match?.slice(1).join('-')
    const time = shot && Date.parse(shot)
    const date =
      typeof time === 'number' &&
      Number.isFinite(time) &&
      !shot?.startsWith('0000') &&
      new Date(time).toISOString().slice(0, 10) === shot
        ? shot
        : ''
    return {
      id: 'local-' + crypto.getRandomValues(new Uint32Array(4)).join('-'),
      src: file,
      thumb,
      width,
      height,
      date,
      title:
        file.name
          .replace(/\.[^.]+$/, '')
          .trim()
          .slice(0, 50) || '无题',
      category: 'teacher',
      caption: '',
      child: '',
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Pending = Upload & { preview: string }
function UploadPhotos(form: FormProps) {
  const input = useRef<HTMLInputElement>(null)
  const previews = useRef(new Set<string>())
  const [files, setFiles] = useState<Pending[]>([])
  const [category, setCategory] = useState('teacher')
  const [child, setChild] = useState<string | null>('')
  const [date, setDate] = useState('')
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const busy = form.busy || !!progress
  const missing = files.filter((f) => !f.date).length

  useEffect(() => {
    const urls = previews.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  async function read(selected: File[]) {
    if (busy) return
    const errors: string[] = []
    for (let i = 0; i < selected.length; i++) {
      setProgress('读取照片 ' + (i + 1) + ' / ' + selected.length)
      try {
        const item = await prepare(selected[i])
        const preview = URL.createObjectURL(item.thumb)
        previews.current.add(preview)
        setFiles((old) => [...old, { ...item, preview }])
      } catch {
        errors.push(selected[i].name)
      }
    }
    setProgress('')
    setFailed(errors)
  }

  return (
    <Sheet title="批量上传" {...form} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!files.length || busy || (missing && !date)) return
          const uploads = files.map(({ preview, ...f }) => ({
            ...f,
            date: f.date || date,
            child: child?.trim() ?? '',
            category: category as Photo['category'],
          }))
          form.commit({ uploads }, '已在本机保存 ' + uploads.length + ' 张照片')
        }}
      >
        <div className="adm-body adm-fields">
          <input
            ref={input}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => {
              void read(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className={'adm-drop' + (dragging ? ' over' : '')}
            disabled={busy}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void read(Array.from(e.dataTransfer.files))
            }}
          >
            {progress ? (
              <>
                <LoaderCircle className="adm-spinner" />
                {progress}
              </>
            ) : (
              <>
                <ImagePlus />
                {files.length ? '继续添加照片' : '点击选择或拖入多张照片'}
                <small>JPG / PNG / WebP · 仅保存在本机，请使用示例素材</small>
              </>
            )}
          </button>
          {failed.length > 0 && <span role="alert">以下文件无法读取，已跳过：{failed.join('、')}</span>}
          <Classification {...{ category, setCategory, child, setChild }} />
          {files.length > 0 && (
            <>
              <div className="adm-between">
                <span>共 {files.length} 张 · 优先使用照片内的拍摄日期</span>
                {missing > 0 && (
                  <label>
                    为缺日期的 {missing} 张指定日期
                    <input
                      type="date"
                      min="0001-01-01"
                      max="9999-12-31"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                )}
              </div>
              <div>
                {files.map((f) => (
                  <div key={f.id} className="adm-file">
                    <img alt="" src={f.preview} loading="lazy" />
                    <span>{f.title}</span>
                    <input
                      type="date"
                      min="0001-01-01"
                      max="9999-12-31"
                      aria-label={f.title + ' 的拍摄日期'}
                      value={f.date || date}
                      onChange={(e) =>
                        setFiles(
                          files.map((item) => (item.id === f.id ? { ...f, date: e.target.value } : item)),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label={'移除 ' + f.title}
                      disabled={busy}
                      onClick={() => {
                        URL.revokeObjectURL(f.preview)
                        previews.current.delete(f.preview)
                        setFiles(files.filter((item) => f.id !== item.id))
                      }}
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <Actions
          {...form}
          busy={busy}
          disabled={!files.length}
          label={'保存到照片库' + (files.length ? ' · ' + files.length : '')}
        />
      </form>
    </Sheet>
  )
}

function Catalogue({
  photos,
  checked,
  onCheck,
  onOpen,
  selecting = false,
}: {
  photos: Photo[]
  checked: string[]
  onCheck: (ids: string[]) => void
  onOpen: (p: Photo) => void
  selecting?: boolean
}) {
  const [q, setQ] = useState('')
  const [date, setDate] = useState('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    return photos
      .filter(
        (p) =>
          (!category || p.category === category) &&
          (!date || date === p.date) &&
          (!term || [p.title, p.caption, p.child, p.date].join(' ').toLowerCase().includes(term)),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [photos, category, date, q])
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  const shown = results.slice(current * pageSize, (current + 1) * pageSize)
  function go(next: number) {
    setPage(next)
    onCheck([])
    top.current?.scrollIntoView({ block: 'nearest' })
  }
  const pager = pages > 1 && (
    <div className="adm-pages">
      <button type="button" aria-label="上一页" disabled={!current} onClick={() => go(current - 1)}>
        <ChevronLeft />
      </button>
      {current + 1} / {pages}
      <button
        type="button"
        aria-label="下一页"
        disabled={current + 1 === pages}
        onClick={() => go(current + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
  return (
    <>
      <div className="adm-controls" ref={top}>
        <div className="adm-search">
          <Search />
          <input
            type="search"
            placeholder="搜索标题、化名或说明"
            aria-label="搜索照片"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              go(0)
            }}
          />
        </div>
        <select
          aria-label="筛选分类"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            go(0)
          }}
        >
          <option value="">全部分类</option>
          <option value="teacher">我的镜头</option>
          <option value="kids">小小摄影师</option>
        </select>
        <input
          aria-label="筛选拍摄日期"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            go(0)
          }}
        />
        {(date || q || category) && (
          <button
            type="button"
            onClick={() => {
              setDate('')
              setQ('')
              setCategory('')
              go(0)
            }}
          >
            清除筛选
          </button>
        )}
      </div>
      <div className="adm-between adm-count">
        {!selecting && shown.length > 0 && (
          <label className="adm-inline">
            <input
              type="checkbox"
              checked={checked.length === shown.length}
              onChange={(e) => onCheck(e.target.checked ? shown.map((p) => p.id) : [])}
            />
            全选本页
          </label>
        )}
        <span>共 {results.length} 张</span>
        {pager}
      </div>
      <div className="adm-grid">
        {shown.map((p) => (
          <div className={'adm-item' + (checked.includes(p.id) ? ' chosen' : '')} key={p.id}>
            <button
              type="button"
              aria-label={(selecting ? '选择' : p.deleted ? '恢复' : '编辑') + ' ' + p.title}
              onClick={() => onOpen(p)}
            >
              <img src={p.thumb} loading="lazy" alt={p.title} />
              <strong>{p.title}</strong>
              <small>
                <time dateTime={p.date}>{p.date.replaceAll('-', '.')}</time>
                {categories[p.category]}
                {p.child && ' · ' + p.child}
              </small>
            </button>
            {!selecting && (
              <label>
                <input
                  aria-label={'选中 ' + p.title}
                  type="checkbox"
                  checked={checked.includes(p.id)}
                  onChange={(e) =>
                    onCheck(e.target.checked ? [...checked, p.id] : checked.filter((id) => id !== p.id))
                  }
                />
              </label>
            )}
          </div>
        ))}
      </div>
      {pager}
      {!shown.length && (
        <div className="adm-empty">
          <Images />
          {photos.length ? '没有符合条件的照片' : '这里还没有照片'}
        </div>
      )}
    </>
  )
}

function SiteEditor({ photos, settings, ...form }: FormProps & { photos: Photo[]; settings: Settings }) {
  const [covers, setCovers] = useState(settings.covers)
  const [intro, setIntro] = useState(settings.intro)
  const [letter, setLetter] = useState(settings.letter)
  const [select, setSelect] = useState<number | null>(null)
  const choices = photos.filter((p) => !covers.includes(p.id))
  function move(index: number, target: number) {
    const ordered = [...covers]
    ordered.splice(target, 0, ordered.splice(index, 1)[0])
    setCovers(ordered)
  }
  if (select !== null)
    return (
      <Sheet title="选择封面" close={() => setSelect(null)} busy={false}>
        <div className="adm-body">
          <Catalogue
            photos={choices}
            checked={[]}
            onCheck={() => {}}
            selecting
            onOpen={(p) => {
              const next = [...covers]
              next[select] = p.id
              setCovers(next)
              setSelect(null)
            }}
          />
        </div>
        <footer>
          <button type="button" className="adm-btn" onClick={() => setSelect(null)}>
            返回编辑
          </button>
        </footer>
      </Sheet>
    )
  return (
    <Sheet title="封面与文案" {...form}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          form.commit(
            { settings: { covers, intro: intro.trim(), letter: letter.trim() } },
            '封面与文案已更新',
          )
        }}
      >
        <div className="adm-body adm-fields">
          <div className="adm-between">
            <b>首页封面 · {covers.length} 张</b>
            <button
              type="button"
              className="adm-btn"
              disabled={!choices.length}
              onClick={() => setSelect(covers.length)}
            >
              <Plus />
              添加封面
            </button>
          </div>
          <div className="adm-covers">
            {covers.map((id, i) => {
              const p = photos.find((photo) => photo.id === id)
              return (
                p && (
                  <div key={id}>
                    <img src={p.thumb} alt={p.title} />
                    <div className="adm-between">
                      <button
                        type="button"
                        disabled={i === 0}
                        aria-label={'前移 ' + p.title}
                        onClick={() => move(i, i - 1)}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        type="button"
                        disabled={i === covers.length - 1}
                        aria-label={'后移 ' + p.title}
                        onClick={() => move(i, i + 1)}
                      >
                        <ChevronRight />
                      </button>
                      <button type="button" disabled={!choices.length} onClick={() => setSelect(i)}>
                        更换
                      </button>
                      <button
                        type="button"
                        disabled={covers.length <= 1}
                        aria-label={'移除封面 ' + p.title}
                        onClick={() => setCovers(covers.filter((v) => v !== id))}
                      >
                        <X />
                      </button>
                    </div>
                  </div>
                )
              )
            })}
          </div>
          <label>
            简介
            <textarea value={intro} rows={3} onChange={(e) => setIntro(e.target.value)} />
          </label>
          <label>
            写给未来
            <textarea value={letter} rows={9} onChange={(e) => setLetter(e.target.value)} />
          </label>
        </div>
        <Actions {...form} />
      </form>
    </Sheet>
  )
}

type Modal = 'upload' | 'edit' | 'trash' | 'restore' | 'site' | 'reset'
export default function Admin() {
  const { photos, trash, settings, ready, writable } = useLibrary()
  const [bin, setBin] = useState(false)
  const [checked, setChecked] = useState<string[]>([])
  const [modal, setModal] = useState<Modal | null>(null)
  const [focus, setFocus] = useState<Photo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const list = bin ? trash : photos
  const names = useMemo(() => Array.from(new Set(photos.map((p) => p.child).filter(Boolean))), [photos])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  function show(type: Modal, items: Photo[] = []) {
    if (!writable) return
    setFocus(items)
    setError('')
    setModal(type)
  }
  const commit: Commit = async (change, message) => {
    setBusy(true)
    setError('')
    try {
      await save(change)
      setNotice(message)
      setModal(null)
      setChecked([])
      if ('uploads' in change || 'reset' in change) setBin(false)
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? '本地空间不足，请释放空间后重试。'
          : '未能保存，请检查本地存储权限和空间。',
      )
    } finally {
      setBusy(false)
    }
  }
  const form = { busy, commit, error, close: () => setModal(null) }
  const selected = checked.length ? list.filter((p) => checked.includes(p.id)) : []
  const confirmations = {
    trash: ['移入回收站', '这些照片将暂时从展厅和相册隐藏，可随时恢复。'],
    restore: ['恢复照片', '照片将回到原来的分类、日期和成长小册。'],
    reset: [
      '重置演示',
      '本浏览器中所有上传的照片和编辑记录都将永久清除，恢复到初始示例内容。此操作无法撤销。',
    ],
  }

  return (
    <div className="admin">
      <div className="adm-shell">
        <div className="adm-between adm-top">
          <a href="#/">
            <ArrowLeft />
            返回网站
          </a>
          <button className="adm-text" disabled={!writable} onClick={() => show('reset')}>
            <RotateCcw />
            重置演示
          </button>
        </div>
        <div className="adm-between adm-heading">
          <h1>照片管理</h1>
          <button className="adm-btn adm-primary" disabled={!writable} onClick={() => show('upload')}>
            <ArrowUpFromLine />
            批量上传
          </button>
        </div>
        <p className="adm-note">
          {ready && !writable
            ? '本地存储不可用，暂时只能浏览。请允许浏览器使用本地存储。'
            : '本机演示 · 照片和修改仅保存在当前浏览器，清除网站数据后会丢失。请勿上传真实儿童资料。'}
        </p>
        <div className="adm-tabs">
          <button
            aria-pressed={!bin}
            onClick={() => {
              setBin(false)
              setChecked([])
            }}
          >
            <Images />
            照片库 <span>{photos.length}</span>
          </button>
          <button
            aria-pressed={bin}
            onClick={() => {
              setBin(true)
              setChecked([])
            }}
          >
            <Trash2 />
            回收站 <span>{trash.length}</span>
          </button>
          <button disabled={!writable} onClick={() => show('site')}>
            <Settings2 />
            封面与文案
          </button>
        </div>
        {ready && (
          <Catalogue
            key={String(bin)}
            photos={list}
            checked={checked}
            onCheck={setChecked}
            onOpen={(p) => show(bin ? 'restore' : 'edit', [p])}
          />
        )}
        {!!selected.length && (
          <div className="adm-bulk">
            <button aria-label="取消选择" onClick={() => setChecked([])}>
              <X />
            </button>
            <span>已选 {selected.length} 张</span>
            {!bin && (
              <button onClick={() => show('edit', selected)}>
                <Pencil />
                {selected.length === 1 ? '编辑' : '批量移动'}
              </button>
            )}
            <button onClick={() => show(bin ? 'restore' : 'trash', selected)}>
              {bin ? (
                <>
                  <RotateCcw />
                  恢复
                </>
              ) : (
                <>
                  <Trash2 />
                  移入回收站
                </>
              )}
            </button>
          </div>
        )}
        {notice && (
          <div role="status">
            <Check />
            {notice}
          </div>
        )}
        <datalist id="adm-children">
          {names.map((name) => (
            <option value={name} key={name} />
          ))}
        </datalist>
      </div>
      {modal === 'edit' && <PhotoEditor {...form} items={focus} />}
      {modal === 'upload' && <UploadPhotos {...form} />}
      {modal === 'site' && <SiteEditor {...form} {...{ photos, settings }} />}
      {(modal === 'trash' || modal === 'restore' || modal === 'reset') && (
        <Sheet {...form} compact title={confirmations[modal][0]}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (modal === 'reset') commit({ reset: true }, '已恢复初始示例')
              else
                commit(
                  { ids: focus.map((p) => p.id), patch: { deleted: modal === 'trash' } },
                  focus.length + ' 张照片已' + (modal === 'trash' ? '移入回收站' : '恢复'),
                )
            }}
          >
            <div className="adm-body adm-fields">
              {!!focus.length && (
                <div className="adm-stack">
                  {focus.map((p) => (
                    <img key={p.id} src={p.thumb} alt={p.title} />
                  ))}
                </div>
              )}
              <p>{confirmations[modal][1]}</p>
            </div>
            <Actions
              {...form}
              label={modal === 'reset' ? '确认重置' : confirmations[modal][0] + ' · ' + focus.length}
            />
          </form>
        </Sheet>
      )}
    </div>
  )
}
