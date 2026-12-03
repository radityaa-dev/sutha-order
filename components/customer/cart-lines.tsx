'use client'

import { Button } from '../ui/button'
import { Minus, Plus, Trash2, Pencil } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import type { CartItem } from '../../lib/store'
import { ItemSheet } from './item-sheet'

interface CartLinesProps {
  items: CartItem[]
  /** Menu lengkap, untuk membuka ulang detail saat mengubah baris. */
  menusById?: Record<string, any>
  updateQty: (lineId: string, delta: number) => void
  removeItem: (lineId: string) => void
  setLine?: (patch: Omit<CartItem, 'lineId'>, lineId: string) => void
  disabled?: boolean
}

/**
 * Daftar baris keranjang. Tiap baris menampilkan add-on, catatan, harga
 * satuan, stepper, serta aksi Edit dan Hapus. Edit membuka detail menu dengan
 * nilai yang sudah terisi; Hapus langsung menghapus baris.
 */
export function CartLines({
  items,
  menusById = {},
  updateQty,
  removeItem,
  setLine,
  disabled = false,
}: CartLinesProps) {
  return (
    <div className="space-y-3">
      {items.map((i) => {
        const menu = menusById[i.id]
        const canEdit = !!menu && !!setLine

        return (
          <div
            key={i.lineId}
            data-testid="cart-line"
            className="rounded-[var(--radius-sm)] border border-[var(--line)] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-ink">{i.name}</p>
                {i.modifiers.length > 0 && (
                  <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">
                    {i.modifiers.map((m) => m.option_name).join(', ')}
                  </p>
                )}
                {i.notes && (
                  <p className="mt-0.5 text-[13px] italic leading-snug text-ink-muted">{i.notes}</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-[var(--danger)]"
                onClick={() => removeItem(i.lineId)}
                disabled={disabled}
                aria-label={`Hapus ${i.name}`}
                data-testid="cart-remove"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </Button>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="type-money text-[14px] text-ink-muted">{formatRupiah(i.price)}</p>
                {canEdit && (
                  <ItemSheet
                    menu={menu}
                    editing={i}
                    onSave={setLine}
                    disabled={disabled}
                  >
                    <button
                      type="button"
                      disabled={disabled}
                      data-testid="cart-edit"
                      className="mt-1 flex h-11 items-center gap-1 text-[13px] font-medium text-[var(--brand-700)] disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                      Edit
                    </button>
                  </ItemSheet>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => updateQty(i.lineId, -1)}
                  disabled={disabled}
                  aria-label={`Kurangi ${i.name}`}
                >
                  <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                </Button>
                <span className="type-money w-8 text-center text-[16px] font-semibold text-ink">
                  {i.qty}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => updateQty(i.lineId, 1)}
                  disabled={disabled}
                  aria-label={`Tambah ${i.name}`}
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
