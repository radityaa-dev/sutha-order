'use client'

import { useRemoteCartStore } from '../../lib/store'
import { useRemoteCartUi } from '../../lib/cart-ui'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet'
import { Button } from '../ui/button'
import { CartLines } from './cart-lines'
import { formatRupiah } from '../../lib/format'

interface RemoteCartSheetProps {
  minutes: number
  activeOrders: number
  holdMinutes: number
  turnstileSiteKey?: string
}

/**
 * Sheet keranjang untuk pesan online.
 * Bentuk akhirnya (form nama, WA, jadwal, persetujuan) diisi di task berikutnya;
 * di sini keranjang dan subtotal sudah bisa dipakai.
 */
export function RemoteCartSheet({ minutes, activeOrders, holdMinutes }: RemoteCartSheetProps) {
  const { items, updateQty, removeItem } = useRemoteCartStore()
  const { open, setOpen } = useRemoteCartUi()

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-[var(--radius-lg)] p-4">
        <SheetHeader className="p-0">
          <SheetTitle className="type-title text-[18px] text-ink">Keranjang</SheetTitle>
        </SheetHeader>
        <p className="mt-1 text-[13px] text-ink-muted">
          Ambil di counter · estimasi {minutes} menit
          {activeOrders > 0 ? ` · ${activeOrders} pesanan online berjalan` : ''}
        </p>

        <CartLines items={items} updateQty={updateQty} removeItem={removeItem} />

        <div className="mt-2 flex items-baseline justify-between border-t border-[var(--line)] pt-3">
          <span className="text-[13px] text-ink-muted">Subtotal</span>
          <span className="type-display type-money text-[20px] text-ink">{formatRupiah(subtotal)}</span>
        </div>

        <p className="mt-1 text-[12px] text-ink-faint">
          Pesanan ditahan {holdMinutes} menit setelah siap.
        </p>

        <Button
          className="mt-3 h-12 w-full rounded-[var(--radius-sm)] text-[15px] font-semibold"
          disabled
        >
          Lanjut ke pembayaran
        </Button>
      </SheetContent>
    </Sheet>
  )
}
