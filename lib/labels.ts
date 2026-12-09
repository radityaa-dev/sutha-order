import type { Order } from './types'

/**
 * Satu sumber label status untuk seluruh aplikasi.
 * Setiap layar (pelanggan, kasir, dapur, admin, layar antrean, struk, riwayat)
 * mengambil teks dari sini — jangan menulis label langsung di komponen.
 * Definisi tiap istilah ada di docs/glosarium.md.
 */

export type BadgeTone = 'neutral' | 'info' | 'warning' | 'brand' | 'success' | 'danger'

export interface StatusStyle {
  label: string
  tone: BadgeTone
  /** Warna badge Tailwind siap pakai, konsisten di semua layar. */
  className: string
}

export const ORDER_STATUS_LABEL: Record<Order['order_status'], string> = {
  pending: 'Menunggu pembayaran',
  menunggu_bayar_tunai: 'Menunggu bayar di kasir',
  scheduled: 'Menunggu jadwal',
  paid: 'Dibayar',
  accepted: 'Diterima dapur',
  preparing: 'Sedang dibuat',
  ready: 'Siap diambil',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  expired: 'Kedaluwarsa',
  tidak_diambil: 'Tidak diambil',
}

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: 'Belum dibayar',
  paid: 'Lunas',
  failed: 'Pembayaran gagal',
  expired: 'Kedaluwarsa',
  amount_mismatch: 'Nominal tidak sesuai',
  refund_pending: 'Menunggu pengembalian dana',
}

export const PAYMENT_MODE_LABEL: Record<string, string> = {
  bayar_sekarang: 'Bayar sekarang',
  open_bill: 'Open bill (kasir)',
  tunai_kasir: 'Bayar di kasir',
}

export const SERVING_METHOD_LABEL: Record<string, string> = {
  ambil_sendiri: 'Ambil di counter',
  antar_meja: 'Diantar ke meja',
  antar_gedung: 'Diantar ke gedung',
}

export const OPEN_BILL_STATUS_LABEL: Record<string, string> = {
  none: 'Tidak ada tagihan terbuka',
  pending_approval: 'Menunggu persetujuan',
  approved: 'Disetujui',
}

export const CHANNEL_LABEL: Record<string, string> = {
  table_qr: 'QR Meja',
  remote: 'Online',
  pos: 'Kasir',
}

/**
 * Nama meja yang siap tampil.
 * Admin mengisi nama meja "Meja 1"; penanda "Meja" ditambahkan di sini hanya
 * bila namanya belum memuatnya, supaya tidak tampil "Meja Meja 1".
 */
export function tableLabel(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return 'Meja'
  return /^meja\b/i.test(trimmed) ? trimmed : `Meja ${trimmed}`
}

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  xendit_online: 'Xendit online',
  cash: 'Tunai',
  qris_manual: 'QRIS manual',
  qris_xendit: 'QRIS',
  transfer: 'Transfer',
  edc_card: 'Kartu EDC',
}

/** Label metode bayar; nilai yang tak dikenal ditampilkan apa adanya. */
export function paymentMethodLabel(method: string | null | undefined): string {
  if (!method) return '—'
  return PAYMENT_METHOD_LABEL[method] ?? method
}

/** Label channel order; nilai yang tak dikenal ditampilkan apa adanya. */
export function channelLabel(channel: string | null | undefined): string {
  if (!channel) return '—'
  return CHANNEL_LABEL[channel] ?? channel
}

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-[var(--line)] text-ink-muted',
  info: 'border-[var(--brand-700)] text-[var(--brand-700)]',
  warning: 'border-[var(--warning)] text-[var(--warning)]',
  brand: 'border-[var(--brand-700)] text-[var(--brand-700)]',
  success: 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]',
  danger: 'border-[var(--danger)] text-[var(--danger)]',
}

/** Tone per status pesanan, dipakai badge di semua layar staf. */
export const ORDER_STATUS_TONE: Record<Order['order_status'], BadgeTone> = {
  pending: 'warning',
  menunggu_bayar_tunai: 'warning',
  scheduled: 'info',
  paid: 'warning',
  accepted: 'warning',
  preparing: 'brand',
  ready: 'success',
  completed: 'neutral',
  cancelled: 'danger',
  expired: 'neutral',
  tidak_diambil: 'danger',
}

export function orderStatusStyle(status: string): StatusStyle {
  const key = status as Order['order_status']
  const tone = ORDER_STATUS_TONE[key] ?? 'neutral'
  return {
    label: ORDER_STATUS_LABEL[key] ?? status,
    tone,
    className: TONES[tone],
  }
}

export function paymentStatusLabel(status: string | null | undefined): string {
  if (!status) return '—'
  return PAYMENT_STATUS_LABEL[status] ?? status
}

export function orderStatusLabel(status: string | null | undefined): string {
  if (!status) return '—'
  return ORDER_STATUS_LABEL[status as Order['order_status']] ?? status
}

/** Langkah tampilan untuk stepper pelanggan, sudah memakai label baku. */
export const ORDER_STEPS = [
  { key: 'accepted', label: ORDER_STATUS_LABEL.accepted },
  { key: 'preparing', label: ORDER_STATUS_LABEL.preparing },
  { key: 'ready', label: ORDER_STATUS_LABEL.ready },
  { key: 'completed', label: ORDER_STATUS_LABEL.completed },
] as const

/** Pesanan online menunggu jadwal sebelum masuk antrean dapur. */
export const REMOTE_ORDER_STEPS = [
  { key: 'scheduled', label: ORDER_STATUS_LABEL.scheduled },
  ...ORDER_STEPS,
] as const

export const TABLE_STEP_INDEX: Record<string, number> = {
  pending: -1,
  menunggu_bayar_tunai: -1,
  accepted: 0,
  preparing: 1,
  ready: 2,
  completed: 3,
}

export const REMOTE_STEP_INDEX: Record<string, number> = {
  pending: -1,
  menunggu_bayar_tunai: -1,
  scheduled: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  completed: 4,
}
