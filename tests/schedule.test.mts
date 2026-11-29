import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseHourMinute,
  isWithinHours,
  isSlotIso,
  nextSlotIso,
  releaseAtFor,
  formatJakartaTime,
} from '../lib/remote/schedule.ts'

test('parses Indonesian store hours', () => {
  assert.deepEqual(parseHourMinute('08:30'), { hour: 8, minute: 30 })
  assert.equal(parseHourMinute('24:00'), null)
})

test('checks minutes against per-day hours in Asia/Jakarta', () => {
  const hours = {
    senin: { open: '08:00', close: '21:00' },
    minggu: { open: '09:00', close: '18:00' },
  }
  assert.equal(isWithinHours(new Date('2026-11-30T01:00:00.000Z'), hours), true)
  assert.equal(isWithinHours(new Date('2026-11-30T00:59:00.000Z'), hours), false)
})

test('treats missing or empty hours as open', () => {
  assert.equal(isWithinHours(new Date('2026-11-30T01:00:00.000Z'), {}), true)
  assert.equal(isWithinHours(new Date('2026-11-30T01:00:00.000Z'), null), true)
})

test('close of 24:00 runs to midnight but not past it', () => {
  const hours = {
    senin: { open: '08:00', close: '24:00' },
    selasa: { open: '08:00', close: '21:00' },
  }
  assert.equal(isWithinHours(new Date('2026-11-30T16:59:00.000Z'), hours), true)
  assert.equal(isWithinHours(new Date('2026-11-30T17:00:00.000Z'), hours), false)
})

test('handles overnight windows that wrap past midnight', () => {
  const hours = {
    senin: { open: '18:00', close: '02:00' },
    selasa: { open: '08:00', close: '21:00' },
  }
  assert.equal(isWithinHours(new Date('2026-11-30T13:00:00.000Z'), hours), true)
  assert.equal(isWithinHours(new Date('2026-11-30T18:00:00.000Z'), hours), false)
})

test('applies each weekday row to its own Jakarta day', () => {
  const seninOnly = { senin: { open: '18:00', close: '02:00' } }
  assert.equal(isWithinHours(new Date('2026-11-30T13:00:00.000Z'), seninOnly), true)
  assert.equal(isWithinHours(new Date('2026-11-30T18:00:00.000Z'), seninOnly), false)

  const withSelasaRow = {
    senin: { open: '18:00', close: '02:00' },
    selasa: { open: '00:00', close: '02:00' },
  }
  assert.equal(isWithinHours(new Date('2026-11-30T18:00:00.000Z'), withSelasaRow), true)
})

test('slot is at least 20 minutes away and aligned to 15 minutes', () => {
  assert.equal(
    isSlotIso('2026-11-30T01:30:00.000Z', new Date('2026-11-30T01:05:00.000Z'), {}),
    true,
  )
  assert.equal(
    isSlotIso('2026-11-30T01:15:00.000Z', new Date('2026-11-30T01:05:00.000Z'), {}),
    false,
  )
})

test('accepts a slot exactly at the 20 minute lead boundary', () => {
  assert.equal(
    isSlotIso('2026-11-30T01:30:00.000Z', new Date('2026-11-30T01:10:00.000Z'), {}),
    true,
  )
  assert.equal(
    isSlotIso('2026-11-30T01:30:00.000Z', new Date('2026-11-30T01:11:00.000Z'), {}),
    false,
  )
})

test('rejects misaligned or fractional-second slots', () => {
  const now = new Date('2026-11-30T01:05:00.000Z')
  assert.equal(isSlotIso('2026-11-30T01:31:00.000Z', now, {}), false)
  assert.equal(isSlotIso('2026-11-30T01:30:30.000Z', now, {}), false)
})

test('rounds the next slot up to a 15-minute boundary', () => {
  assert.equal(
    nextSlotIso(new Date('2026-11-30T01:05:00.000Z'), 20),
    '2026-11-30T01:30:00.000Z',
  )
})

test('release is 20 minutes before scheduled time', () => {
  assert.equal(releaseAtFor('2026-11-30T01:30:00.000Z'), '2026-11-30T01:10:00.000Z')
})

test('formats target time in Jakarta timezone', () => {
  assert.equal(formatJakartaTime('2026-11-30T01:30:00.000Z'), '08:30')
})
