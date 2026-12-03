/** Pembantu zona waktu dan rentang tanggal. Semua tampilan memakai Asia/Jakarta. */

export const JAKARTA = 'Asia/Jakarta'

/** Tanggal kalender WIB (YYYY-MM-DD) dari sebuah instan. */
export function jakartaDateKey(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

/** Awal hari WIB (YYYY-MM-DD) sebagai instan UTC. */
export function jakartaStartOfDay(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+07:00`)
}

/** Awal hari berikutnya WIB. */
export function jakartaEndOfDay(dateKey: string): Date {
  return new Date(jakartaStartOfDay(dateKey).getTime() + 86_400_000)
}

export type PeriodKey = 'today' | '7d' | '30d' | 'month' | 'custom'

export interface PeriodRange {
  key: PeriodKey
  from: Date
  to: Date
  label: string
}

/**
 * Rentang [from, to) dalam zona WIB.
 * `today` memakai tanggal berjalan; `custom` memakai tanggal yang dikirim.
 */
export function periodRange(
  key: PeriodKey,
  now = new Date(),
  custom?: { from: string; to: string }
): PeriodRange {
  const todayKey = jakartaDateKey(now)

  if (key === 'custom') {
    if (!custom?.from || !custom?.to) {
      throw new Error('Rentang kustom butuh tanggal awal dan akhir')
    }
    const from = jakartaStartOfDay(custom.from)
    const to = jakartaEndOfDay(custom.to)
    if (to <= from) throw new Error('Tanggal akhir harus setelah tanggal awal')
    return { key, from, to, label: `${custom.from} – ${custom.to}` }
  }

  if (key === 'today') {
    return {
      key,
      from: jakartaStartOfDay(todayKey),
      to: jakartaEndOfDay(todayKey),
      label: 'Hari ini',
    }
  }

  if (key === 'month') {
    const first = `${todayKey.slice(0, 7)}-01`
    return {
      key,
      from: jakartaStartOfDay(first),
      to: jakartaEndOfDay(todayKey),
      label: 'Bulan ini',
    }
  }

  const days = key === '30d' ? 29 : 6
  const startKey = jakartaDateKey(new Date(jakartaStartOfDay(todayKey).getTime() - days * 86_400_000))
  return {
    key,
    from: jakartaStartOfDay(startKey),
    to: jakartaEndOfDay(todayKey),
    label: key === '30d' ? '30 hari terakhir' : '7 hari terakhir',
  }
}
