import {
  MIN_LEAD_MINUTES,
  SLOT_MINUTES,
  formatJakartaTime,
  isWithinHours,
  nextSlotIso,
} from './schedule.ts'

export interface PickupSlot {
  iso: string
  label: string
}

const SLOT_MS = SLOT_MINUTES * 60_000
const DAY_MS = 24 * 60 * 60_000

/**
 * Slot pengambilan terjadwal untuk dropdown checkout.
 *
 * Mulai dari slot pertama yang memenuhi `MIN_LEAD_MINUTES`, lalu maju per
 * 15 menit sampai `days` hari ke depan. Hanya slot yang jatuh di dalam jam buka
 * (Asia/Jakarta) yang diikutkan. Nilai `iso` selalu string UTC berakhiran `Z`
 * agar lolos `z.string().datetime()` di skema server.
 */
export function buildSlots(now: Date, hoursJson: unknown, days = 7): PickupSlot[] {
  const endMs = now.getTime() + days * DAY_MS
  const firstMs = new Date(nextSlotIso(now, MIN_LEAD_MINUTES)).getTime()

  const slots: PickupSlot[] = []
  const seen = new Set<string>()

  for (let ms = firstMs; ms <= endMs; ms += SLOT_MS) {
    const iso = new Date(ms).toISOString()
    if (seen.has(iso)) continue
    const slotDate = new Date(ms)
    if (!isWithinHours(slotDate, hoursJson)) continue
    seen.add(iso)
    slots.push({ iso, label: formatJakartaTime(iso) })
  }

  return slots
}
