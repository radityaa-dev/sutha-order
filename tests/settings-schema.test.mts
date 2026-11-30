import test from 'node:test'
import assert from 'node:assert/strict'
import { remoteSettingsInputSchema } from '../lib/remote/settings-schema.ts'

const valid = {
  online_ordering_enabled: true,
  opening_hours: {
    senin: { open: '08:00', close: '21:00' },
    minggu: { open: '09:00', close: '18:00' },
  },
  max_active_online_orders: 20,
  pickup_hold_minutes: 30,
  prep_estimate_minutes: 15,
}

test('accepts a valid settings payload', () => {
  assert.equal(remoteSettingsInputSchema.safeParse(valid).success, true)
})

test('rejects out-of-range capacity', () => {
  assert.equal(remoteSettingsInputSchema.safeParse({ ...valid, max_active_online_orders: 0 }).success, false)
  assert.equal(remoteSettingsInputSchema.safeParse({ ...valid, max_active_online_orders: 201 }).success, false)
})

test('rejects out-of-range hold minutes', () => {
  assert.equal(remoteSettingsInputSchema.safeParse({ ...valid, pickup_hold_minutes: 0 }).success, false)
})

test('rejects an impossible opening time', () => {
  const bad = { ...valid, opening_hours: { senin: { open: '25:00', close: '21:00' } } }
  assert.equal(remoteSettingsInputSchema.safeParse(bad).success, false)
})

test('allows 24:00 as a closing time', () => {
  const late = { ...valid, opening_hours: { senin: { open: '08:00', close: '24:00' } } }
  assert.equal(remoteSettingsInputSchema.safeParse(late).success, true)
})

test('rejects unknown keys', () => {
  assert.equal(remoteSettingsInputSchema.safeParse({ ...valid, extra: 1 }).success, false)
})
