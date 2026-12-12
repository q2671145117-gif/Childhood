import { useEffect, useRef, useState } from 'react'
import { Archive, Download, LoaderCircle, X } from 'lucide-react'
import { makeBackup, planImport, readBackup, type LocalArchive } from './backup'
import { localSnapshot } from './local'
import { importLocal } from './store'
import { seed } from './seed'
import type { UploadReport } from './types'
import './transfer.css'

const sampleNames = new Set(seed.map((p) => p.child).filter(Boolean))
type Preview = Awaited<ReturnType<typeof planImport>>

function Photos({ uploads }: Pick<Preview, 'uploads'>) {
  const [images, setImages] = useState<string[]>([])
  useEffect(() => {
    const urls = uploads.slice(0, 4).map((p) => URL.createObjectURL(p.thumb))
    setImages(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [uploads])
  return (
    <div className="adm-stack">
      {images.map((url, i) => (
        <img key={url} src={url} alt={uploads[i].title} title={uploads[i].title + ' · ' + uploads[i].date} />
      ))}
    </div>
  )
}

function download(blob: Blob) {
  const link = document.createElement('a')
  link.download = '小小的镜头-' + new Date().toISOString().slice(0, 10) + '.cil'
  link.href = URL.createObjectURL(blob)
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

function TransferDialog({ cloud, close }: { cloud: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [local, setLocal] = useState<LocalArchive>()
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [withSettings, include] = useState(false)
  const [report, setReport] = useState<UploadReport>()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [exported, setExported] = useState(false)
  const busy = !!progress
  const failures = new Set(report?.failed.map((item) => item.id))
  const settings = withSettings && (!report || failures.has('settings')) ? preview?.settings : undefined
  const overLimit =
    settings &&
    (settings.covers.length > 1000 || settings.intro.length > 50000 || settings.letter.length > 50000)
  // Recheck all checksums if a pending cover list needs its local-to-cloud ID mapping.
  const pending = preview?.uploads.filter((p) => !report || settings || failures.has(p.id)) ?? []

  async function run(message: string, operation: () => Promise<void>) {
    setError('')
    setProgress(message)
    try {
      await operation()
    } catch (e) {
      setError(
        e instanceof Error && /[\u3400-\u9fff]/.test(e.message)
          ? e.message
          : '操作未完成。请核对备份、浏览器存储权限和网络后重试。',
      )
    } finally {
      setProgress('')
    }
  }

  function inspect(file?: File) {
    setSource(file?.name ?? '')
    setReport(undefined)
    setPreview(undefined)
    void run(file ? '正在校验备份' : '正在读取本机档案', async () => {
      const archive = file
        ? await readBackup(file, (done, total) => setProgress('校验照片 ' + done + ' / ' + total))
        : await localSnapshot()
      if (!file) setLocal(archive)
      if (cloud) {
        const plan = await planImport(archive, sampleNames)
        include(!!plan.settings)
        setPreview(plan)
      }
    })
  }

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    inspect()
    return () => el.close()
  }, [])

  function exportFiles() {
    if (!local) return
    void run('正在准备本机备份', async () => {
      const backup = await makeBackup(local, (done, total) => setProgress('打包照片 ' + done + ' / ' + total))
      download(backup)
      setExported(true)
    })
  }

  function migrate() {
    if (!cloud || !preview || busy || overLimit) return
    void run('正在导入私密草稿', async () => {
      const result = await importLocal(pending, settings, (done, total) =>
        setProgress('正在导入 ' + done + ' / ' + total),
      )
      setReport(result)
    })
  }

  return (
    <dialog
      ref={dialog}
      className="adm-transfer"
      aria-label="本地档案"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <h2>本地档案</h2>
        <button type="button" aria-label="关闭本地档案" disabled={busy} onClick={close}>
          <X />
        </button>
      </header>
      <div className="adm-body">
        <section>
          <div className="adm-between">
            <strong>当前浏览器{local && ' · ' + local.records.length + ' 张'}</strong>
            <button type="button" className="adm-btn" disabled={busy || !local} onClick={exportFiles}>
              <Download />
              导出本机备份
            </button>
          </div>
          <p className="adm-note">
            备份包含原图、缩略图、分类、日期、文字、封面设置和回收站。文件未加密，请离线妥善保管。
          </p>
          {exported && <p aria-live="polite">已请求下载，请确认 .cil 文件已保存。</p>}
          {!cloud && <p>启用云端并登录管理员账号后，可在这里导入备份。</p>}
        </section>
        {cloud && (
          <section>
            <div className="adm-between">
              <strong>导入云端</strong>
              <input
                ref={input}
                type="file"
                hidden
                accept=".cil"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) inspect(file)
                  e.target.value = ''
                }}
              />
              <button
                className="adm-btn"
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                选择备份文件
              </button>
            </div>
            <div className="adm-between">
              <span>{source || '使用当前浏览器的本地档案'}</span>
              {source && (
                <button disabled={busy} type="button" onClick={() => inspect()}>
                  改用本机档案
                </button>
              )}
            </div>
            {preview && !report && (
              <>
                <p>
                  可导入 {preview.uploads.length} 张，其中 {preview.uploads.filter((p) => p.deleted).length}{' '}
                  张保留在回收站。
                </p>
                {!!preview.uploads.length && <Photos uploads={preview.uploads} />}
                {preview.settings && (
                  <label className="adm-inline">
                    <input
                      type="checkbox"
                      checked={withSettings}
                      disabled={busy}
                      onChange={(e) => include(e.target.checked)}
                    />
                    同时导入封面与文案
                  </label>
                )}
                {settings && (
                  <p className="adm-note">
                    迁移 {settings.covers.length}{' '}
                    张本地封面及两段文案，会替换新版策展草稿。已发布内容和旧站策展保持原样。
                  </p>
                )}
                {overLimit && (
                  <p role="alert">封面最多 1000 张，每段文案最多 50000 字。请取消勾选，先导入照片。</p>
                )}
                {!!preview.skippedPhotos && <p>已跳过 {preview.skippedPhotos} 张示例照片。</p>}
                {!!preview.skippedNames && (
                  <p>有 {preview.skippedNames} 张照片的化名与示例人物相同，导入后请在照片库中重新关联。</p>
                )}
                <p className="adm-note">
                  原图会上传到私有存储。新照片仅保存为私密草稿，重复项不覆盖，示例内容不导入。本地档案会保留。
                </p>
              </>
            )}
            {report && (
              <div aria-live="polite">
                <strong>
                  本次保存 {report.saved} 张 · 重复 {report.duplicates.length} 张 · 失败{' '}
                  {report.failed.length} 项
                </strong>
                {!!report.duplicates.length && (
                  <details>
                    <summary>查看重复记录</summary>
                    {report.duplicates.map((message, i) => (
                      <p key={i}>{message}</p>
                    ))}
                  </details>
                )}
                {report.failed.map((item) => (
                  <p role="alert" key={item.id}>
                    {item.id === 'settings'
                      ? '封面与文案'
                      : preview?.uploads.find((p) => p.id === item.id)?.title}
                    　{item.message}
                  </p>
                ))}
                {!report.failed.length && <p>已完成。需要公开时，请到照片库核对并另行发布。</p>}
              </div>
            )}
          </section>
        )}
      </div>
      <footer>
        {error && <span role="alert">{error}</span>}
        {busy && (
          <span className="adm-inline" aria-live="polite">
            <LoaderCircle className="adm-spinner" />
            {progress}
          </span>
        )}
        <button type="button" className="adm-btn" onClick={close} disabled={busy}>
          关闭
        </button>
        {cloud && preview && (!report || failures.size > 0) && (
          <button
            type="button"
            className="adm-btn adm-primary"
            disabled={busy || overLimit || (!pending.length && !settings)}
            onClick={migrate}
          >
            {report ? '重试失败项' : '导入私密草稿'}
          </button>
        )}
      </footer>
    </dialog>
  )
}

export default function Transfer({ cloud }: { cloud: boolean }) {
  const [opened, open] = useState(false)
  return (
    <>
      <button type="button" onClick={() => open(true)}>
        <Archive />
        本地档案
      </button>
      {opened && <TransferDialog cloud={cloud} close={() => open(false)} />}
    </>
  )
}
