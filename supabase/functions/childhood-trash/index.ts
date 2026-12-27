import { createHandler } from './handler.ts'
import { trashBucket } from './oss.ts'

const env = (key: string) => Deno.env.get(key)?.trim() || ''
const key = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default
const publishable = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}').default
const deleteKey = env('PHOTO_TRASH_KEY_ID')
const deleteSecret = env('PHOTO_TRASH_KEY_SECRET')
const uploadKey = env('PHOTO_OSS_KEY_ID')
const uploadSecret = env('PHOTO_OSS_KEY_SECRET')

Deno.serve(
  createHandler({
    origin: new URL(env('SUPABASE_URL')).origin,
    serverKey: key || env('SUPABASE_SERVICE_ROLE_KEY'),
    publicKey: publishable || env('SUPABASE_ANON_KEY'),
    oss:
      !uploadKey || !uploadSecret || deleteKey === uploadKey || deleteSecret === uploadSecret
        ? null
        : trashBucket(env('PHOTO_OSS_REGION'), env('PHOTO_OSS_BUCKET'), deleteKey, deleteSecret),
  }),
)
