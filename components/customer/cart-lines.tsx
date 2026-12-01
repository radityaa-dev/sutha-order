'use client'

import { Button } from '../ui/button'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import { CartItem } from '../../lib/store'

interface CartLinesProps {
  items: CartItem[]
  updateQty: (lineId: string, delta: number) => void
  removeItem: (lineId: string) => void
}

/** Daftar baris keranjang; dipakai sheet meja dan sheet pesan online. */
export function CartLines({ items, updateQty, removeItem }: CartLinesProps) {
  return (
    <div className="my-4 space-y-3">
      {items.map((i) => (
        <div key={i.lineId} className="rounded-[var(--radius-sm)] border border-[var(--line)] p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-ink">{i.name}</p>
              {i.modifiers.length > 0 && (
                <p className="truncate text-[13px] text-ink-muted">
                  {i.modifiers.map((m) => m.option_name).join(', ')}
                </p>
              )}
              {i.notes && <p className="truncate text-[13px] italic text-ink-muted">{i.notes}</p>}
            </div>
            {/* Hapus dipisah dari stepper qty supaya tidak salah tekan. */}
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 text-[var(--danger)]"
              onClick={() => removeItem(i.lineId)}
              aria-label={`Hapus ${i.name}`}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="type-money text-[14px] text-ink-muted">{formatRupiah(i.price)}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                onClick={() => updateQty(i.lineId, i.qty - 1)}
                aria-label={`Kurangi ${i.name}`}
              >
                <Minus className="h-4 w-4" strokeWidth={1.75} />
              </Button>
              <span className="type-money w-8 text-center text-[16px] font-semibold text-ink">{i.qty}</span>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                onClick={() => updateQty(i.lineId, i.qty + 1)}
                aria-label={`Tambah ${i.name}`}
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
