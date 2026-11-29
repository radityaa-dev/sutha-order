export const WEEKDAYS = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu']
export const SLOT_MINUTES = 15
export const MIN_LEAD_MINUTES = 20

const JAKARTA_TIME_ZONE = 'Asia/Jakarta'
const JAKARTA_OFFSET_MS = 7 * 60 * 60_000
const SLOT_MS = SLOT_MINUTES * 60_000

const WEEKDAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
}

const jakartaPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: JAKARTA_TIME_ZONE,
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const jakartaClockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: JAKARTA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function parseHourMinute(value: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!match) return null
  return { hour: Number(match[1]), minute: Number(match[2]) }
}

export function isWithinHours(date: Date, hoursJson: unknown): boolean {
  if (Number.isNaN(date.getTime())) return false
  if (!hoursJson || typeof hoursJson !== 'object' || Array.isArray(hoursJson)) return true
  const hours = hoursJson as Record<string, unknown>
  if (Object.keys(hours).length === 0) return true

  const parts = jakartaPartsFormatter.formatToParts(date)
  const weekdayName = parts.find((part) => part.type === 'weekday')?.value
  const weekdayIndex = weekdayName ? WEEKDAY_INDEX[weekdayName] : undefined
  if (weekdayIndex === undefined) return true

  const dayHours = hours[WEEKDAYS[weekdayIndex]]
  if (!dayHours || typeof dayHours !== 'object' || Array.isArray(dayHours)) return false
  const range = dayHours as Record<string, unknown>
  if (typeof range.open !== 'string' || typeof range.close !== 'string') return false

  const open = parseHourMinute(range.open)
  const close = range.close === '24:00' ? { hour: 24, minute: 0 } : parseHourMinute(range.close)
  if (!open || !close) return false

  const hour = Number(parts.find((part) => part.type === 'hour')?.value)
  const minute = Number(parts.find((part) => part.type === 'minute')?.value)
  const localMinute = (hour === 24 ? 0 : hour) * 60 + minute
  const openMinute = open.hour * 60 + open.minute
  const closeMinute = close.hour * 60 + close.minute
  if (openMinute > closeMinute) {
    return localMinute >= openMinute || localMinute < closeMinute
  }
  return localMinute >= openMinute && localMinute < closeMinute
}

export function nextSlotIso(now: Date, minutes: number): string {
  const earliest = now.getTime() + minutes * 60_000
  const roundedJakarta = Math.ceil((earliest + JAKARTA_OFFSET_MS) / SLOT_MS) * SLOT_MS
  return new Date(roundedJakarta - JAKARTA_OFFSET_MS).toISOString()
}

export function isSlotIso(value: string, now: Date, hoursJson: unknown): boolean {
  const slot = new Date(value)
  if (Number.isNaN(slot.getTime()) || slot.toISOString() !== value) return false
  if (slot.getTime() < now.getTime() + MIN_LEAD_MINUTES * 60_000) return false
  if (new Date(slot.getTime() + JAKARTA_OFFSET_MS).getUTCMinutes() % SLOT_MINUTES !== 0) return false
  if (slot.getUTCSeconds() !== 0 || slot.getUTCMilliseconds() !== 0) return false
  return isWithinHours(slot, hoursJson)
}

export function releaseAtFor(scheduledForIso: string, minutes = MIN_LEAD_MINUTES): string {
  return new Date(new Date(scheduledForIso).getTime() - minutes * 60_000).toISOString()
}

export function formatJakartaTime(iso: string): string {
  const parts = jakartaClockFormatter.formatToParts(new Date(iso))
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00'
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00'
  return `${hour === '24' ? '00' : hour}:${minute}`
}
