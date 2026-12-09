import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import { orderStatusLabel, PAYMENT_MODE_LABEL } from '../../lib/labels'

export interface ActiveOrder {
  orderCode: string
  shortNumber: number | null
  status: string
  paymentStatus: string
  paymentMode: string
  openBillStatus: string | null
  total: number
  createdAt: string
  token?: string
}

/**
 * Ringkasan pesanan aktif pelanggan pada meja ini.
 * Tujuannya: setelah menutup tab status, pelanggan tetap tahu pesanannya
 * masih berjalan dan bisa kembali ke halaman status.
 *
 * `token` opsional: banner dari riwayat perangkat sudah memegang access token,
 * jadi tidak perlu mengirim token lewat HTML. Tanpa token (mis. data lama),
 * tombol jatuh ke /order yang membaca riwayat perangkat sendiri.
 */
export function ActiveOrderBanner({ order }: { order: ActiveOrder }) {
  const isReady = order.status === 'ready'
  const awaitingCashier = order.paymentMode === 'tunai_kasir' && order.paymentStatus !== 'paid'
  const unpaid = order.paymentStatus !== 'paid'

  const label = awaitingCashier
    ? PAYMENT_MODE_LABEL.tunai_kasir
    : orderStatusLabel(order.status)

  return (
    <Link
      href={order.token ? `/order/${order.token}` : '/order'}
      prefetch={false}
      className={
        'glass-card flex min-h-[52px] items-center gap-3 rounded-2xl px-3 py-2 transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.99] ' +
        (isReady
          ? 'border-[var(--success)]/35 bg-[var(--success-soft)]/90'
          : '')
      }
    >
      <span
        className={
          'type-money text-[17px] font-semibold leading-none ' +
          (isReady ? 'text-[var(--success)]' : 'text-ink')
        }
      >
        {order.shortNumber ? `#${String(order.shortNumber).padStart(3, '0')}` : order.orderCode}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={
            'block text-[13px] font-medium ' +
            (isReady ? 'text-[var(--success)]' : 'text-ink')
          }
        >
          {label}
        </span>
        <span className="block text-[12px] text-ink-muted">
          {unpaid ? 'Belum dibayar' : 'Sudah dibayar'} · {formatRupiah(order.total)}
        </span>
      </span>
      <ChevronRight
        className={'h-4 w-4 shrink-0 ' + (isReady ? 'text-[var(--success)]' : 'text-ink-faint')}
        strokeWidth={1.75}
      />
    </Link>
  )
}