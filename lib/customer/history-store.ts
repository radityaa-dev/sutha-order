'use client'

import { MAX_HISTORY } from '../customer/mode-config'

/**
 * Riwayat pesanan pelanggan tanpa akun.
 *
 * Tidak ada login di sisi pelanggan, jadi daftar token disimpan di perangkat.
 * Yang disimpan hanya token dan metadata ringan untuk menggambar kartu sebelum
 * status terbaru diambil dari server. Status, total, dan nomor selalu diambil
 * ulang dari server; nilai simpanan hanya untuk render pertama.
 *
 * Semua akses dibungkus try/catch: localStorage bisa diblokir, penuh, atau
 * berisi data dari versi aplikasi lain. Kegagalan apa pun harus membuat
 * aplikasi tetap jalan, bukan error.
 */

export interface HistoryEntry {
  accessToken: string
  orderCode: string
  shortNumber: number | null
  mode: 'table' | 'online'
  createdAt: string
  /** Status terakhir yang diketahui, untuk render awal. */
  status: string
}

const VERSION = 1

interface Stored {
  v: number
  entries: HistoryEntry[]
}

function safeRead(key: string): Stored {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return { v: VERSION, entries: [] }
    const parsed = JSON.parse(raw) as Partial<Stored>
    if (!parsed || parsed.v !== VERSION || !Array.isArray(parsed.entries)) {
      return { v: VERSION, entries: [] }
    }
    const entries = parsed.entries.filter(
      (e): e is HistoryEntry =>
        !!e &&
        typeof e.accessToken === 'string' &&
        typeof e.orderCode === 'string' &&
        (e.mode === 'table' || e.mode === 'online') &&
        typeof e.createdAt === 'string' &&
        typeof e.status === 'string'
    )
    return { v: VERSION, entries }
  } catch {
    // Data rusak atau storage diblokir: mulai dari kosong, jangan melempar.
    return { v: VERSION, entries: [] }
  }
}

function safeWrite(key: string, stored: Stored): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(stored))
  } catch {
    /* kuota penuh atau storage diblokir: riwayat tidak tersimpan, aplikasi tetap jalan */
  }
}

export function readHistory(key: string): HistoryEntry[] {
  if (typeof window === 'undefined') return []
  return safeRead(key).entries
}

/** Tambahkan pesanan ke depan daftar; token yang sama tidak diduplikasi. */
export function rememberOrder(key: string, entry: HistoryEntry): void {
  if (typeof window === 'undefined') return
  const stored = safeRead(key)
  const rest = stored.entries.filter((e) => e.accessToken !== entry.accessToken)
  safeWrite(key, { v: VERSION, entries: [entry, ...rest].slice(0, MAX_HISTORY) })
}

/** Perbarui status tersimpan tanpa mengubah urutan. */
export function updateHistoryStatus(key: string, accessToken: string, status: string): void {
  if (typeof window === 'undefined') return
  const stored = safeRead(key)
  const next = stored.entries.map((e) =>
    e.accessToken === accessToken ? { ...e, status } : e
  )
  safeWrite(key, { v: VERSION, entries: next })
}

export function forgetOrder(key: string, accessToken: string): void {
  if (typeof window === 'undefined') return
  const stored = safeRead(key)
  safeWrite(key, {
    v: VERSION,
    entries: stored.entries.filter((e) => e.accessToken !== accessToken),
  })
}
