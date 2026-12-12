import assert from 'node:assert/strict'
import test from 'node:test'
import { connection } from '../src/cloud/config.ts'

const config = {
  VITE_SUPABASE_URL: 'https://childhood.example.org/',
  VITE_PUBLIC_ARCHIVE_URL: 'https://childhood.example.org/functions/v1/archive/',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_1234567890',
}
test('只有完整的公开配置可以启用云端', () => {
  assert.equal(connection({}), null)
  for (const name of Object.keys(config)) assert.throws(() => connection({ ...config, [name]: '' }))
  const values = connection({ ...config, VITE_OTHER: 'unrelated' })
  assert.deepEqual(values, {
    url: 'https://childhood.example.org',
    key: config.VITE_SUPABASE_PUBLISHABLE_KEY,
    archive: 'https://childhood.example.org/functions/v1/archive',
  })
})
test('阻止服务端密钥、特权令牌及带凭据的地址进入公开构建', () => {
  const jwt = (role: string) => 'a.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.b'
  for (const key of ['sb_secret_test_1234567890', jwt('service_role'), jwt('authenticated'), 'invalid']) {
    assert.throws(() => connection({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: key }))
  }
  assert.ok(connection({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: jwt('anon') }))
  for (const url of [
    'http://childhood.example.org',
    'https://name@childhood.example.org',
    'https://childhood.example.org/?token=fake',
  ]) {
    assert.throws(() => connection({ ...config, VITE_PUBLIC_ARCHIVE_URL: url }))
  }
})
