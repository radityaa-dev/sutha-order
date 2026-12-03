'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, ReceiptText } from 'lucide-react'
import { readHistory, type HistoryEntry } from '../../lib/customer/history-store'
import { ORDER_STATUS_LABEL } from '../../lib/labels'
import { formatRupiah } from '../../lib/format'
import { cn } from '../../lib/utils'

interface SnapshotRow {
  accessToken: string
  orderCode: string
  shortNumber: number | null
  status: string
  paymentStatus: string
  channel: string
  total: number
  createdAt: string
}

const JAKARTA_DATETIME = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/**
 * Layar 9 wireframe: Riwayat / Status Pesanan.
 *
 * Tidak ada akun pelanggan: daftar token pesanan disimpan di perangkat dan
 * status terbaru diambil dari server. Bila perangkat kosong, tampilkan
 * ajakan memesan — bukan layar kosong tanpa arah.
 */
export function OrderHistoryList({ menuHref = '/pesan' }: { menuHref?: string }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [rows, setRows] = useState<SnapshotRow[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    // Riwayat disimpan per mode (kunci berbeda); gabungkan untuk tampilan.
    const all = [...readHistory('sutha-history-online:v1')]
    // Kunci per meja hanya diketahui dari perangkat; pindai semua kunci riwayat.
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i)
        if (key && key.startsWith('sutha-history-table:')) {
          all.push(...readHistory(key))
        }
      }
    } catch {
      /* storage diblokir: pakai yang sudah terbaca */
    }

    const unique = new Map<string, HistoryEntry>()
    for (const entry of all) unique.set(entry.accessToken, entry)
    const list = Array.from(unique.values()).slice(0, 20)
    setEntries(list)

    if (list.length === 0) {
      setLoading(false)
      return
    }

    try {
      const res = await fetch('/api/orders/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokens: list.map((e) => e.accessToken) }),
      })
      const data = res.ok ? await res.json() : null
      setRows(Array.isArray(data?.orders) ? data.orders : [])
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-[14px] text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat pesanan…
      </div>
    )
  }

  // Snapshot bisa melewatkan token yang tidak dikenal; sisipkan metadata lokal.
  const byToken = new Map(rows.map((r) => [r.accessToken, r]))
  const merged = entries.map((entry) => {
    const server = byToken.get(entry.accessToken)
    return {
      accessToken: entry.accessToken,
      orderCode: server?.orderCode ?? entry.orderCode,
      shortNumber: server?.shortNumber ?? entry.shortNumber,
      status: server?.status ?? entry.status,
      total: server?.total ?? null,
      createdAt: server?.createdAt ?? entry.createdAt,
      mode: entry.mode,
    }
  })

  if (merged.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <ReceiptText className="h-7 w-7 text-ink-faint" strokeWidth={1.5} />
        <p className="type-title text-[17px] text-ink">Belum ada pesanan di perangkat ini</p>
        <p className="max-w-[34ch] text-[13px] leading-relaxed text-ink-muted">
          Pesanan yang Anda buat dari perangkat ini akan muncul di sini beserta statusnya.
        </p>
        <Link
          href={menuHref}
          className="mt-1 flex h-11 items-center rounded-full bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_58%,#7C3F0E_100%)] px-5 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_6px_16px_-6px_rgb(110_58_12/0.5)] transition-transform duration-150 ease-out active:scale-[0.98]"
        >
          Lihat menu
        </Link>
      </div>
    )
  }

  return (
    <ul className="space-y-2">
      {merged.map((row) => {
        const open = !['completed', 'cancelled', 'expired', 'tidak_diambil'].includes(row.status)
        return (
          <li key={row.accessToken}>
            <Link
              href={`/order/${row.accessToken}`}
              prefetch={false}
              className="glass-card flex items-center gap-3 rounded-[18px] px-4 py-3 transition-[background-color,box-shadow,transform] duration-150 ease-out hover:shadow-[0_10px_26px_-16px_rgb(58_29_13/0.45)] active:scale-[0.99]"
            >
              <div className="min-w-0 flex-1">
                <p className="type-money text-[16px] font-semibold text-ink">
                  {row.shortNumber !== null ? `#${String(row.shortNumber).padStart(3, '0')}` : row.orderCode}
                </p>
                <p className="text-[12px] text-ink-muted">
                  {JAKARTA_DATETIME.format(new Date(row.createdAt))} WIB · {row.mode === 'table' ? 'Meja' : 'Online'}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={cn(
                    'inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold',
                    open
                      ? 'bg-[var(--brand-100)] text-[var(--brand-700)]'
                      : 'bg-white/70 text-ink-muted'
                  )}
                >
                  {ORDER_STATUS_LABEL[row.status as keyof typeof ORDER_STATUS_LABEL] ?? row.status}
                </span>
                {row.total !== null && (
                  <p className="type-money mt-1 text-[13px] text-ink-muted">{formatRupiah(row.total)}</p>
                )}
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
