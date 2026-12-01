/**
 * Satu sumber aturan transisi status pesanan.
 * Dipakai oleh layar dapur, daftar order admin, dan API.
 * Definisi istilah ada di docs/glosarium.md.
 */

export type TransitionActor = 'kitchen' | 'admin'

/**
 * Transisi yang sah per status asal.
 * `cancelled` sengaja TIDAK di sini: pembatalan punya jalur sendiri
 * (lihat cancelOrder) karena menyangkut refund dan log.
 */
export const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ['cancelled'],
  menunggu_bayar_tunai: ['cancelled'],
  scheduled: ['cancelled'],
  paid: ['preparing', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
  expired: [],
  tidak_diambil: [],
}

/** Status yang boleh dibatalkan tanpa refund (belum ada uang masuk). */
export const CANCELLABLE_UNPAID = ['pending', 'menunggu_bayar_tunai', 'scheduled']

/** Status yang pembatalannya memerlukan penanganan refund. */
export const CANCELLABLE_PAID = ['paid', 'accepted', 'preparing', 'ready']

export function canTransition(current: string, next: string): boolean {
  return VALID_TRANSITIONS[current]?.includes(next) ?? false
}

/** Alasan pembatalan wajib diisi agar jejaknya bisa diaudit. */
export const CANCEL_REASON_MIN = 3
