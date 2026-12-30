import { deadline } from './network'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
  PanelsTopLeft,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import { refreshAdmin, save, signOut, useAdminLibrary as useLibrary } from './store'
import type { DraftOrigin, Person, Photo, Settings, TrashReview, Upload, UploadReport } from './types'
import AdminImage from './AdminImage'
import { previewQueue, readPicture, UploadPreview } from './UploadPreview'
import { uploadRun, UploadProgress, UploadHelp } from './UploadProgress'
import { useTrial } from './coverTrial/useTrial'
import Transfer from './Transfer'
import FilmStudio from './FilmStudio'
import './admin.css'
import './cloudMove.css'

const categories = { teacher: '我的镜头', kids: '小小摄影师' }
const pageSize = 30
type Commit = (
  change: Parameters<typeof save>[0],
  message: string,
  keepOpen?: (result: Awaited<ReturnType<typeof save>>) => boolean,
) => Promise<void>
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
  children,
}: FormProps & { label?: string; disabled?: boolean; children?: ReactNode }) {
  return (
    <footer>
      {error && <span role="alert">{error}</span>}
      {children}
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

function LocalClassification({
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

type Roles = Pick<Photo, 'photographerId' | 'photographerLabel' | 'subjectIds' | 'creatorId'>

function memberLabel(person: Person, people: Person[]) {
  const namesakes = people.filter((p) => p.name === person.name)
  const index = namesakes.length > 1 ? ' · 同名 ' + (namesakes.findIndex((p) => p.id === person.id) + 1) : ''
  return person.name + index + (person.published ? '' : '（私密）')
}

function CloudRoles({
  category,
  setCategory,
  roles,
  setRoles,
  one,
  multiple = false,
  newName,
  setNewName,
}: {
  category: string
  setCategory: (category: string) => void
  roles: Roles
  setRoles: (roles: Roles) => void
  one?: Photo | null
  multiple?: boolean
  newName?: string | null
  setNewName?: (name: string | null) => void
}) {
  const { people } = useLibrary()
  const adding = newName != null
  const same = one?.category === category
  const subjects = roles.subjectIds ?? one?.subjectIds ?? []
  const options = people.map((p) => (
    <option key={p.id} value={p.id}>
      {memberLabel(p, people)}
    </option>
  ))
  const newField = setNewName && (
    <label>
      {category === 'kids' ? '新摄影者' : '新出镜人物'} · 仅保存私密昵称
      <input
        id="adm-child"
        value={newName ?? ''}
        required
        maxLength={20}
        onChange={(e) => setNewName(e.target.value)}
        placeholder="填写化名"
      />
      {newName && people.some((p) => p.name === newName.trim()) && (
        <span role="alert">已有同名档案，请直接选择已有昵称或改用其他化名。</span>
      )}
    </label>
  )
  return (
    <>
      <div className="adm-pair">
        <label>
          摄影分类
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setNewName?.(null)
              const { photographerId, photographerLabel, ...other } = roles
              setRoles(other)
            }}
          >
            {multiple && <option value="">保留原分类</option>}
            <option value="teacher">{categories.teacher}</option>
            <option value="kids">{categories.kids}</option>
          </select>
        </label>
        {category === 'teacher' && (
          <label>
            摄影者署名
            <input
              value={roles.photographerLabel ?? (same ? one?.photographerLabel : '') ?? ''}
              maxLength={50}
              placeholder={multiple ? '不改已有署名' : '老师 · 可留空'}
              onChange={(e) => setRoles({ ...roles, photographerLabel: e.target.value })}
            />
          </label>
        )}
        {category === 'kids' && (
          <label>
            小小摄影师
            <select
              value={
                adding
                  ? ':new'
                  : (roles.photographerId ?? ((same && one?.photographerId) || (multiple ? ':keep' : '')))
              }
              onChange={(e) => {
                const id = e.target.value
                setNewName?.(id === ':new' ? '' : null)
                const { photographerId, ...other } = roles
                setRoles(id.startsWith(':') ? other : { ...other, photographerId: id })
              }}
            >
              {multiple && <option value=":keep">保留已有摄影者</option>}
              <option value="">不署名</option>
              {options}
              {setNewName && <option value=":new">＋ 输入新昵称</option>}
            </select>
          </label>
        )}
      </div>
      {adding && category === 'kids' && newField}
      <details className="adm-roles">
        <summary>
          出镜人物与作品创作者{subjects.length > 0 && ' · 已选 ' + subjects.length + ' 人出镜'}
        </summary>
        <div className="adm-fields">
          {multiple && (
            <label className="adm-inline">
              <input
                type="checkbox"
                checked={roles.subjectIds !== undefined}
                onChange={(e) => {
                  const { subjectIds, ...other } = roles
                  setRoles(e.target.checked ? { ...other, subjectIds: [] } : other)
                }}
              />
              替换全部出镜人物
            </label>
          )}
          {(!multiple || roles.subjectIds !== undefined) && (
            <div>
              <span className="adm-note">出镜人物 · 可多选{multiple ? '，不选则清空' : ''}</span>
              <div className="adm-subjects">
                {people.map((p) => (
                  <label key={p.id} className="adm-inline">
                    <input
                      type="checkbox"
                      checked={subjects.includes(p.id)}
                      disabled={adding && category === 'teacher'}
                      onChange={(e) =>
                        setRoles({
                          ...roles,
                          subjectIds: e.target.checked
                            ? [...subjects, p.id]
                            : subjects.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {memberLabel(p, people)}
                  </label>
                ))}
                {category === 'teacher' && setNewName && !subjects.length && (
                  <label className="adm-inline">
                    <input
                      type="checkbox"
                      checked={adding}
                      onChange={(e) => {
                        setNewName(e.target.checked ? '' : null)
                        const { subjectIds, ...other } = roles
                        setRoles(other)
                      }}
                    />
                    输入新昵称
                  </label>
                )}
              </div>
            </div>
          )}
          {category === 'teacher' && adding && newField}
          <label>
            作品创作者 · 如画作或手工的作者
            <select
              value={roles.creatorId ?? one?.creatorId ?? (multiple ? ':keep' : '')}
              onChange={(e) => {
                const { creatorId, ...other } = roles
                setRoles(e.target.value === ':keep' ? other : { ...other, creatorId: e.target.value })
              }}
            >
              {multiple && <option value=":keep">保留原创作者</option>}
              <option value="">不关联</option>
              {options}
            </select>
          </label>
          <p className="adm-note">不同身份可分别关联成长小册。未公开的昵称仅管理员可见。</p>
        </div>
      </details>
    </>
  )
}

function PhotoEditor({ items, ...form }: FormProps & { items: Photo[] }) {
  const { cloud } = useLibrary()
  const one = items.length === 1 ? items[0] : null
  const [title, setTitle] = useState(one?.title ?? '')
  const [caption, setCaption] = useState(one?.caption ?? '')
  const [category, setCategory] = useState<string>(one?.category ?? '')
  const [child, setChild] = useState<string | null>(one?.child ?? null)
  const [date, setDate] = useState(one?.date ?? '')
  const [roles, setRoles] = useState<Roles>({})
  const patch = {
    ...(category && category !== one?.category ? { category: category as Photo['category'] } : {}),
    ...(date && date !== one?.date ? { date } : {}),
    ...(!cloud && child !== null ? { child: child.trim() } : {}),
    ...(one && title !== one.title ? { title: title.trim() } : {}),
    ...(one && caption !== one.caption ? { caption: caption.trim() } : {}),
    ...roles,
  }
  const live = cloud && items.some((p) => p.published)
  const move = Object.keys(patch).every((key) => key === 'date' || key === 'category')
  return (
    <Sheet title={one ? '编辑照片' : '批量移动 · ' + items.length + ' 张'} {...form}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          form.commit(
            { ids: items.map((p) => p.id), patch },
            live && !move ? '草稿已保存，重新发布后公开' : '已保存 ' + items.length + ' 张照片',
          )
        }}
      >
        <div className="adm-body adm-editor">
          {one ? (
            <div className="adm-preview">
              <AdminImage photo={one} full alt={one.title} />
              <span>
                {one.width} × {one.height}
              </span>
            </div>
          ) : (
            <div className="adm-stack">
              {items.map((p) => (
                <AdminImage key={p.id} photo={p} alt={p.title} loading="lazy" />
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
            {cloud ? (
              <CloudRoles {...{ category, setCategory, roles, setRoles, one }} multiple={!one} />
            ) : (
              <LocalClassification {...{ category, setCategory, child, setChild }} multiple={!one} />
            )}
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
            {live && (
              <p className="adm-note">
                {move
                  ? '单独调整分类或日期，会同步更新新旧网站上的公开照片。'
                  : '文字或身份修改先存入草稿。重新发布前，访客仍会看到原来的版本。'}
              </p>
            )}
          </div>
        </div>
        <Actions {...form} disabled={(!!one && !title.trim()) || !Object.keys(patch).length} />
      </form>
    </Sheet>
  )
}

// The import itself may outlive the studio. Stop waiting for it immediately on
// exit, without attaching any selected files to the pending network request.
function exifReader(signal: AbortSignal) {
  const canceled = new Promise<undefined>((resolve) => {
    signal.addEventListener('abort', () => resolve(undefined), { once: true })
  })
  return Promise.race([import('exifr').catch(() => undefined), canceled])
}

async function prepare(
  file: File,
  signal: AbortSignal,
  reader: ReturnType<typeof exifReader>,
  cloud: boolean,
): Promise<Upload> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('不支持的格式')
  const { thumb, width, height } = await readPicture(file, signal, cloud ? 'measure' : 'local')
  const exif = await reader
  signal.throwIfAborted()
  const info = await exif
    ?.parse(file, { pick: ['DateTimeOriginal', 'CreateDate'], reviveValues: false })
    .catch(() => undefined)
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
}

type Pending = Upload & { ordinal?: number }
const groupSize = 24
function UploadPhotos(form: FormProps) {
  const { cloud, people } = useLibrary()
  const input = useRef<HTMLInputElement>(null)
  const queue = useMemo(previewQueue, [])
  const reading = useRef<AbortController>(null)
  const [files, setFiles] = useState<Pending[]>([])
  // Keep the serial of every attempted row, even if earlier rows left
  // the queue. Appended photos start after the last reserved serial.
  const [lastNumber, setLastNumber] = useState(0)
  const firstNew = files.findIndex((f) => f.ordinal == null)
  const appended = firstNew < 0 ? 0 : files.length - firstNew
  const ordinalAt = (i: number) => files[i].ordinal ?? lastNumber + i - firstNew + 1
  const suffix = (i: number) => ' · ' + String(ordinalAt(i)).padStart(2, '0')
  const [section, setSection] = useState(0)
  const groups = Math.ceil(files.length / groupSize)
  const current = Math.min(section, Math.max(0, groups - 1))
  const start = current * groupSize
  const content = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const jump = useRef(false)
  function turnTo(group: number) {
    jump.current = true
    setSection(group)
  }
  useLayoutEffect(() => {
    if (jump.current && list.current && content.current) {
      const body = content.current
      body.scrollTop +=
        list.current.getBoundingClientRect().top -
        body.getBoundingClientRect().top -
        parseFloat(getComputedStyle(body).paddingTop)
    }
    jump.current = false
  }, [current])
  const [category, setCategory] = useState('teacher')
  const [child, setChild] = useState<string | null>('')
  const [roles, setRoles] = useState<Roles>({})
  const [newName, setNewName] = useState<string | null>(null)
  const [createdName, setCreatedName] = useState('')
  const [result, setResult] = useState<UploadReport>()
  const [run, running] = useState<ReturnType<typeof uploadRun>>()
  const [oneNew, setOneNew] = useState(false)
  // If navigation dismantles this screen, finish only the current photo.
  useEffect(() => () => run?.pause(), [run])
  const issues = useMemo(() => new Map(result?.failed.map((item) => [item.id, item.message])), [result])
  const started = useRef(false)
  const hasQueue = cloud && files.length > 0 && started.current
  const close = () => {
    if (
      !hasQueue ||
      window.confirm(
        '还有 ' +
          files.length +
          ' 张照片待处理。关闭后需要重新选择文件并填写未保存的资料。已保存的照片会保留。确定关闭吗？',
      )
    )
      form.close()
  }
  useEffect(() => {
    if (!hasQueue) return
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [hasQueue])
  useLayoutEffect(() => {
    if (content.current && !run && result) content.current.scrollTop = 0
  }, [result, run])
  const invalidName =
    cloud && newName != null && (!newName.trim() || people.some((p) => p.name === newName.trim()))
  const [date, setDate] = useState('')
  const [progress, setProgress] = useState<{ position: number; total: number }>()
  const [failed, setFailed] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const busy = form.busy || !!progress || !!run
  const missing = files.filter((f) => !f.date).length

  // The successful part of a batch can already have created its private nickname.
  // Retry remaining files with that exact ID instead of creating a second booklet.
  useEffect(() => {
    if (!createdName) return
    const matches = people.filter((p) => p.name === createdName)
    if (
      matches.length === 1 &&
      matches[0].managed &&
      !matches[0].published &&
      newName?.trim() === createdName
    ) {
      const id = matches[0].id
      setRoles((previous) => ({
        ...previous,
        ...(category === 'kids' ? { photographerId: id } : { subjectIds: [id] }),
      }))
      setNewName(null)
    }
    setCreatedName('')
  }, [createdName, people, category, newName])

  useLayoutEffect(() => () => reading.current?.abort(), [])

  async function read(selected: File[]) {
    if (busy || reading.current || !selected.length) return
    reading.current = new AbortController()
    const { signal } = reading.current
    const reader = exifReader(signal)
    // Build the selection off-screen. A cancelled addition must leave the
    // previously edited batch (including its failure receipts) intact.
    const incoming: Upload[] = []
    const errors: string[] = []
    let refresh = 0
    for (let i = 0; i < selected.length; i++) {
      const now = performance.now()
      if (now >= refresh) {
        setProgress({ position: i + 1, total: selected.length })
        refresh = now + 120
      }
      try {
        const item = await prepare(selected[i], signal, reader, cloud)
        if (signal.aborted) return
        incoming.push(cloud ? { ...item, title: '' } : item)
      } catch {
        if (signal.aborted) return
        errors.push(selected[i].name)
      }
    }
    if (incoming.length) {
      if (!files.length) setResult(undefined)
      setFiles((old) => [...old, ...incoming])
    }
    reading.current = null
    setProgress(undefined)
    setFailed(errors)
  }

  function cancelReading() {
    reading.current?.abort()
    reading.current = null
    setProgress(undefined)
  }

  return (
    <Sheet title="批量上传" {...form} close={close} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!files.length || busy || invalidName || (missing && !date)) return
          const uploads = files.map(({ ordinal, ...f }, i) => ({
            ...f,
            date: f.date || date,
            child: (cloud ? newName : child)?.trim() ?? '',
            title: f.title.trim() || (f.date || date) + suffix(i),
            category: category as Photo['category'],
            ...roles,
          }))
          if (!cloud) {
            form.commit({ uploads }, '已在本机保存 ' + uploads.length + ' 张照片')
            return
          }
          started.current = true
          const job = uploadRun(uploads.length, oneNew && files.length > 1)
          setOneNew(false)
          running(job)
          setResult(undefined)
          form
            .commit(
              { uploads, control: job.control, onProgress: job.completed },
              '本轮新增 ' + uploads.length + ' 张私密草稿',
              (report) => {
                if (!report || (!report.failed.length && !report.duplicates.length && !report.queued))
                  return false
                setSection(0)
                setLastNumber(lastNumber + appended)
                setResult(report)
                if (report.saved && newName) setCreatedName(newName.trim())
                const failedIds = new Set(report.failed.map((issue) => issue.id))
                // Keep failed and not-yet-attempted photos, with their original numbering.
                const next = uploads.length - (report.queued ?? 0)
                setFiles(
                  files.flatMap((f, i) => {
                    if (failedIds.has(f.id) || i >= next)
                      return [{ ...f, ordinal: ordinalAt(i), title: uploads[i].title }]
                    return []
                  }),
                )
                return true
              },
            )
            .finally(() => running(undefined))
        }}
      >
        <div className="adm-body adm-fields" ref={content} inert={busy}>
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
            {progress || run ? (
              <>
                <LoaderCircle className="adm-spinner" />
                {progress ? '正在准备预览' : '正在保存私密草稿'}
              </>
            ) : (
              <>
                <ImagePlus />
                {files.length ? '继续添加照片' : '点击选择或拖入多张照片'}
                <small>
                  JPG / PNG / WebP · {cloud ? '自动压缩查重 · 私密草稿' : '仅保存在本机，请使用示例素材'}
                </small>
              </>
            )}
          </button>
          {failed.length > 0 && <span role="alert">已跳过无法读取的文件 {failed.join('、')}</span>}
          {result && (
            <div className="adm-report" data-stopped={result.stopped} aria-live="polite">
              {result.stopped && (
                <strong>
                  {result.stopped === 'service' ? '上传遇到问题，队列已暂停' : '已按你的选择暂停'}
                </strong>
              )}
              <b className="adm-receipts">
                <span>已保存 {result.saved} 张</span>
                <span>重复 {result.duplicates.length} 张</span>
                <span>失败 {result.failed.length} 张</span>
                {!!result.queued && <span>未开始 {result.queued} 张</span>}
              </b>
              {result.duplicates.length > 3 ? (
                <details>
                  <summary>查看重复的照片</summary>
                  {result.duplicates.map((message, i) => (
                    <p key={i}>{message}</p>
                  ))}
                </details>
              ) : (
                result.duplicates.map((message, i) => <p key={i}>{message}</p>)
              )}
              {appended > 0 && (
                <p>
                  上轮结束后又添加了 {appended} 张，当前共待传 {files.length} 张。
                </p>
              )}
              {files.length > 0 &&
                (result.stopped ? (
                  <>
                    {result.stopped === 'service' && <p role="alert">{result.failed.at(-1)?.message}</p>}
                    <p>请保留这个窗口。继续时会先查重，只补缺少的文件。</p>
                    {result.stopped === 'service' && <UploadHelp report={result} />}
                  </>
                ) : (
                  <p role="alert">失败的照片仍在下方，可直接重试。</p>
                ))}
            </div>
          )}
          {cloud && files.length > 1 && !run && (
            <label className="adm-one-print">
              <input type="checkbox" checked={oneNew} onChange={(e) => setOneNew(e.target.checked)} />
              <span>
                先传一张新照片<small>跳过重复照片，存好一张私密草稿后暂停。</small>
              </span>
            </label>
          )}
          {cloud ? (
            <CloudRoles {...{ category, setCategory, roles, setRoles, newName, setNewName }} />
          ) : (
            <LocalClassification {...{ category, setCategory, child, setChild }} />
          )}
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
              <div ref={list}>
                {groups > 1 && (
                  <div className="adm-group" role="group" aria-label="分组预览">
                    <span>预览</span>
                    <button
                      type="button"
                      disabled={current === 0}
                      aria-label="上一组照片"
                      onClick={() => turnTo(current - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <select
                      aria-label="预览范围"
                      value={current}
                      onChange={(e) => turnTo(Number(e.target.value))}
                    >
                      {Array.from({ length: groups }, (_, group) => (
                        <option key={group} value={group}>
                          {group * groupSize + 1}–{Math.min(files.length, (group + 1) * groupSize)} 张
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={current + 1 >= groups}
                      aria-label="下一组照片"
                      onClick={() => turnTo(current + 1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                )}
                {files.slice(start, start + groupSize).map((f, offset) => {
                  const i = start + offset
                  return (
                    <div key={f.id} className="adm-file">
                      <UploadPreview
                        source={f.thumb}
                        width={f.width}
                        height={f.height}
                        queue={queue}
                        busy={busy}
                      />
                      {cloud ? (
                        <div className="adm-upload-title">
                          <input
                            aria-label={'第 ' + (i + 1) + ' 张照片标题'}
                            maxLength={50}
                            disabled={busy}
                            placeholder={(f.date || date || '拍摄日期') + suffix(i)}
                            value={f.title}
                            onChange={(e) =>
                              setFiles(
                                files.map((x) => (x.id === f.id ? { ...f, title: e.target.value } : x)),
                              )
                            }
                          />
                          <small>{f.src.name}</small>
                          {issues.has(f.id) ? (
                            <p className="upload-issue">{issues.get(f.id)}</p>
                          ) : (
                            !!result?.queued && <small>还未上传</small>
                          )}
                        </div>
                      ) : (
                        <span>{f.title}</span>
                      )}
                      <input
                        type="date"
                        min="0001-01-01"
                        max="9999-12-31"
                        disabled={busy}
                        aria-label={(f.title || f.src.name) + ' 的拍摄日期'}
                        value={f.date || date}
                        onChange={(e) =>
                          setFiles(
                            files.map((item) => (item.id === f.id ? { ...f, date: e.target.value } : item)),
                          )
                        }
                      />
                      <button
                        type="button"
                        aria-label={'移除 ' + (f.title || f.src.name)}
                        disabled={busy}
                        onClick={() => {
                          setSection(Math.min(current, Math.floor(Math.max(0, files.length - 2) / groupSize)))
                          setFiles(files.filter((item) => f.id !== item.id))
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
        {progress ? (
          <footer className="adm-transfer">
            <div>
              <b>
                读取照片 {progress.position} / {progress.total}
              </b>
              <progress aria-label="读取进度" value={progress.position - 1} max={progress.total} />
              <small>仅在本机准备预览</small>
            </div>
            <button type="button" className="adm-btn" onClick={cancelReading}>
              取消本次读取
            </button>
          </footer>
        ) : run ? (
          <UploadProgress run={run} />
        ) : result && !files.length ? (
          <footer>
            <button type="button" className="adm-btn adm-primary" onClick={form.close}>
              完成
            </button>
          </footer>
        ) : (
          <Actions
            {...form}
            close={close}
            busy={busy}
            disabled={!files.length || invalidName}
            label={
              cloud && oneNew && files.length > 1
                ? '先传一张'
                : (cloud
                    ? result && (appended || result.queued)
                      ? '继续上传'
                      : result?.failed.length
                        ? '重试失败项'
                        : '保存为私密草稿'
                    : '保存到照片库') + (files.length ? ' · ' + files.length : '')
            }
          />
        )}
      </form>
    </Sheet>
  )
}

function statusOf(photo: Photo) {
  if (!photo.published) return '私密草稿'
  return photo.pending ? '修改待发布' : '已公开'
}

function searchText(p: Photo) {
  return [
    p.title,
    p.caption,
    p.child,
    p.date,
    p.photographerLabel,
    p.photographer?.name,
    p.creator?.name,
    ...(p.subjects ?? []).map((person) => person.name),
  ]
    .join(' ')
    .toLowerCase()
}

type DraftBatch = ReadonlyMap<string, DraftOrigin>
type LibraryView = { q: string; status: string; date: string; category: string; page: number }
const allPhotos: LibraryView = { q: '', status: '', date: '', category: '', page: 0 }

function Catalogue({
  photos,
  recent,
  checked,
  onCheck,
  onOpen,
  selecting = false,
}: {
  photos: Photo[]
  recent?: DraftBatch
  checked: string[]
  onCheck: (ids: string[]) => void
  onOpen: (p: Photo) => void
  selecting?: boolean
}) {
  const { cloud } = useLibrary()
  const catalogue = useId()
  const top = useRef<HTMLDivElement>(null)
  const [library, browse] = useState(allPhotos)
  const [review, setReview] = useState<{ receipt: DraftBatch; view: LibraryView }>()
  const reviewing = !!review && review.receipt === recent
  const view = reviewing ? review.view : library
  const { q, status, date, category, page } = view
  // A receipt can suggest an ID, never a title, preview, or status. Always
  // resolve against the current admin snapshot and retain the upload order.
  const batch = useMemo(() => {
    if (!recent?.size) return []
    const byId = new Map(photos.map((p) => [p.id, p]))
    const visible: Photo[] = []
    for (const id of recent.keys()) {
      const p = byId.get(id)
      if (p?.cloud && p.pending && !p.deleted && !p.published) visible.push(p)
    }
    return visible
  }, [photos, recent])
  const newlySaved = batch.filter((p) => recent?.get(p.id) === 'new').length
  const ordered = useMemo(
    () => (reviewing ? batch : photos.slice().sort((a, b) => b.date.localeCompare(a.date))),
    [photos, reviewing, batch],
  )
  function switchView() {
    setReview(!reviewing && recent ? { receipt: recent, view: allPhotos } : undefined)
    onCheck([])
  }
  const term = q.trim().toLowerCase()
  const searching = !!term
  const text = useMemo(() => (searching ? ordered.map(searchText) : null), [ordered, searching])
  const results = useMemo(() => {
    if (!category && !date && !status && !term) return ordered
    return ordered.filter(
      (p, i) =>
        (!category || p.category === category) &&
        (!date || date === p.date) &&
        (!status || statusOf(p) === status) &&
        (!text || text[i].includes(term)),
    )
  }, [ordered, category, date, term, text, status])
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  const shown = results.slice(current * pageSize, (current + 1) * pageSize)
  // A restored tab can receive a newer snapshot without remounting the
  // catalogue. Never act on a now-invisible selection.
  useLayoutEffect(() => {
    if (!selecting && checked.some((id) => !shown.some((p) => p.id === id))) onCheck([])
  }, [selecting, checked, shown, onCheck])
  function go(next: number, filters?: Partial<LibraryView>) {
    const updated = { ...view, ...filters, page: next }
    if (reviewing) setReview({ receipt: review.receipt, view: updated })
    else browse(updated)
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
      {(batch.length > 0 || reviewing) && (
        <div className="adm-batch" data-reviewing={reviewing || undefined}>
          <span>
            <Check aria-hidden />
            <span className="adm-batch-count">
              <b>这批私密草稿 · {batch.length} 张</b>
              {!!batch.length && (
                <small>
                  新增 {newlySaved} 张 · 已在库 {batch.length - newlySaved} 张
                </small>
              )}
            </span>
          </span>
          <button type="button" onClick={switchView}>
            {reviewing ? '返回照片库' : '只看这批'}
            <ChevronRight aria-hidden />
          </button>
        </div>
      )}
      <div className="adm-controls" ref={top}>
        <div className="adm-search">
          <Search />
          <input
            type="search"
            placeholder="搜索标题、化名或说明"
            aria-label="搜索照片"
            value={q}
            onChange={(e) => go(0, { q: e.target.value })}
          />
        </div>
        <select aria-label="筛选分类" value={category} onChange={(e) => go(0, { category: e.target.value })}>
          <option value="">全部分类</option>
          <option value="teacher">我的镜头</option>
          <option value="kids">小小摄影师</option>
        </select>
        <input
          aria-label="筛选拍摄日期"
          type="date"
          value={date}
          onChange={(e) => go(0, { date: e.target.value })}
        />
        {cloud && !reviewing && !photos[0]?.deleted && (
          <select
            aria-label="筛选公开状态"
            value={status}
            onChange={(e) => go(0, { status: e.target.value })}
          >
            <option value="">全部状态</option>
            <option>私密草稿</option>
            <option>已公开</option>
            <option>修改待发布</option>
          </select>
        )}
        {(date || q || category || status) && (
          <button type="button" onClick={() => go(0, allPhotos)}>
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
        {shown.map((p, index) => (
          <div className={'adm-item' + (checked.includes(p.id) ? ' chosen' : '')} key={p.id}>
            <button
              type="button"
              aria-label={(selecting ? '选择' : p.deleted ? '恢复' : '编辑') + ' ' + p.title}
              aria-describedby={catalogue + index}
              onClick={() => onOpen(p)}
            >
              <AdminImage photo={p} loading="lazy" alt="" />
              <strong>{p.title}</strong>
            </button>
            <div id={catalogue + index}>
              {cloud && !p.deleted && (
                <span className={'adm-state' + (p.published ? ' live' : '')}>{statusOf(p)}</span>
              )}
              <small>
                <time dateTime={p.date}>{p.date.replaceAll('-', '.')}</time>
                {categories[p.category]}
                {p.child && ' · ' + p.child}
              </small>
            </div>
            {!selecting && (
              <label>
                <input
                  aria-label={'选中 ' + p.title}
                  aria-describedby={catalogue + index}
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
          {reviewing && !batch.length
            ? '这批照片中已没有私密草稿'
            : photos.length
              ? '没有符合条件的照片'
              : '这里还没有照片'}
        </div>
      )}
    </>
  )
}

function SiteEditor({ photos, settings, ...form }: FormProps & { photos: Photo[]; settings: Settings }) {
  const { cloud, settingsAvailable, settingsPending, settingsPublished } = useLibrary()
  const [covers, order] = useState(settings.covers)
  const [lifted, mark] = useState(0)
  const front = useRef<HTMLButtonElement>(null)
  function setCovers(next: string[]) {
    mark(0)
    order(next)
  }
  const [intro, setIntro] = useState(settings.intro)
  const [letter, setLetter] = useState(settings.letter)
  const [select, setSelect] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<'publish' | 'unpublish' | null>(null)
  const [saved, setSaved] = useState(false)
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos])
  const canPublish = covers.every((id) => {
    const photo = byId.get(id)
    return photo?.published && !photo.pending
  })
  const changed =
    intro.trim() !== settings.intro ||
    letter.trim() !== settings.letter ||
    JSON.stringify(covers) !== JSON.stringify(settings.covers)
  const choices = useMemo(() => {
    const chosen = new Set(covers)
    return photos.filter((p) => !chosen.has(p.id))
  }, [photos, covers])
  function move(index: number, target: number) {
    const ordered = [...covers]
    ordered.splice(target, 0, ordered.splice(index, 1)[0])
    setCovers(ordered)
  }
  const trial = useTrial(covers, byId, (index) => {
    move(index, 0)
    mark(index)
    requestAnimationFrame(() => {
      front.current?.focus({ preventScroll: true })
      front.current?.closest('.adm-body')?.scrollTo(0, 0)
    })
  })
  if (confirm) {
    const publishing = confirm === 'publish'
    return (
      <ReleaseSheet
        {...form}
        title={publishing ? '确认发布首页' : '确认撤回首页'}
        close={() => setConfirm(null)}
        onConfirm={() =>
          form.commit({ siteAction: confirm }, publishing ? '新版首页已发布' : '新版首页已撤回')
        }
        consent={publishing ? '我已核对封面、简介与信件，确认可以在新版网站公开。' : undefined}
      >
        {publishing ? (
          <>
            <p>此操作只更新新版首页和信件，不会发布照片草稿。</p>
            <div className="adm-stack">
              {covers.map((id) => {
                const photo = byId.get(id)
                return photo && <AdminImage key={id} photo={photo} alt={photo.title} />
              })}
            </div>
            <div className="adm-review-text">
              <b>简介</b>
              <p>{intro}</p>
              <b>写给未来</b>
              <p>{letter}</p>
            </div>
          </>
        ) : (
          <p>新版网站将恢复默认开场与文案。已公开的展厅照片和旧版网站的策展设置保持原样。</p>
        )}
      </ReleaseSheet>
    )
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
            cloud
              ? () => {
                  setIntro(intro.trim())
                  setLetter(letter.trim())
                  mark(0)
                  setSaved(true)
                  return true
                }
              : undefined,
          )
        }}
      >
        <div className="adm-body adm-fields">
          {cloud && (
            <p className="adm-note">
              {settingsPublished ? '新版首页已公开。' : '新版首页尚未发布。'}
              {settingsPending ? '有待发布的草稿。' : ''}
              普通上传不会改变封面。留空使用默认开场。
            </p>
          )}
          <div className="adm-between">
            <b>首页封面 · {covers.length} 张</b>
            <div className="adm-inline">
              {!!covers.length && (
                <button
                  type="button"
                  className="adm-btn adm-try"
                  aria-haspopup="dialog"
                  aria-busy={trial.busy || undefined}
                  onClick={(event) => trial.open(event.currentTarget)}
                >
                  {trial.busy ? (
                    <LoaderCircle aria-hidden className="adm-spinner" />
                  ) : (
                    <PanelsTopLeft aria-hidden />
                  )}
                  封面试映
                </button>
              )}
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
          </div>
          {trial.error && (
            <p className="adm-note" role="alert">
              试映暂时打不开，请检查网络后重试。编辑内容还在。
            </p>
          )}
          {trial.room}
          {lifted > 0 && (
            <div className="adm-first">
              <span role="status">
                第 {lifted + 1} 张已移到最前，{cloud ? '请保存草稿' : '请保存修改'}。
              </span>
              <button
                type="button"
                className="adm-btn"
                onClick={() => {
                  move(0, lifted)
                  requestAnimationFrame(() => front.current?.focus({ preventScroll: true }))
                }}
              >
                撤销
              </button>
            </div>
          )}
          <div className="adm-covers">
            {covers.map((id, i) => {
              const p = byId.get(id)
              return (
                <div key={id}>
                  {p ? (
                    <button
                      type="button"
                      className="adm-negative"
                      ref={i === 0 ? front : undefined}
                      aria-label={'试映第' + (i + 1) + '张，' + p.title}
                      aria-haspopup="dialog"
                      onClick={(event) => trial.open(event.currentTarget, i)}
                    >
                      <AdminImage photo={p} alt="" />
                      <span aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                    </button>
                  ) : (
                    <span>照片已不可用</span>
                  )}
                  {cloud && p && <span className="adm-note">{statusOf(p)}</span>}
                  <div className="adm-between">
                    <button
                      type="button"
                      disabled={i === 0}
                      aria-label={'前移 ' + (p?.title ?? '失效封面')}
                      onClick={() => move(i, i - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      type="button"
                      disabled={i === covers.length - 1}
                      aria-label={'后移 ' + (p?.title ?? '失效封面')}
                      onClick={() => move(i, i + 1)}
                    >
                      <ChevronRight />
                    </button>
                    <button type="button" disabled={!choices.length} onClick={() => setSelect(i)}>
                      更换
                    </button>
                    <button
                      type="button"
                      disabled={!cloud && covers.length <= 1}
                      aria-label={'移除封面 ' + (p?.title ?? '失效封面')}
                      onClick={() => setCovers(covers.filter((v) => v !== id))}
                    >
                      <X />
                    </button>
                  </div>
                </div>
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
        {cloud ? (
          <Actions {...form} label="保存草稿" disabled={!settingsAvailable || !changed}>
            {saved && !changed && <span className="adm-note">草稿已保存</span>}
            {!canPublish && <span className="adm-note">请先发布选中的照片，或移除不可用的封面。</span>}
            {settingsPublished && (
              <button
                type="button"
                className="adm-btn"
                disabled={form.busy || changed}
                onClick={() => setConfirm('unpublish')}
              >
                撤回首页
              </button>
            )}
            <button
              type="button"
              className="adm-btn"
              disabled={form.busy || changed || !canPublish || !settingsPending}
              onClick={() => setConfirm('publish')}
            >
              发布首页
            </button>
          </Actions>
        ) : (
          <Actions {...form} />
        )}
      </form>
    </Sheet>
  )
}

function ReleaseSheet({
  title,
  children,
  consent,
  onConfirm,
  ...form
}: FormProps & { title: string; children: ReactNode; consent?: string; onConfirm: () => void }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <Sheet title={title} {...form}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!form.busy && (!consent || agreed)) onConfirm()
        }}
      >
        <div className="adm-body adm-fields">
          {children}
          {consent && (
            <label className="adm-inline">
              <input
                type="checkbox"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              {consent}
            </label>
          )}
        </div>
        <Actions {...form} label={title} disabled={!!consent && !agreed} />
      </form>
    </Sheet>
  )
}

function PhotoReview({ photo }: { photo: Photo }) {
  const { people } = useLibrary()
  const visible = (p?: Person) => (p?.published ? memberLabel(p, people) : '')
  const author = photo.category === 'teacher' ? photo.photographerLabel : visible(photo.photographer)
  const subjects = photo.subjects?.map(visible).filter(Boolean).join('、')
  const creator = visible(photo.creator)
  const extras = ['alt', 'category', 'activity', 'theme', 'themes'].flatMap((key) => {
    const field = photo.metadata?.[key]
    return (Array.isArray(field) ? field : [field]).filter((v) => typeof v === 'string' && v)
  })
  return (
    <div className="adm-review">
      <AdminImage photo={photo} alt={photo.title} loading="lazy" />
      <div>
        <b>{photo.title}</b>
        <p className="adm-note">
          {photo.date} · {categories[photo.category]} · {author || '未署名'}
          {subjects && ' · 出镜 ' + subjects}
          {creator && ' · 作品创作 ' + creator}
        </p>
        {photo.caption && <p>{photo.caption}</p>}
        {!!extras.length && <small>{extras.join(' · ')}</small>}
        {photo.downloadAllowed && <p className="adm-note">允许下载</p>}
      </div>
    </div>
  )
}

function PeopleEditor(form: FormProps) {
  const { people } = useLibrary()
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<Person | null>(null)
  const exists = people.some((p) => p.name === name.trim())
  if (selected) {
    const publish = !selected.published
    return (
      <ReleaseSheet
        {...form}
        title={publish ? '确认公开昵称' : '确认撤回昵称'}
        close={() => setSelected(null)}
        consent={publish ? '我已取得公开此昵称及关联关系的授权。' : '我确认同时撤回所有关联公开照片。'}
        onConfirm={() =>
          form.commit(
            { personId: selected.id, action: publish ? 'publish' : 'unpublish' },
            publish ? '昵称已公开' : '昵称和关联照片已撤回',
          )
        }
      >
        <b>{memberLabel(selected, people)}</b>
        <p>
          {publish
            ? '新旧网站的访客将可以查看此昵称和成长小册，并从已公开照片中查到相关署名和出镜信息。私密照片仍需另行发布。'
            : '新旧网站将同时撤回此昵称和所有与其关联的公开照片，包括摄影、出镜和作品创作。照片会保留在云端，之后需逐一或批量重新授权发布。'}
        </p>
      </ReleaseSheet>
    )
  }
  return (
    <Sheet {...form} title="昵称管理" compact>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!form.busy && name.trim() && !exists)
            form.commit({ newPerson: name.trim() }, '已创建私密昵称', () => {
              setName('')
              return true
            })
        }}
      >
        <div className="adm-body adm-fields">
          <p className="adm-note">
            请只使用化名。这里仅管理新版创建的空白成长小册。原有档案或含成长文字的档案，请在旧版后台审核授权。
          </p>
          <label>
            新增私密昵称
            <input
              value={name}
              maxLength={20}
              onChange={(e) => setName(e.target.value)}
              disabled={form.busy}
            />
          </label>
          {exists && <p role="alert">已有同名档案，请在编辑照片时直接选择或改用其他化名。</p>}
          {people
            .filter((p) => p.managed)
            .map((p) => (
              <div key={p.id} className="adm-between">
                <span>{memberLabel(p, people)}</span>
                <button type="button" className="adm-btn" disabled={form.busy} onClick={() => setSelected(p)}>
                  {p.published ? '撤回昵称' : '公开昵称'}
                </button>
              </div>
            ))}
        </div>
        <Actions {...form} label="添加昵称" disabled={!name.trim() || exists} />
      </form>
    </Sheet>
  )
}

function PurgeSheet({ items, ...form }: FormProps & { items: Photo[] }) {
  const { cloud } = useLibrary()
  const submitting = useRef(false)
  const expires = useRef(0)
  const [review, setReview] = useState<TrashReview[]>()
  const [problem, setProblem] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [done, setDone] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setReview(undefined)
    setProblem('')
    setConfirmed(false)
    // Allow for a slow preflight and the server's rotating 15-minute stamps.
    expires.current = Date.now() + 14 * 60 * 1000
    const resetConsent = () => {
      if (document.hidden && !submitting.current) setConfirmed(false)
    }
    document.addEventListener('visibilitychange', resetConsent)
    const targets = items.map(({ id, trashVersion }) => ({ id, version: trashVersion }))
    async function prepare() {
      if (!cloud) return targets
      const { previewTrash } = await import('./cloud/trash')
      return previewTrash(targets, deadline(30000, controller.signal))
    }
    void prepare()
      .then((result) => {
        if (!controller.signal.aborted) setReview(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setProblem(e instanceof Error ? e.message : '暂时无法核对删除清单。')
      })
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', resetConsent)
    }
  }, [cloud, items])

  const count = items.length
  const files = review?.reduce((n, entry) => n + (entry.files ?? 0), 0)
  const shared = review?.some((entry) => entry.shared)
  const pending = review?.some((entry) => entry.pending)
  function confirmPurge() {
    if (!review || !confirmed || form.busy || submitting.current || document.hidden) return
    if (
      Date.now() >= expires.current ||
      items.some((p, i) => p.id !== review[i]?.id || p.trashVersion !== review[i].version)
    ) {
      setConfirmed(false)
      setReview(undefined)
      setProblem('这份清单已失效，请取消并重新核对照片。')
      return
    }
    submitting.current = true
    void form.commit({ purge: review, onProgress: setDone }, `${count} 张照片已永久删除`)
  }
  return (
    <Sheet {...form} compact title={`永久删除 · ${count} 张`}>
      <form onSubmit={(event) => event.preventDefault()}>
        <div className="adm-body adm-fields">
          <div className="adm-purge-list">
            {items.map((photo, i) => (
              <div key={photo.id}>
                <AdminImage photo={photo} alt="" loading="lazy" />
                <div>
                  <b>{photo.title || '未命名照片'}</b>
                  <p className="adm-note">
                    {photo.date} · {categories[photo.category]}
                    {review?.[i].files && ` · ${review[i].files} 个文件`}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {problem ? (
            <div>
              <p role="alert">{problem}</p>
              <a
                className="adm-setup"
                target="_blank"
                rel="noopener noreferrer"
                href="https://github.com/q2671145117-gif/Childhood/blob/main/docs/trash.md"
              >
                查看云端配置说明
              </a>
            </div>
          ) : !review ? (
            <p aria-live="polite">正在核对照片和文件归属…</p>
          ) : (
            <>
              {cloud ? (
                <div>
                  <p>
                    将删除所选照片的档案、历史版本和独占的 {files} 个文件，包括私密原件（如有）。阿里云 OSS 和
                    Supabase 中的对应副本会一起删除。
                  </p>
                  <p className="adm-note">
                    {shared ? '有共用原件。未选照片仍在使用的文件会保留。' : '其他照片的文件会保留。'}
                    同一文件的两份副本只计一次。
                  </p>
                  {pending && (
                    <p className="adm-note">包含上次未完成的清理，部分文件可能已删除。确认后会继续核对。</p>
                  )}
                </div>
              ) : (
                <p>将从本机演示库永久移除所选照片，并清除对应的本机上传文件。云端照片不受影响。</p>
              )}
              <label className="adm-inline adm-danger">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={form.busy}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                我已核对这 {count} 张照片，知道删除后无法恢复。
              </label>
            </>
          )}
        </div>
        <footer>
          {form.busy && (
            <span aria-live="polite">
              已完成 {done} / {count}
            </span>
          )}
          <button type="button" className="adm-btn" onClick={form.close} disabled={form.busy}>
            取消
          </button>
          <button
            type="button"
            className="adm-btn adm-purge"
            disabled={!review || !confirmed || form.busy}
            onClick={confirmPurge}
          >
            {form.busy ? (
              <>
                <LoaderCircle className="adm-spinner" />
                删除中
              </>
            ) : (
              `永久删除 ${count} 张`
            )}
          </button>
        </footer>
      </form>
    </Sheet>
  )
}

type Modal =
  'purge' | 'upload' | 'edit' | 'trash' | 'restore' | 'site' | 'reset' | 'people' | 'publish' | 'unpublish'
export default function Admin() {
  const { photos, trash, settings, ready, writable, cloud, settingsAvailable, warning, canMoveStorage } =
    useLibrary()
  const showMove = cloud && ready && writable && canMoveStorage
  const [CloudMove, setCloudMove] = useState<typeof import('./CloudMove').default>()
  useEffect(() => {
    if (!showMove) return
    let active = true
    async function prepare() {
      const { default: Entry } = await import('./CloudMove')
      if (active) setCloudMove(() => Entry)
    }
    void prepare().catch(() => undefined)
    return () => {
      active = false
      setCloudMove(undefined)
    }
  }, [showMove])
  const [bin, setBin] = useState(false)
  // A new picker starts a batch. Resuming from a pause or failure keeps it.
  const batch = useRef(new Map<string, DraftOrigin>())
  const [recent, remember] = useState<DraftBatch>()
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
    if (!writable || busy) return
    setNotice('')
    setFocus(items)
    setError('')
    if (type === 'upload') batch.current.clear()
    setModal(type)
  }
  const commit: Commit = async (change, message, keepOpen) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await save(change)
      if ('uploads' in change && result) {
        for (const { id, origin } of result.drafts ?? []) {
          // Re-picking the same file inside the open picker counts once.
          if (!batch.current.has(id)) batch.current.set(id, origin)
        }
        remember(batch.current.size ? new Map(batch.current) : undefined)
      }
      setChecked([])
      if ('uploads' in change || 'reset' in change) setBin(false)
      if (keepOpen?.(result)) return
      setNotice(message)
      setModal(null)
    } catch (e) {
      // A failed authorization may have refreshed the record versions underneath
      // this dialog. Never reuse the previous review or its consent checkbox.
      if ('purge' in change || (cloud && ('action' in change || 'siteAction' in change))) {
        setModal(null)
        setChecked([])
        window.scrollTo(0, 0)
      }
      setError(
        cloud || 'purge' in change
          ? e instanceof Error
            ? e.message
            : '云端保存失败，请重试。'
          : e instanceof DOMException && e.name === 'QuotaExceededError'
            ? '本地空间不足，请释放空间后重试。'
            : '未能保存，请检查本地存储权限和空间。',
      )
    } finally {
      setBusy(false)
    }
  }
  async function session(action: 'signOut' | 'refresh') {
    if (busy) return
    setBusy(true)
    setChecked([])
    setError('')
    try {
      if (action === 'signOut') await signOut()
      else {
        await refreshAdmin()
        setNotice('照片库已刷新')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请重试。')
    } finally {
      setBusy(false)
    }
  }
  const form = {
    busy,
    commit,
    error,
    close: () => {
      setModal(null)
      setError('')
    },
  }
  const selected = useMemo(() => {
    if (!checked.length) return []
    const ids = new Set(checked)
    return list.filter((p) => ids.has(p.id))
  }, [list, checked])
  const publish = selected.filter((p) => !p.published || p.pending)
  const withdraw = selected.filter((p) => p.published)
  const confirmations = {
    trash: [
      '移入回收站',
      cloud
        ? '新旧网站将同时撤回所选照片。原有图片保留在云端，可从回收站恢复为私密草稿。'
        : '这些照片将暂时从展厅和相册隐藏，可随时恢复。',
    ],
    restore: [
      '恢复照片',
      cloud
        ? '原分类、拍摄日期和关联信息会保留。恢复后仅管理员可见，需重新授权才能公开。'
        : '照片将回到原来的分类、日期和成长小册。',
    ],
    reset: [
      '重置演示',
      '本浏览器中所有上传的照片、背景视频和编辑记录都将永久清除，恢复到初始示例内容。此操作无法撤销。',
    ],
  }

  return (
    <main className="admin">
      <div className="adm-shell">
        <div className="adm-between adm-top">
          <a href="#/">
            <ArrowLeft />
            返回网站
          </a>
          <Transfer cloud={cloud} />
          <FilmStudio disabled={!writable || busy} />
          {/* Keep the first tap on Upload stable while the optional toolkit loads. */}
          {showMove &&
            (CloudMove ? (
              <CloudMove disabled={busy} />
            ) : (
              <button type="button" className="adm-move-open" aria-busy="true" disabled>
                迁移照片存储
              </button>
            ))}
          {cloud ? (
            <>
              <button disabled={!writable || busy} onClick={() => show('people')}>
                昵称管理
              </button>
              <button disabled={busy} onClick={() => session('refresh')}>
                <RefreshCw />
                刷新
              </button>
              <button disabled={busy} onClick={() => session('signOut')}>
                退出登录
              </button>
            </>
          ) : (
            <button className="adm-text" disabled={!writable} onClick={() => show('reset')}>
              <RotateCcw />
              重置演示
            </button>
          )}
        </div>
        <div className="adm-between adm-heading">
          <h1>照片管理</h1>
          <button className="adm-btn adm-primary" disabled={!writable || busy} onClick={() => show('upload')}>
            <ArrowUpFromLine />
            批量上传
          </button>
        </div>
        <p className="adm-note">
          {cloud
            ? '云端照片库 · 上传先存为私密草稿。勾选照片即可发布、撤回或批量移动。新旧网站共享照片状态。'
            : ready && !writable
              ? '本地存储不可用，暂时只能浏览。请允许浏览器使用本地存储。'
              : '本机演示 · 照片和修改仅保存在当前浏览器，清除网站数据后会丢失。请勿上传真实儿童资料。'}
        </p>
        {cloud && ready && !settingsAvailable && (
          <p className="adm-note">独立策展尚未启用，安装新版增量 SQL 后即可管理封面与文案。</p>
        )}
        {warning && <p role="alert">{warning}</p>}
        {!modal && error && <p role="alert">{error}</p>}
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
          <button disabled={!writable || busy || (cloud && !settingsAvailable)} onClick={() => show('site')}>
            <Settings2 />
            封面与文案
          </button>
        </div>
        {bin && !!list.length && (
          <p className="adm-note">点开照片或勾选多张，可恢复或永久删除。每次删除前都需要确认。</p>
        )}
        {ready && (
          <Catalogue
            key={String(bin)}
            photos={list}
            recent={bin ? undefined : recent}
            checked={checked}
            onCheck={setChecked}
            onOpen={(p) => show(bin ? 'restore' : 'edit', [p])}
          />
        )}
        {writable && !busy && !!selected.length && (
          <div className="adm-bulk">
            <button aria-label="取消选择" onClick={() => setChecked([])}>
              <X />
            </button>
            <span>已选 {selected.length} 张</span>
            {cloud && !bin && publish.length > 0 && (
              <button onClick={() => show('publish', publish)}>发布</button>
            )}
            {cloud && !bin && withdraw.length > 0 && (
              <button onClick={() => show('unpublish', withdraw)}>撤回</button>
            )}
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
            {bin && (
              <button className="adm-bin-delete" onClick={() => show('purge', selected)}>
                <Trash2 />
                永久删除
              </button>
            )}
          </div>
        )}
        {notice && (
          <div role="status" className="adm-toast">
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
      {modal === 'purge' && <PurgeSheet {...form} items={focus} />}
      {modal === 'edit' && <PhotoEditor {...form} items={focus} />}
      {modal === 'upload' && <UploadPhotos {...form} />}
      {modal === 'site' && <SiteEditor {...form} {...{ photos, settings }} />}
      {modal === 'people' && <PeopleEditor {...form} />}
      {(modal === 'publish' || modal === 'unpublish') && (
        <ReleaseSheet
          {...form}
          title={(modal === 'publish' ? '确认发布' : '确认撤回') + ' · ' + focus.length}
          consent={modal === 'publish' ? '我已核实所选照片、署名和文字的公开授权。' : undefined}
          onConfirm={() =>
            commit(
              { ids: focus.map((p) => p.id), action: modal },
              focus.length + ' 张照片已' + (modal === 'publish' ? '发布' : '撤回'),
            )
          }
        >
          <p>
            {modal === 'publish'
              ? '以下草稿将在新旧网站同时公开。仅展示已授权的昵称，请核对照片和文字中是否含有隐私信息。'
              : '新旧网站将同时撤回以下照片。照片仍保留在云端，已被他人保存的副本无法收回。'}
          </p>
          {focus.map((p) => (
            <PhotoReview key={p.id} photo={p} />
          ))}
        </ReleaseSheet>
      )}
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
                    <AdminImage key={p.id} photo={p} alt={p.title} />
                  ))}
                </div>
              )}
              <p>{confirmations[modal][1]}</p>
            </div>
            <Actions
              {...form}
              label={modal === 'reset' ? '确认重置' : confirmations[modal][0] + ' · ' + focus.length}
            >
              {modal === 'restore' && (
                <button
                  type="button"
                  className="adm-danger"
                  disabled={busy}
                  onClick={() => show('purge', focus)}
                >
                  永久删除
                </button>
              )}
            </Actions>
          </form>
        </Sheet>
      )}
    </main>
  )
}
