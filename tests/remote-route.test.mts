import test from 'node:test'
import assert from 'node:assert/strict'
import { remoteOrderSchema } from '../lib/order-schema.ts'

test('remote schema requires Indonesian phone and agreed policy', () => {
  const base = { name: 'Budi', phone: '081234567890', items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }], pickupMode: 'asap', agreed: true }
  assert.equal(remoteOrderSchema.safeParse(base).success, true)
  assert.equal(remoteOrderSchema.safeParse({ ...base, phone: '123' }).success, false)
  assert.equal(remoteOrderSchema.safeParse({ ...base, agreed: false }).success, false)
  assert.equal(remoteOrderSchema.safeParse({ ...base, pickupMode: 'scheduled' }).success, false)
})

test('schedule requires a valid slot', () => {
  const slot = { name: 'Budi', phone: '081234567890', items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }], pickupMode: 'scheduled', agreed: true }
  assert.equal(remoteOrderSchema.safeParse({ ...slot, scheduledFor: 'nope' }).success, false)
})

test('scheduled pickup accepts an ISO slot', () => {
  const slot = {
    name: 'Budi',
    phone: '081234567890',
    items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }],
    pickupMode: 'scheduled',
    agreed: true,
    scheduledFor: '2026-11-30T10:15:00.000Z',
  }
  const result = remoteOrderSchema.safeParse(slot)
  assert.equal(result.success, true)
  if (result.success) {
    assert.equal(result.data.scheduledFor, '2026-11-30T10:15:00.000Z')
  }
})

test('agreed is mandatory', () => {
  const body = {
    name: 'Budi',
    phone: '081234567890',
    items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }],
    pickupMode: 'asap',
  }
  assert.equal(remoteOrderSchema.safeParse(body).success, false)
})

test('empty items are rejected', () => {
  const body = { name: 'Budi', phone: '081234567890', items: [], pickupMode: 'asap', agreed: true }
  assert.equal(remoteOrderSchema.safeParse(body).success, false)
})

test('notes longer than 200 characters are rejected', () => {
  const body = {
    name: 'Budi',
    phone: '081234567890',
    items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }],
    pickupMode: 'asap',
    agreed: true,
    notes: 'x'.repeat(201),
  }
  assert.equal(remoteOrderSchema.safeParse(body).success, false)
})
