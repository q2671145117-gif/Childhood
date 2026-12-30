import assert from 'node:assert/strict'
import test from 'node:test'
import { checkPrints, deliverPrint, MediaFailure, UploadStop } from '../src/cloud/uploadReceipt.ts'

const failure = (n = 502, headers = {}) =>
  new MediaFailure('云端请求失败', new Response(null, { status: n, headers }))
const file = 'display.webp'
const success = new Set([file])
const absent = new Set(['thumb.webp'])
function session(put, list, canSendAgain = () => true) {
  const calls = [],
    notes = []
  const promise = deliverPrint({
    file,
    put: async (alt) => {
      calls.push(alt ? 'retry' : 'send')
      await put(alt)
    },
    list: async (alt) => {
      calls.push(alt ? 'otherList' : 'list')
      return list(alt)
    },
    update: (label) => notes.push(label),
    canSendAgain,
    wait: async () => {
      calls.push('wait')
    },
  })
  return { calls, notes, promise }
}
test('a successful upload makes no extra request, including for a metered visitor', async () => {
  const { calls, promise } = session(
    () => {},
    () => assert.fail(),
    () => false,
  )
  await promise
  assert.deepEqual(calls, ['send'])
})
test('the receipt takes precedence over a lost response', async () => {
  for (const error of [failure(), failure(504), new MediaFailure('连接失败')]) {
    const { calls, promise } = session(
      () => {
        throw error
      },
      () => success,
    )
    await promise
    assert.deepEqual(calls, ['send', 'wait', 'otherList'])
  }
})
test('only a missing receipt allows one retry and the final receipt is checked', async () => {
  let end = 0
  for (const recovered of [true, false]) {
    const { calls, promise } = session(
      () => {
        throw failure()
      },
      (other) => {
        if (!other) end++
        return !other && recovered ? success : absent
      },
    )
    if (recovered) await promise
    else
      await assert.rejects(
        promise,
        (e) => e instanceof UploadStop && e.message.includes('HTTP 502') && e.message.includes('展示图'),
      )
    assert.deepEqual(calls, ['send', 'wait', 'otherList', 'retry', 'wait', 'list'])
  }
  assert.equal(end, 2)
})
test('a failed check, Data Saver and a disconnected device never cause a blind re-upload', async () => {
  for (const can of [false, true]) {
    const { calls, promise } = session(
      () => {
        throw failure(503)
      },
      () => {
        if (can) throw failure(503)
        return absent
      },
      () => can,
    )
    await assert.rejects(promise, UploadStop)
    assert.deepEqual(calls, ['send', 'wait', 'otherList'])
  }
})
test('authorization, validation, quota, retry-after and OSS denials stop immediately', async () => {
  for (const e of [
    failure(401),
    failure(403),
    failure(409),
    failure(413),
    failure(415),
    failure(429),
    failure(502, { 'x-childhood-media': 'write-denied' }),
    failure(502, { 'x-childhood-media': 'read-rejected' }),
    failure(502, { 'x-childhood-media': 'read-limited' }),
    failure(503, { 'Retry-After': '50' }),
  ]) {
    const { calls, promise } = session(
      () => {
        throw e
      },
      () => assert.fail(),
    )
    await assert.rejects(promise)
    assert.deepEqual(calls, ['send'])
  }
  const unknown = failure(502, { 'X-Childhood-Media': 'malformed-not-safe' })
  assert.equal(unknown.step, undefined)
})
test('a lost first listing retries only the listing, without assuming an empty destination', async () => {
  let reads = 0
  const announce = () => {}
  const wait = async () => {}
  assert.equal(
    await checkPrints(
      async (alt) => {
        reads++
        if (!alt) throw failure()
        return success
      },
      announce,
      wait,
    ),
    success,
  )
  assert.equal(reads, 2)
  await assert.rejects(
    checkPrints(
      async () => {
        throw failure()
      },
      announce,
      wait,
    ),
    UploadStop,
  )
})
