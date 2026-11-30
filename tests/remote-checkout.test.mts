import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSlots } from '../lib/remote/slots.ts'
import { MIN_LEAD_MINUTES, SLOT_MINUTES } from '../lib/remote/schedule.ts'

const NOW = new Date('2026-11-30T01:05:00.000Z') // Senin 08:05 WIB

function jakartaWeekday(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', weekday: 'long' }).format(
    new Date(iso),
  )
}

test('empty hours are unrestricted and yield slots', () => {
  const slots = buildSlots(NOW, {}, 1)
  assert.ok(slots.length > 90, `expected many slots, got ${slots.length}`)
})

test('null hours behave like unrestricted', () => {
  const slots = buildSlots(NOW, null, 1)
  assert.ok(slots.length > 0)
})

test('a closed day is excluded', () => {
  const hours = { senin: { open: '08:00', close: '12:00' } }
  const slots = buildSlots(NOW, hours, 2)
  assert.equal(slots.length, 14)
  for (const slot of slots) {
    assert.equal(jakartaWeekday(slot.iso), 'Monday', slot.iso)
  }
})

test('first slot is at least the lead time ahead', () => {
  const slots = buildSlots(NOW, {}, 1)
  assert.ok(slots.length > 0)
  const firstMs = new Date(slots[0].iso).getTime()
  assert.ok(firstMs - NOW.getTime() >= MIN_LEAD_MINUTES * 60_000)
})

test('every slot sits on the 15-minute Jakarta grid', () => {
  const slots = buildSlots(NOW, {}, 2)
  for (const slot of slots) {
    const jakartaMinutes = new Date(new Date(slot.iso).getTime() + 7 * 60 * 60_000).getUTCMinutes()
    assert.equal(jakartaMinutes % SLOT_MINUTES, 0, slot.iso)
    assert.equal(new Date(slot.iso).getUTCSeconds(), 0)
  }
})

test('slots ascend without duplicates and stay within the horizon', () => {
  const days = 2
  const slots = buildSlots(NOW, {}, days)
  const seen = new Set<string>()
  let prev = -Infinity
  const end = NOW.getTime() + days * 24 * 60 * 60_000
  for (const slot of slots) {
    const ms = new Date(slot.iso).getTime()
    assert.ok(ms > prev, `not ascending at ${slot.iso}`)
    prev = ms
    assert.ok(ms <= end, `past horizon at ${slot.iso}`)
    assert.equal(seen.has(slot.iso), false, `duplicate ${slot.iso}`)
    seen.add(slot.iso)
    assert.match(slot.label, /^\d{2}:\d{2}$/)
  }
})

test('includes a slot exactly at now + 20 minutes when it is on the grid', () => {
  const alignedNow = new Date('2026-11-30T01:10:00.000Z') // Senin 08:10 WIB
  const slots = buildSlots(alignedNow, {}, 1)
  assert.ok(
    slots.some((slot) => slot.iso === '2026-11-30T01:30:00.000Z'),
    'slot at the exact 20-minute lead boundary must be offered',
  )
})

test('excludes a slot at now + 19 minutes', () => {
  const now = new Date('2026-11-30T01:11:00.000Z') // Senin 08:11 WIB; 01:30Z is +19m
  const slots = buildSlots(now, {}, 1)
  assert.equal(
    slots.some((slot) => slot.iso === '2026-11-30T01:30:00.000Z'),
    false,
    'slot inside the 20-minute lead window must not be offered',
  )
})

test('every iso is a UTC Z string with a Jakarta quarter-hour minute', () => {
  const slots = buildSlots(NOW, {}, 2)
  assert.ok(slots.length > 0)
  for (const slot of slots) {
    assert.match(slot.iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    const jakartaMinutes = new Date(new Date(slot.iso).getTime() + 7 * 60 * 60_000).getUTCMinutes()
    assert.equal(jakartaMinutes % SLOT_MINUTES, 0, slot.iso)
  }
})

test('a day without a configured hours row yields no slots while a configured day does', () => {
  const hours = { senin: { open: '08:00', close: '12:00' } }
  const slots = buildSlots(NOW, hours, 2)
  const monday = slots.filter((slot) => jakartaWeekday(slot.iso) === 'Monday')
  const tuesday = slots.filter((slot) => jakartaWeekday(slot.iso) === 'Tuesday')
  assert.ok(monday.length > 0, 'configured Monday must still offer slots')
  assert.equal(tuesday.length, 0, 'unconfigured Tuesday must offer no slots')
})
