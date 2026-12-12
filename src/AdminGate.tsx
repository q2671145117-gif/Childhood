import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { refreshAdmin, signIn, useAdminLibrary } from './store'
import Admin from './Admin'
import Transfer from './Transfer'
import './login.css'

export default function AdminGate() {
  const { cloud, ready } = useAdminLibrary()
  const [busy, setBusy] = useState(cloud)
  const [warning, setWarning] = useState('')
  const report = (e: unknown) =>
    setWarning(
      e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : '连接失败，请检查网络后重试。',
    )
  useEffect(() => {
    if (cloud)
      void refreshAdmin()
        .catch(report)
        .finally(() => setBusy(false))
  }, [cloud])
  if (!cloud || ready) return <Admin />
  return (
    <div className="admin">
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
    </div>
  )
}
