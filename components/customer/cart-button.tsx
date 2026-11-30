'use client'

import { useCartStore } from '../../lib/store'
import { useCartUi } from '../../lib/cart-ui'
import { ShoppingCart } from 'lucide-react'

/**
 * Tombol keranjang di pojok kanan atas layar menu.
 * Store dan state sheet bisa diganti agar keranjang meja dan pesan online
 * tidak berbagi isi.
 */
export function CartButton({
  store = useCartStore,
  ui = useCartUi,
}: {
  store?: typeof useCartStore
  ui?: typeof useCartUi
}) {
  const items = store((s) => s.items)
  const setOpen = ui((s) => s.setOpen)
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
