'use client'

import { useState } from 'react'
import { DetailSheet } from './item-sheet'
import { Button } from '../ui/button'
import { Plus } from 'lucide-react'
import { useCustomerCart } from '../../lib/cart-context'
import type { CustomerMenu } from '../../lib/customer/menu-data'

/**
 * Tombol tambah pada kartu menu (Layar 1 → Layar 2).
 * Menu habis: label "Habis", tidak bisa ditekan.
 * Toko tutup: tombol tetap tampil tetapi nonaktif, dengan alasannya.
 */
export function AddButton({
  menu,
  disabled = false,
  disabledHint = 'Toko sedang tutup',
}: {
  menu: CustomerMenu
  disabled?: boolean
  disabledHint?: string
}) {
  const { store } = useCustomerCart()
  const addItem = store((s) => s.addItem)
  const [detail, setDetail] = useState<{ menu: CustomerMenu } | null>(null)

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

  return (
    <>
      <Button
        className="min-w-[104px] px-4 text-[14px] font-semibold"
        disabled={disabled}
        title={disabled ? disabledHint : undefined}
        data-testid="add-button"
        onClick={() => setDetail({ menu })}
      >
        <Plus className="mr-1.5 h-4 w-4" strokeWidth={1.75} aria-hidden />
        Tambah
      </Button>

      {detail && (
        <DetailSheet
          menu={detail.menu}
          disabled={disabled}
          onClose={() => setDetail(null)}
          onAdd={addItem}
        />
      )}
    </>
  )
}
