'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet'
import { Button } from '../ui/button'
import { CartLines } from './cart-lines'
import { formatRupiah } from '../../lib/format'
import { useCustomerCart } from '../../lib/cart-context'
import type { ModeConfig } from '../../lib/customer/mode-config'

export interface CartSummary {
  subtotal: number
  taxRate: number
}

/**
 * Langkah 1 dari alur pelanggan: ringkasan keranjang.
 *
 * Menampilkan baris (dengan Edit/Hapus), subtotal, pajak bila tarif > 0, dan
 * satu tombol "Lanjut Checkout". Checkout sendiri ada di sheet terpisah supaya
 * tiap layar punya satu aksi utama.
 */
export function CartSheet({
  config,
  menusById,
  taxRate,
  onCheckout,
}: {
  config: ModeConfig
  menusById: Record<string, any>
  taxRate: number
  onCheckout: () => void
}) {
  const { store, ui } = useCustomerCart()
  const items = store((s) => s.items)
  const updateQty = store((s) => s.updateQty)
  const removeItem = store((s) => s.removeItem)
  const setLine = store((s) => s.setLine)
  const open = ui((s) => s.open)
  const setOpen = ui((s) => s.setOpen)

  const { subtotal, tax, total } = useMemo(() => {
    const sub = items.reduce((sum, i) => sum + i.price * i.qty, 0)
    const t = taxRate > 0 ? Math.round((sub * taxRate) / 100) : 0
    return { subtotal: sub, tax: t, total: sub + t }
  }, [items, taxRate])

  const empty = items.length === 0

  function handleCheckout() {
    if (empty) {
      toast.error('Keranjang masih kosong.')
      return
    }
    setOpen(false)
    onCheckout()
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        data-testid="cart-sheet"
        className="flex max-h-[90vh] flex-col rounded-t-[var(--radius-lg)] p-0"
      >
        <SheetHeader className="shrink-0 border-b border-[var(--line)] p-4">
          <SheetTitle className="type-title text-[18px] text-ink">Keranjang</SheetTitle>
          <p className="text-[13px] text-ink-muted">
            {empty
              ? 'Belum ada item'
              : `${items.reduce((n, i) => n + i.qty, 0)} item · ${config.headerSubLabel}`}
          </p>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {empty ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <p className="text-[15px] font-medium text-ink">Keranjang masih kosong</p>
              <p className="max-w-[30ch] text-[13px] text-ink-muted">
                Pilih menu, lalu tekan Tambah untuk memasukkannya ke sini.
              </p>
            </div>
          ) : (
            <CartLines
              items={items}
              menusById={menusById}
              updateQty={updateQty}
              removeItem={removeItem}
              setLine={setLine}
            />
          )}
        </div>

        {!empty && (
          <div className="shrink-0 space-y-3 border-t border-[var(--line)] bg-[var(--surface)] p-4">
            <dl className="space-y-1.5 text-[14px]">
              <div className="flex justify-between">
                <dt className="text-ink-muted">Subtotal</dt>
                <dd className="type-money text-ink">{formatRupiah(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-muted">
                  {taxRate > 0 ? `Pajak & biaya layanan (${taxRate}%)` : 'Pajak & biaya layanan'}
                </dt>
                <dd className="type-money text-ink">
                  {taxRate > 0 ? formatRupiah(tax) : 'Tanpa pajak dan biaya layanan'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-[var(--line)] pt-1.5">
                <dt className="font-semibold text-ink">Total</dt>
                <dd className="type-display type-money text-[19px] font-semibold text-ink">
                  {formatRupiah(total)}
                </dd>
              </div>
            </dl>

            <Button
              size="lg"
              className="w-full text-[15px] font-semibold"
              onClick={handleCheckout}
              data-testid="lanjut-checkout"
            >
              Lanjut Checkout
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
