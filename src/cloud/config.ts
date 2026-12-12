// Shared by Vite before bundling and the browser. A partially connected site
// must never silently switch a real upload into the local demo library.
export function connection(env: Record<string, string | undefined>) {
  const url = (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const key = (env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()
  const archive = (env.VITE_PUBLIC_ARCHIVE_URL || '').trim().replace(/\/+$/, '')
  if (!url && !key && !archive) return null
  if (!url || !key || !archive) throw Error('请同时配置 Supabase URL、公开密钥和公开档案地址。')
  for (const value of [url, archive]) {
    try {
      const u = new URL(value)
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
      if (
        (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) ||
        u.username ||
        u.password ||
        /[?#\s\\]/.test(value) ||
        (value === url && u.pathname !== '/')
      )
        throw Error()
    } catch {
      throw Error('公开连接地址须使用不含凭据、查询参数和片段的 HTTPS 地址。')
    }
  }
  let safe = /^sb_publishable_[a-zA-Z0-9_-]{12,}$/.test(key)
  if (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) {
    try {
      safe = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
    } catch {
      safe = false
    }
  }
  if (!safe) throw Error('构建已停止，仅允许 publishable 或 anon 公开密钥。')
  return { url, key, archive }
}
