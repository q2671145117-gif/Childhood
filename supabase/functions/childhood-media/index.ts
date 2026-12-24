import { createHandler } from './handler.ts'
import { privateBucket } from './oss.ts'

function required(name: string) {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw Error('缺少服务端配置 ' + name)
  return value
}
const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default
Deno.serve(
  createHandler({
    origin: new URL(required('SUPABASE_URL')).origin,
    serverKey: key || required('SUPABASE_SERVICE_ROLE_KEY'),
    publicKey: publishable || required('SUPABASE_ANON_KEY'),
    oss: privateBucket(
      required('PHOTO_OSS_REGION'),
      required('PHOTO_OSS_BUCKET'),
      required('PHOTO_OSS_KEY_ID'),
      required('PHOTO_OSS_KEY_SECRET'),
    ),
  }),
)
