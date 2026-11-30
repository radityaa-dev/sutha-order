'use client'

import { useRemoteCartStore } from '../../lib/store'
import { useRemoteCartUi } from '../../lib/cart-ui'
import { ShoppingCart } from 'lucide-react'

/** Tombol keranjang khusus pesan online (keranjang terpisah dari QR meja). */
export function RemoteCartButton() {
  const items = useRemoteCartStore((s) => s.items)
  const setOpen = useRemoteCartUi((s) => s.setOpen)
  const count = items.reduce((n, i) => n + i.qty, 0)

  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Buka keranjang, ${count} item`}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] text-ink"
    >
      <ShoppingCart className="h-5 w-5" strokeWidth={1.75} />
      <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--brand-700)] px-1 text-[11px] font-bold text-white">
        {count}
      </span>
    </button>
  )
}
