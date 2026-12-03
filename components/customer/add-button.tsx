'use client'

import { ItemSheet } from './item-sheet'
import { Button } from '../ui/button'
import { Plus } from 'lucide-react'
import { useCustomerCart } from '../../lib/cart-context'

/**
 * Tombol tambah pada kartu menu.
 * Menu habis: label "Habis", tidak bisa ditekan.
 * Toko tutup: tombol tetap tampil tetapi nonaktif, dengan alasannya.
 */
export function AddButton({
  menu,
  disabled = false,
  disabledHint = 'Toko sedang tutup',
}: {
  menu: any
  disabled?: boolean
  disabledHint?: string
}) {
  const { store } = useCustomerCart()
  const addItem = store((s) => s.addItem)

  if (!menu.is_available) {
    return (
      <span
        className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] px-3 py-2 text-[13px] font-semibold text-ink-muted"
        data-testid="menu-unavailable"
      >
        Habis
      </span>
    )
  }

  if (disabled) {
    return (
      <Button
        className="min-w-[104px] px-4 text-[14px] font-semibold"
        disabled
        title={disabledHint}
        data-testid="add-button-disabled"
      >
        <Plus className="mr-1.5 h-4 w-4" strokeWidth={1.75} aria-hidden />
        Tambah
      </Button>
    )
  }

  return (
    <ItemSheet menu={menu} onAdd={addItem}>
      <Button
        className="min-w-[104px] px-4 text-[14px] font-semibold"
        data-testid="add-button"
      >
        <Plus className="mr-1.5 h-4 w-4" strokeWidth={1.75} aria-hidden />
        Tambah
      </Button>
    </ItemSheet>
  )
}
