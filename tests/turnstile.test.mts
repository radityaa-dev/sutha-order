import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyTurnstile } from '../lib/turnstile.ts'

function captureConsoleError(t: any): any[][] {
  const calls: any[][] = []
  const original = console.error
  console.error = (...args: any[]) => { calls.push(args) }
  t.after(() => { console.error = original })
  return calls
}

test('skips verification when secret is absent', async () => {
  delete process.env.TURNSTILE_SECRET_KEY
  assert.deepEqual(await verifyTurnstile(undefined), { ok: true, skipped: true })
})
test('rejects missing token when secret is configured', async () => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  const res = await verifyTurnstile(undefined)
  assert.equal(res.ok, false)
  assert.equal(res.skipped, false)
  delete process.env.TURNSTILE_SECRET_KEY
})
test('accepts a token when siteverify returns success', async (t) => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  t.after(() => { delete process.env.TURNSTILE_SECRET_KEY })

  const seen: any[] = []
  const fetchImpl = (async (url: any, init: any) => {
    seen.push({ url, init })
    return { json: async () => ({ success: true }) }
  }) as any

  assert.deepEqual(await verifyTurnstile('good-token', '1.2.3.4', fetchImpl), { ok: true, skipped: false })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify')
  assert.equal(seen[0].init.method, 'POST')
  assert.equal(seen[0].init.headers['Content-Type'], 'application/x-www-form-urlencoded')
  const body = new URLSearchParams(seen[0].init.body)
  assert.equal(body.get('secret'), 'secret')
  assert.equal(body.get('response'), 'good-token')
  assert.equal(body.get('remoteip'), '1.2.3.4')
})
test('rejects a token when siteverify returns failure', async (t) => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  t.after(() => { delete process.env.TURNSTILE_SECRET_KEY })

  const fetchImpl = (async () => ({ json: async () => ({ success: false }) })) as any
  assert.deepEqual(await verifyTurnstile('bad-token', undefined, fetchImpl), { ok: false, skipped: false })
})
test('omits remoteip when not provided', async (t) => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  t.after(() => { delete process.env.TURNSTILE_SECRET_KEY })

  let body: URLSearchParams | undefined
  const fetchImpl = (async (_url: any, init: any) => {
    body = new URLSearchParams(init.body)
    return { json: async () => ({ success: true }) }
  }) as any

  await verifyTurnstile('good-token', undefined, fetchImpl)
  assert.equal(body?.has('remoteip'), false)
})
test('fails closed when siteverify throws', async (t) => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  t.after(() => { delete process.env.TURNSTILE_SECRET_KEY })
  captureConsoleError(t)

  const fetchImpl = (async () => { throw new Error('network down') }) as any
  assert.deepEqual(await verifyTurnstile('good-token', undefined, fetchImpl), { ok: false, skipped: false })
})
