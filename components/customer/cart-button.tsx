'use client'

import { ShoppingCart } from 'lucide-react'
import { useCustomerCart } from '../../lib/cart-context'

/** Tombol keranjang di header meja dan pesan online (satu bentuk untuk kedua mode). */
export function CartButton({ disabled = false }: { disabled?: boolean }) {
  const { useStore, useUi } = useCustomerCart()
  const items = useStore((s) => s.items)
  const setOpen = useUi((s) => s.setOpen)
  const count = items.reduce((n, i) => n + i.qty, 0)

  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      disabled={disabled}
      aria-label={`Buka keranjang, ${count} item`}
      data-testid="cart-button"
      className="glass relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-ink transition-transform duration-150 ease-out hover:scale-[1.03] active:scale-95 disabled:opacity-50"
    >
      <ShoppingCart className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_100%)] px-1 text-[11px] font-bold text-white shadow-[0_3px_8px_-2px_rgb(110_58_12/0.55)]">
        {count}
      </span>
    </button>
  )
}
