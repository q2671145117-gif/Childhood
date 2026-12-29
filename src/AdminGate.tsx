import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft } from 'lucide-react'
import { refreshAdmin, signIn, useAdminLibrary } from './store'
import Admin from './Admin'
import { AdminPreviews } from './AdminImage'
import Transfer from './Transfer'
import './login.css'

export default function AdminGate() {
  const { cloud, ready } = useAdminLibrary()
  const [busy, setBusy] = useState(cloud)
  const [admitted, admit] = useState(!cloud)
  const [paused, pause] = useState(false)
  const [warning, setWarning] = useState('')
  const report = (e: unknown) =>
    setWarning(
      e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : '连接失败，请检查网络后重试。',
    )
  useEffect(() => {
    if (!cloud) return
    // An earlier visit may have left a ready snapshot in memory. Wait for
    // this visit's check before mounting any private thumbnail.
    let generation = 0
    const check = async () => {
      const own = ++generation
      try {
        await refreshAdmin()
        if (own === generation) admit(true)
      } catch (error) {
        if (own !== generation) return
        admit(false)
        report(error)
      } finally {
        if (own === generation) {
          pause(false)
          setBusy(false)
        }
      }
    }
    // A page restored from the back/forward cache does not remount.
    // Hide the existing form while frozen, retaining edits and previews
    // when permission survives. Ordinary tab changes need no new reads.
    const hide = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      ++generation
      flushSync(() => pause(true))
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void check()
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    void check()
    return () => {
      ++generation
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
    }
  }, [cloud])
  if (!cloud || (ready && admitted))
    return (
      <>
        {paused && (
          <p className="empty" role="status">
            正在核对访问权限…
          </p>
        )}
        <div hidden={paused}>
          <AdminPreviews>
            <Admin />
          </AdminPreviews>
        </div>
      </>
    )
  return (
    <main className="admin">
      <div className="adm-shell">
        <div className="adm-between adm-top">
          <a href="#/">
            <ArrowLeft />
            返回网站
          </a>
          <Transfer cloud={false} />
        </div>
        <form
          className="adm-login"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            setBusy(true)
            setWarning('')
            try {
              await signIn(String(form.get('email')), String(form.get('password')))
              admit(true)
            } catch (error) {
              report(error)
            } finally {
              setBusy(false)
            }
          }}
        >
          <h1>照片管理</h1>
          <p className="adm-note">请使用原有的管理员账号登录云端照片库。</p>
          <label>
            管理员邮箱
            <input name="email" type="email" autoComplete="username" required />
          </label>
          <label>
            密码
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {warning && <p role="alert">{warning}</p>}
          <button type="submit" className="adm-btn adm-primary" disabled={busy}>
            {busy ? '正在连接…' : '登录'}
          </button>
        </form>
      </div>
    </main>
  )
}
