import test from 'node:test'
import assert from 'node:assert/strict'
import { targetTime, sortByTargetTime, redactPhone } from '../lib/admin/order-time.ts'

test('remote target time uses the scheduled slot', () => {
  assert.equal(
    targetTime({ channel: 'remote', scheduled_for: '2026-11-30T01:30:00.000Z', accepted_at: '2026-11-30T00:00:00.000Z' }),
    '2026-11-30T01:30:00.000Z'
  )
})

test('table target time is accepted_at plus 30 minutes', () => {
  assert.equal(
    targetTime({ channel: 'table_qr', accepted_at: '2026-11-30T00:00:00.000Z' }),
    '2026-11-30T00:30:00.000Z'
  )
})

test('missing inputs return null', () => {
  assert.equal(targetTime({}), null)
  assert.equal(targetTime({ channel: 'remote' }), null)
  assert.equal(targetTime({ accepted_at: 'invalid' }), null)
})

test('sort by target ascending with null targets last', () => {
  const input = [
    { id: 'late', accepted_at: '2026-11-30T02:00:00.000Z' },
    { id: 'none', created_at: '2026-11-30T00:00:00.000Z' },
    { id: 'early', accepted_at: '2026-11-30T00:00:00.000Z' },
  ]
  assert.deepEqual(sortByTargetTime(input).map((o) => o.id), ['early', 'late', 'none'])
})

test('phone is redacted for non-admin callers', () => {
  const order = { customer_phone: '081234567890' }
  assert.equal(redactPhone(order, true).customer_phone, '081234567890')
  const redacted = redactPhone(order, false)
  assert.notEqual(redacted.customer_phone, order.customer_phone)
  assert.equal(redacted.customer_phone, '********7890')
})
