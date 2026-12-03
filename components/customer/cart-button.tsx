'use client'

import { ShoppingCart } from 'lucide-react'
import { useCustomerCart } from '../../lib/cart-context'

/**
 * Tombol keranjang di header. Jumlah item tampil sebagai lencana.
 * Memakai keranjang dari konteks layar, jadi aman dipakai di mode meja
 * maupun online tanpa saling mengisi.
 */
export function CartButton({ disabled = false }: { disabled?: boolean }) {
  const { store, ui } = useCustomerCart()
  const items = store((s) => s.items)
  const setOpen = ui((s) => s.setOpen)
  const count = items.reduce((n, i) => n + i.qty, 0)

  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      disabled={disabled}
      aria-label={`Buka keranjang, ${count} item`}
      data-testid="cart-button"
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] text-ink disabled:opacity-50"
    >
      <ShoppingCart className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--brand-700)] px-1 text-[11px] font-bold text-white">
        {count}
      </span>
    </button>
  )
}
