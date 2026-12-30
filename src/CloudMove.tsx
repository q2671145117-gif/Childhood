import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import { client } from './cloud/client'
import { mediaRequest, storageMode } from './cloud/objects'

type Entry = {
  bucket: 'cms-media' | 'childhood-originals'
  name: string
  bytes: number
  verified: boolean
}
type Page = { items: Entry[]; next: string | null; unsupported: number }
type Phase = 'scanning' | 'ready' | 'copying' | 'pausing' | 'paused' | 'failed' | 'checking' | 'error'

const title = '迁移照片存储'
const fileId = (item: Entry) => item.bucket + '/' + item.name
function size(bytes: number) {
  if (bytes < 1000) return bytes + ' B'
  if (bytes < 1e6) return (bytes / 1000).toFixed(1) + ' KB'
  return bytes < 1e9 ? (bytes / 1e6).toFixed(2) + ' MB' : (bytes / 1e9).toFixed(2) + ' GB'
}

async function inventory(signal: AbortSignal, progress: (count: number) => void) {
  const files = new Map<string, Entry>()
  const photos = new Map<string, number>()
  const cursors = new Set<string>()
  let cursor: string | null = ''
  let unsupported = 0,
    bytes = 0,
    originals = 0,
    originalBytes = 0
  do {
    signal.throwIfAborted()
    if (cursors.has(cursor)) throw Error()
    cursors.add(cursor)
    const response = await mediaRequest('/inventory?after=' + encodeURIComponent(cursor), { signal })
    const page: Page = await response.json()
    signal.throwIfAborted()
    if (
      !Array.isArray(page.items) ||
      !Number.isSafeInteger(page.unsupported) ||
      page.unsupported < 0 ||
      (page.next !== null && typeof page.next !== 'string')
    )
      throw Error()
    unsupported += page.unsupported
    for (const file of page.items) {
      if (
        typeof file.name !== 'string' ||
        !file.name ||
        !Number.isSafeInteger(file.bytes) ||
        file.bytes <= 0 ||
        typeof file.verified !== 'boolean' ||
        files.has(fileId(file))
      )
        throw Error()
      if (file.bucket === 'cms-media') {
        const group = /^([^/]+)\/(display|medium|thumb|focus|ambient)\.webp$/.exec(file.name)?.[1]
        if (!group) throw Error()
        photos.set(group, (photos.get(group) ?? 0) + 1)
      } else if (file.bucket === 'childhood-originals') {
        originals++
        originalBytes += file.bytes
      } else throw Error()
      bytes += file.bytes
      files.set(fileId(file), file)
    }
    progress(files.size)
    cursor = page.next
  } while (cursor !== null)
  const incomplete = [...photos.values()].filter((count) => count !== 5).length
  const pending = [...files.values()].filter((item) => !item.verified)
  return { files, photos: photos.size, bytes, originals, originalBytes, unsupported, incomplete, pending }
}
type Inventory = Awaited<ReturnType<typeof inventory>>

function MoveDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const controller = useRef<AbortController | null>(null)
  const pause = useRef(false)
  const expected = useRef(new Map<string, number>())
  const queue = useRef(new Set<Entry>())
  const [snapshot, setSnapshot] = useState<Inventory>()
  const [phase, setPhase] = useState<Phase>('scanning')
  const [scanned, setScanned] = useState(0)
  const [failed, setFailed] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const [changed, setChanged] = useState(false)
  const scanning = phase === 'scanning' || phase === 'checking'
  const copying = phase === 'copying' || phase === 'pausing'
  const busy = scanning || copying

  async function scan(recheck = false) {
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    const { signal } = task
    setPhase(recheck ? 'checking' : 'scanning')
    setScanned(0)
    setFailed(0)
    try {
      const mode = await storageMode()
      if (mode !== 'copy' && mode !== 'oss') throw Error()
      const list = await inventory(signal, setScanned)
      if (signal.aborted) return
      // Retain the original file set. A disappearing group could otherwise make
      // the revised total look complete, including when a whole album vanished.
      const mismatch = [...expected.current].some(([id, bytes]) => list.files.get(id)?.bytes !== bytes)
      for (const [id, file] of list.files) if (!expected.current.has(id)) expected.current.set(id, file.bytes)
      if (!recheck) setSkipped(list.files.size - list.pending.length)
      if (
        !recheck &&
        list.files.size &&
        !list.pending.length &&
        !mismatch &&
        !list.unsupported &&
        !list.incomplete
      ) {
        void scan(true)
        return
      }
      queue.current = new Set(list.pending)
      setChanged(mismatch)
      setRemaining(list.pending.length)
      setSnapshot(list)
      setPhase('ready')
    } catch {
      if (!signal.aborted) setPhase('error')
    }
  }

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    void scan()
    return () => {
      controller.current?.abort()
      el.close()
    }
  }, [])

  async function copy() {
    const signal = controller.current?.signal
    if (!signal || signal.aborted || busy) return
    pause.current = false
    setPhase('copying')
    setFailed(0)
    // Both workers consume one iterator. Only completed copies leave the
    // retry set. Pause stops dispatch and lets in-flight verification finish.
    const work = queue.current.values()
    // Stop a long queue early if the connection or session has failed.
    let consecutiveFailures = 0
    const worker = async () => {
      while (!signal.aborted && !pause.current && consecutiveFailures < 4) {
        const item = work.next().value
        if (!item) break
        try {
          const response = await mediaRequest('/copy', {
            signal,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bucket: item.bucket, name: item.name }),
          })
          signal.throwIfAborted()
          if (response.status !== 200 || (await response.json())?.verified !== true) throw Error()
          signal.throwIfAborted()
          consecutiveFailures = 0
          queue.current.delete(item)
          setRemaining(queue.current.size)
        } catch {
          consecutiveFailures++
          if (!signal.aborted) setFailed((count) => count + 1)
        }
      }
    }
    await Promise.all([worker(), worker()])
    if (signal.aborted) return
    if (!queue.current.size) await scan(true)
    else setPhase(pause.current ? 'paused' : 'failed')
  }

  const total = snapshot?.files.size ?? 0
  const verified = total - remaining
  const complete =
    phase === 'ready' &&
    total > 0 &&
    !remaining &&
    !snapshot?.incomplete &&
    !snapshot?.unsupported &&
    !changed
  return (
    <dialog
      className="adm-transfer adm-move"
      aria-label={title}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!copying) close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭迁移" onClick={close} disabled={copying}>
          <X />
        </button>
      </header>
      <div className="adm-body">
        <section>
          <strong>从 Supabase 复制到阿里云 OSS</strong>
          <p className="adm-note">
            包含草稿、回收站及已保存的私密原件。仅复制文件，保留原有存储、发布状态和网站读取设置。
          </p>
        </section>
        {scanning ? (
          <section>
            <span aria-live="polite" className="adm-inline">
              <LoaderCircle className="adm-spinner" />
              {phase === 'checking' ? '正在复核' : '正在扫描'} · 已读取 {scanned} 个文件
            </span>
          </section>
        ) : phase === 'error' ? (
          <section>
            <p role="alert">无法核对完整清单，请检查登录状态和网络后重新扫描。</p>
          </section>
        ) : (
          snapshot && (
            <section>
              <div className="adm-between">
                <strong>
                  {snapshot.photos} 张照片 · 共 {total} 个文件
                </strong>
                <span>{size(snapshot.bytes)}</span>
              </div>
              <p className="adm-note">
                展示图及缩略图 {total - snapshot.originals} 个 · 私密原件 {snapshot.originals} 份（
                {size(snapshot.originalBytes)}）
              </p>
              {total > 0 && (
                <>
                  <progress aria-label="迁移进度" value={verified} max={total} />
                  <div className="adm-between">
                    <span>
                      已核验 {verified} / {total} 个文件
                    </span>
                    <span className="adm-note">已跳过 {skipped} 个已核验文件</span>
                  </div>
                </>
              )}
              <div aria-live="polite">
                {complete && <strong>已全部核验。请在网站和后台确认照片能正常打开。</strong>}
                {!total && !changed && !snapshot.unsupported && '源存储中暂无照片文件。'}
                {phase === 'ready' && remaining > 0 && '待复制 ' + remaining + ' 个文件。'}
                {phase === 'copying' && '正在复制并核验，请保持页面开启。'}
                {phase === 'pausing' && '正在等待当前文件核验结束…'}
                {phase === 'paused' && '已暂停，可继续迁移或稍后重新扫描。'}
              </div>
              {!!failed && (
                <p role="alert">
                  {failed} 个文件复制失败，请检查网络和云端配置后重试。已核验的文件会自动跳过。
                </p>
              )}
              {!!snapshot.incomplete && (
                <p role="alert">{snapshot.incomplete} 张照片缺少部分规格，请核对未完成的上传。</p>
              )}
              {!!snapshot.unsupported && (
                <p role="alert">另有 {snapshot.unsupported} 个文件无法自动迁移，请单独核对。</p>
              )}
              {changed && <p role="alert">扫描期间部分源文件缺失或大小发生变化，请核对源存储。</p>}
            </section>
          )
        )}
      </div>
      <footer>
        {!busy && (
          <button type="button" className="adm-btn" onClick={() => void scan()}>
            重新扫描
          </button>
        )}
        {!copying && (
          <button type="button" className="adm-btn" onClick={close}>
            关闭
          </button>
        )}
        {!busy && phase !== 'error' && remaining > 0 && (
          <button type="button" className="adm-btn adm-primary" onClick={copy}>
            {phase === 'paused' ? '继续迁移' : phase === 'failed' ? '重试失败项' : '开始迁移'}
          </button>
        )}
        {copying && (
          <button
            type="button"
            className="adm-btn"
            disabled={phase === 'pausing'}
            onClick={() => {
              pause.current = true
              setPhase('pausing')
            }}
          >
            暂停
          </button>
        )}
      </footer>
    </dialog>
  )
}

export default function CloudMove({ disabled }: { disabled: boolean }) {
  const [openedFor, setOpenedFor] = useState<string>()
  const [owner, setOwner] = useState<string>()
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_, session) => {
      const id = session?.user.id
      setOwner(id)
      setOpenedFor((previous) => (previous === id ? previous : undefined))
    })
    return () => data.subscription.unsubscribe()
  }, [])
  return (
    <>
      <button
        className="adm-move-open"
        type="button"
        disabled={disabled || !owner}
        onClick={() => setOpenedFor(owner)}
      >
        {title}
      </button>
      {owner && openedFor === owner && <MoveDialog key={owner} close={() => setOpenedFor(undefined)} />}
    </>
  )
}
