'use client'

import { useEffect, useState } from 'react'
import { ActiveOrderBanner, type ActiveOrder } from './active-order-banner'

/**
 * Banner pesanan aktif untuk halaman meja.
 *
 * Sengaja di sisi klien: meja dipakai bergantian, dan pelanggan baru harus
 * melihat meja ini "seolah baru" — bukan pesanan orang sebelumnya. Daftar
 * kandidat dari server berisi data publik saja (nomor, status, total);
 * yang tampil hanya pesanan yang tercatat di riwayat perangkat ini.
 * Access token tidak pernah dikirim server: tautan memakai token milik
 * perangkat sendiri dari localStorage.
 */
export function ActiveOrdersBanner({ orders }: { orders: ActiveOrder[] }) {
  const [owned, setOwned] = useState<ActiveOrder[] | null>(null)

  useEffect(() => {
    // orderCode → accessToken milik perangkat ini.
    const tokensByCode = new Map<string, string>()
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i)
        if (!key || !key.startsWith('sutha-history-')) continue
        const raw = window.localStorage.getItem(key)
        if (!raw) continue
        const parsed = JSON.parse(raw) as {
          entries?: { accessToken?: unknown; orderCode?: unknown }[]
        }
        for (const e of parsed?.entries ?? []) {
          if (typeof e?.accessToken === 'string' && typeof e?.orderCode === 'string') {
            tokensByCode.set(e.orderCode, e.accessToken)
          }
        }
      }
    } catch {
      /* storage diblokir: anggap tidak ada pesanan milik perangkat ini */
    }
    setOwned(
      orders
        .filter((o) => tokensByCode.has(o.orderCode))
        .map((o) => ({ ...o, token: tokensByCode.get(o.orderCode) }))
    )
  }, [orders])

  // Render pertama (SSR & hidrasi) kosong: server tidak tahu pemilik perangkat.
  if (!owned || owned.length === 0) return null

  return (
    <div className="mt-2 space-y-1.5">
      {owned.map((o) => (
        <ActiveOrderBanner key={o.orderCode} order={o} />
      ))}
    </div>
  )
}
