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
