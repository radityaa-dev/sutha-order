'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../../../components/ui/sheet'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Textarea } from '../../../components/ui/textarea'
import { CartLines } from '../../../components/customer/cart-lines'
import { formatRupiah } from '../../../lib/format'
import { cn } from '../../../lib/utils'
import { useCustomerCart } from '../../../lib/cart-context'
import type { ModeConfig } from '../../../lib/customer/mode-config'

/**
 * Keranjang + checkout untuk pelanggan QR meja.
 *
 * Satu sheet, dua pilihan bayar: bayar sekarang (Xendit) atau tunai di kasir.
 * Open bill tidak tersedia untuk pelanggan — hanya kasir yang memakainya.
 */
export function TableOrderClient({
  config,
  token,
  menusById,
  taxRate,
}: {
  config: ModeConfig
  token: string
  menusById: Record<string, any>
  taxRate: number
}) {
  const { store, ui } = useCustomerCart()
  const items = store((s) => s.items)
  const updateQty = store((s) => s.updateQty)
  const removeItem = store((s) => s.removeItem)
  const setLine = store((s) => s.setLine)
  const clearCart = store((s) => s.clearCart)
  const open = ui((s) => s.open)
  const setOpen = ui((s) => s.setOpen)

  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [servingMethod, setServingMethod] = useState('ambil_sendiri')
  const [paymentMode, setPaymentMode] = useState<'bayar_sekarang' | 'tunai_kasir'>('bayar_sekarang')
  const [loading, setLoading] = useState(false)

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0)
  const tax = taxRate > 0 ? Math.round((subtotal * taxRate) / 100) : 0
  const count = items.reduce((n, i) => n + i.qty, 0)

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    if (!name.trim()) {
      toast.error('Nama wajib diisi')
      return
    }
    if (items.length === 0) {
      toast.error('Keranjang kosong')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          name: name.trim(),
          notes: notes || '',
          serving_method: servingMethod,
          payment_mode: paymentMode,
          items: items.map((i) => ({
            menuId: i.id,
            qty: i.qty,
            notes: i.notes || '',
            optionIds: i.modifiers.map((m) => m.option_id),
          })),
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal membuat pesanan')

      clearCart()
      setOpen(false)
      // Navigasi penuh agar cookie/sesi tersinkron.
      window.location.assign(`/order/${data.access_token}`)
    } catch (err: any) {
      toast.error(err.message || 'Gagal membuat pesanan')
    } finally {
      setLoading(false)
    }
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
            {count === 0 ? 'Belum ada item' : `${count} item · ${config.headerSubLabel}`}
          </p>
        </SheetHeader>

        <form onSubmit={handleCheckout} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <p className="text-[15px] font-medium text-ink">Keranjang masih kosong</p>
                <p className="max-w-[30ch] text-[13px] text-ink-muted">
                  Pilih menu, lalu tekan Tambah untuk memasukkannya ke sini.
                </p>
              </div>
            ) : (
              <>
                <CartLines
                  items={items}
                  menusById={menusById}
                  updateQty={updateQty}
                  removeItem={removeItem}
                  setLine={setLine}
                />

                <div className="mt-4 space-y-3">
                  <div>
                    <label className="text-[13px] font-medium text-ink" htmlFor="customer-name">Nama pemesan</label>
                    <Input
                      id="customer-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder="Nama Anda"
                      className="mt-1 h-11 text-[15px]"
                    />
                  </div>

                  <div>
                    <label className="text-[13px] font-medium text-ink" htmlFor="serving-method">Cara penyajian</label>
                    <select
                      id="serving-method"
                      value={servingMethod}
                      onChange={(e) => setServingMethod(e.target.value)}
                      className="mt-1 h-11 w-full rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[15px] text-ink outline-none focus-visible:border-[var(--brand-500)]"
                    >
                      <option value="ambil_sendiri">Ambil di counter</option>
                      <option value="antar_meja">Antar ke meja</option>
                      <option value="antar_gedung">Diantar ke gedung</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[13px] font-medium text-ink" htmlFor="customer-notes">Catatan (opsional)</label>
                    <Textarea
                      id="customer-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Contoh: tanpa es, pedas"
                      rows={2}
                      className="mt-1 text-[15px]"
                    />
                  </div>

                  <div>
                    <p className="mb-1.5 text-[13px] font-medium text-ink">Cara bayar</p>
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Cara bayar">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('bayar_sekarang')}
                        aria-pressed={paymentMode === 'bayar_sekarang'}
                        className={cn(
                          'min-h-[44px] rounded-[var(--radius-sm)] border-2 px-3 py-2.5 text-left text-[14px] transition-colors',
                          paymentMode === 'bayar_sekarang'
                            ? 'border-[var(--brand-700)] bg-[var(--brand-100)]'
                            : 'border-[var(--line)] hover:bg-[var(--surface-sunken)]'
                        )}
                      >
                        <span className="block font-semibold text-ink">Bayar online</span>
                        <span className="block text-[12px] text-ink-faint">QRIS / e-wallet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('tunai_kasir')}
                        aria-pressed={paymentMode === 'tunai_kasir'}
                        className={cn(
                          'min-h-[44px] rounded-[var(--radius-sm)] border-2 px-3 py-2.5 text-left text-[14px] transition-colors',
                          paymentMode === 'tunai_kasir'
                            ? 'border-[var(--brand-700)] bg-[var(--brand-100)]'
                            : 'border-[var(--line)] hover:bg-[var(--surface-sunken)]'
                        )}
                      >
                        <span className="block font-semibold text-ink">Bayar di kasir</span>
                        <span className="block text-[12px] text-ink-faint">Tunai</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {items.length > 0 && (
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
                    {formatRupiah(subtotal + tax)}
                  </dd>
                </div>
              </dl>
              <p className="text-[12px] leading-relaxed text-ink-faint">
                Total final dihitung server, termasuk pajak bila ada.
              </p>
              <Button type="submit" size="lg" className="w-full text-[15px] font-semibold" disabled={loading}>
                {loading
                  ? 'Memproses...'
                  : paymentMode === 'bayar_sekarang'
                    ? 'Pesan & bayar'
                    : 'Pesan & bayar di kasir'}
              </Button>
            </div>
          )}
        </form>
      </SheetContent>
    </Sheet>
  )
}
