import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(
  new URL('../app/api/admin/orders/handoff/route.ts', import.meta.url),
  'utf8'
)

test('handoff route uses the pickup code RPC and cashier permission', () => {
  assert.match(src, /p_pickup_code/)
  assert.match(src, /status: 400/)
  assert.match(src, /requireFeature\('pos', 'full'\)/)
})

test('handoff route never exposes a customer phone', () => {
  assert.doesNotMatch(src, /customer_phone/)
})
