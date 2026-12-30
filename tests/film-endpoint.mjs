import assert from 'node:assert/strict'
import { createHandler } from '../supabase/functions/childhood-film/handler.ts'

// Run the same validation and readback as the real endpoint, without any
// cloud connection. The sole storage object and all RPC replies are in RAM.
export async function accepted(file, type) {
  const origin = 'https://film.example.invalid'
  const saved = globalThis.fetch
  let stored
  const handle = createHandler({
    origin,
    serverKey: 'unit',
    publicKey: 'unit',
    oss: {
      destination: 'unit.invalid',
      async put(_, body) {
        stored = Buffer.from(body)
        return new Response()
      },
      async get() {
        return new Response(stored, { headers: { 'Content-Length': stored.length } })
      },
    },
  })
  try {
    globalThis.fetch = async (url, { body }) => {
      assert(url.startsWith(origin + '/rest/v1/rpc/'))
      if (url.endsWith('childhood_film_save'))
        return Response.json({ draft: JSON.parse(body).p_name, version: crypto.randomUUID(), live: null })
      assert(url.endsWith('cms_is_admin') || url.endsWith('childhood_film_ready'))
      return Response.json(true)
    }
    const response = await handle(
      new Request(origin + '/childhood-film/upload', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer local.only.test',
          'Content-Type': type,
          'Content-Length': file.length,
          'x-film-version': crypto.randomUUID(),
        },
        body: file,
      }),
    )
    assert.equal(response.status, 200)
    assert.deepEqual(stored, file)
  } finally {
    globalThis.fetch = saved
  }
}
