/**
 * Satu tempat untuk semua perbedaan antara mode meja dan mode online.
 *
 * Komponen pelanggan menerima prop `mode` dan membaca konfigurasi dari sini.
 * Jangan menulis `mode === 'table' ? ... : ...` yang tersebar di komponen:
 * perbedaan perilaku harus terlihat di satu berkas ini.
 */

import { tableLabel } from '../labels'

export type CustomerMode = 'table' | 'online'

export interface PaymentOption {
  /** Nilai yang dikirim ke server sebagai payment_mode. */
  value: 'bayar_sekarang' | 'tunai_kasir'
  title: string
  description: string
}

export interface ModeConfig {
  mode: CustomerMode
  /** Label konteks di header: "Meja 7" atau "Pesan Online". */
  headerLabel: string
  /** Sub-label di bawah judul header. */
  headerSubLabel: string
  /** Mode ini boleh memilih bayar tunai di kasir? */
  allowsCash: boolean
  /** Mode ini memerlukan nomor WhatsApp? */
  requiresPhone: boolean
  /** Mode ini memerlukan jadwal ambil? */
  requiresSchedule: boolean
  /** Tombol tambah & checkout aktif? (mode online ikut jam buka) */
  canOrder: boolean
  /** Opsi pembayaran yang ditampilkan, sudah berurutan. */
  paymentOptions: PaymentOption[]
  /** Teks bantu di bawah pilihan penyajian. */
  servingHint: string | null
  /** Tujuan tombol "Pesan Lagi" dan "Kembali ke Menu". */
  menuHref: string
  /** Kunci keranjang di localStorage. */
  cartKey: string
  /** Token meja untuk mode meja; null untuk pesanan online. */
  tableToken: string | null
  /** Kunci penyimpanan riwayat pesanan di perangkat. */
  historyKey: string
}

const PAY_NOW: PaymentOption = {
  value: 'bayar_sekarang',
  title: 'Bayar Sekarang',
  description: 'QRIS, e-wallet, atau virtual account. Kamu diarahkan ke halaman pembayaran aman Xendit.',
}

const PAY_CASH: PaymentOption = {
  value: 'tunai_kasir',
  title: 'Bayar Tunai di Kasir',
  description: 'Tunjukkan nomor pesanan ke kasir.',
}

export const SERVING_HINT_TABLE =
  'Saat ramai, ambil pesananmu di counter ketika nomor dipanggil. Saat santai, kami antar ke mejamu.'

const MAX_HISTORY = 20

/** Kunci keranjang per meja, supaya meja berbeda tidak saling mengisi. */
export function tableCartKey(tableToken: string): string {
  return `sutha-cart-table:${tableToken}`
}

export function tableHistoryKey(tableToken: string): string {
  return `sutha-history-table:${tableToken}:v1`
}

export const ONLINE_CART_KEY = 'sutha-cart-online:v1'
export const ONLINE_HISTORY_KEY = 'sutha-history-online:v1'

export { MAX_HISTORY }

export function modeConfig(
  mode: CustomerMode,
  opts: { tableToken?: string | null; tableName?: string | null; open?: boolean } = {}
): ModeConfig {
  const tableToken = opts.tableToken ?? ''
  const open = opts.open ?? true

  if (mode === 'table') {
    return {
      mode,
      headerLabel: 'Sutha Corner',
      headerSubLabel: tableLabel(opts.tableName),
      allowsCash: true,
      requiresPhone: false,
      requiresSchedule: false,
      canOrder: true,
      paymentOptions: [PAY_NOW, PAY_CASH],
      servingHint: SERVING_HINT_TABLE,
      menuHref: `/m/${tableToken}`,
      cartKey: tableCartKey(tableToken),
      tableToken,
      historyKey: tableHistoryKey(tableToken),
    }
  }

  return {
    mode,
    headerLabel: 'Pesan Online',
    headerSubLabel: 'Ambil di Sutha Corner',
    allowsCash: false,
    requiresPhone: true,
    requiresSchedule: true,
    canOrder: open,
    paymentOptions: [PAY_NOW],
    servingHint: null,
    menuHref: '/pesan',
    cartKey: ONLINE_CART_KEY,
    tableToken: null,
    historyKey: ONLINE_HISTORY_KEY,
  }
}
