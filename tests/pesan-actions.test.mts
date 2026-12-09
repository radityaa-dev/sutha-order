import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveRemoteSettings } from '../lib/remote/settings.ts'
import { isWithinHours } from '../lib/remote/schedule.ts'

test('missing columns degrade to defaults', () => {
  const result = resolveRemoteSettings(null, '42703')
  assert.deepEqual(result, {
    enabled: true,
    hours: null,
    maxActive: 20,
    holdMinutes: 30,
    estimateMinutes: 15,
    taxPercentage: 0,
    degraded: true,
  })
})

test('reads configured values without degrading', () => {
  const hours = { senin: { open: '08:00', close: '21:00' } }
  const result = resolveRemoteSettings({
    online_ordering_enabled: false,
    opening_hours: hours,
    max_active_online_orders: 5,
    pickup_hold_minutes: 10,
    prep_estimate_minutes: 7,
    tax_percentage: 11,
  })
  assert.deepEqual(result, {
    enabled: false,
    hours,
    maxActive: 5,
    holdMinutes: 10,
    estimateMinutes: 7,
    taxPercentage: 11,
    degraded: false,
  })
})

test('falls back per field when individual values are missing', () => {
  const result = resolveRemoteSettings({ online_ordering_enabled: true })
  assert.equal(result.enabled, true)
  assert.equal(result.hours, null)
  assert.equal(result.maxActive, 20)
  assert.equal(result.holdMinutes, 30)
  assert.equal(result.estimateMinutes, 15)
  assert.equal(result.taxPercentage, 0)
  assert.equal(result.degraded, false)
})

test('open state follows the configured hours', () => {
  const hours = { senin: { open: '08:00', close: '21:00' } }
  // 2026-11-30 is a Monday: 01:00Z = 08:00 WIB, 17:00Z = 00:00 WIB next day
  assert.equal(isWithinHours(new Date('2026-11-30T01:00:00.000Z'), hours), true)
  assert.equal(isWithinHours(new Date('2026-11-30T17:00:00.000Z'), hours), false)
})
