import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRateLimit } from '../lib/rate-limit-db.ts'

function captureConsoleError(t: any): any[][] {
  const calls: any[][] = []
  const original = console.error
  console.error = (...args: any[]) => { calls.push(args) }
  t.after(() => { console.error = original })
  return calls
}

test('allows up to limit then denies within window', async () => {
  const calls: any[] = []
  const rpc = async (args: any) => { calls.push(args); return { data: { allowed: calls.length <= 3 }, error: null } }
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, false)
  assert.equal(calls[0].p_window_seconds, 60)
})
test('fails open when the RPC is unavailable', async (t) => {
  const logged = captureConsoleError(t)
  const rpc = async () => ({ data: null, error: new Error('offline') })
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
  assert.equal(logged.length, 1)
  assert.equal(logged[0][0], '[rate-limit] rpc error, failing open')
})
test('passes key, limit and rounded window to the RPC', async () => {
  const calls: any[] = []
  const rpc = async (args: any) => { calls.push(args); return { data: { allowed: true, remaining: 4 }, error: null } }
  const res = await checkRateLimit({ key: 'ip:2', limit: 5, windowMs: 1_500, rpc })
  assert.deepEqual(calls[0], { p_key: 'ip:2', p_limit: 5, p_window_seconds: 2 })
  assert.deepEqual(res, { allowed: true, remaining: 4 })
})
test('fails open when the RPC throws', async (t) => {
  const logged = captureConsoleError(t)
  const rpc = async () => { throw new Error('boom') }
  assert.deepEqual(await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc }), { allowed: true, remaining: 3 })
  assert.equal(logged.length, 1)
})
test('fails open when data is missing', async (t) => {
  const logged = captureConsoleError(t)
  const rpc = async () => ({ data: undefined, error: null })
  assert.deepEqual(await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc }), { allowed: true, remaining: 3 })
  assert.equal(logged.length, 1)
})
test('reports zero remaining when the RPC omits it', async () => {
  const rpc = async () => ({ data: { allowed: false }, error: null })
  assert.deepEqual(await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc }), { allowed: false, remaining: 0 })
})
