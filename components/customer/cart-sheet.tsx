'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useCartStore } from '../../lib/store'
import { useCartUi } from '../../lib/cart-ui'
import { formatRupiah } from '../../lib/format'
import { Button } from '../ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useState } from 'react'
import { cn } from '../../lib/utils'

/**
 * Keranjang + checkout pelanggan.
 * Dua metode: bayar online (Xendit) atau bayar tunai di kasir.
 * Open bill dihapus dari alur pelanggan — hanya kasir yang memakainya.
 */
export function CartSheet({ token }: { token: string }) {
  const { items, updateQty, removeItem, clearCart } = useCartStore()
  const { open, setOpen } = useCartUi()
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [servingMethod, setServingMethod] = useState('ambil_sendiri')
  const [paymentMode, setPaymentMode] = useState<'bayar_sekarang' | 'tunai_kasir'>('bayar_sekarang')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0)
  const count = items.reduce((sum, i) => sum + i.qty, 0)

  // Tutup keranjang otomatis bila kosong.
  useEffect(() => {
    if (count === 0) setOpen(false)
  }, [count, setOpen])

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return toast.error('Nama wajib diisi')
    if (items.length === 0) return toast.error('Keranjang kosong')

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

  if (count === 0) return null

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto pb-24">
        <SheetHeader>
          <SheetTitle>Keranjang</SheetTitle>
          <p className="text-[12px] text-neutral-500">
            {count} item · {formatRupiah(subtotal)} (perkiraan)
          </p>
        </SheetHeader>

        <div className="my-4 space-y-3">
          {items.map((i) => (
            <div key={i.lineId} className="rounded-[var(--radius-sm)] border border-[var(--line)] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">{i.name}</p>
                  {i.modifiers.length > 0 && (
                    <p className="truncate text-[12px] text-ink-muted">
                      {i.modifiers.map((m) => m.option_name).join(', ')}
                    </p>
                  )}
                  {i.notes && <p className="truncate text-[12px] italic text-ink-muted">{i.notes}</p>}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 text-[var(--danger)]"
                  onClick={() => removeItem(i.lineId)}
                  aria-label="Hapus"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                </Button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[13px] text-ink-muted">{formatRupiah(i.price)}</span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => updateQty(i.lineId, i.qty - 1)}
                    aria-label="Kurangi"
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Button>
                  <span className="w-7 text-center text-[15px] font-semibold tabular-nums">{i.qty}</span>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => updateQty(i.lineId, i.qty + 1)}
                    aria-label="Tambah"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleCheckout} className="space-y-3 border-t border-[var(--line)] pt-4">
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
            <Label>Cara penyajian</Label>
            <select
              value={servingMethod}
              onChange={(e) => setServingMethod(e.target.value)}
              className="mt-1 h-11 w-full rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] px-2.5 text-[14px] outline-none focus-visible:border-[var(--brand-500)]"
            >
              <option value="ambil_sendiri">Makan di tempat</option>
              <option value="antar_meja">Antar ke meja</option>
              <option value="antar_gedung">Bungkus / bawa pulang</option>
            </select>
          </div>

          <div>
            <Label>Catatan (opsional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: tanpa es, pedas"
              rows={2}
              className="mt-1"
            />
          </div>

          <div>
            <p className="mb-1.5 text-[13px] font-medium text-ink">Cara bayar</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMode('bayar_sekarang')}
                className={cn(
                  'rounded-[var(--radius-sm)] border px-3 py-2.5 text-left text-[13px]',
                  paymentMode === 'bayar_sekarang'
                    ? 'border-[var(--brand-700)] bg-[var(--brand-100)]'
                    : 'border-[var(--line)] hover:bg-[var(--surface-sunken)]'
                )}
              >
                <span className="block font-semibold text-ink">Bayar online</span>
                <span className="block text-[11px] text-neutral-500">QRIS / e-wallet</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('tunai_kasir')}
                className={cn(
                  'rounded-[var(--radius-sm)] border px-3 py-2.5 text-left text-[13px]',
                  paymentMode === 'tunai_kasir'
                    ? 'border-[var(--brand-700)] bg-[var(--brand-100)]'
                    : 'border-[var(--line)] hover:bg-[var(--surface-sunken)]'
                )}
              >
                <span className="block font-semibold text-ink">Bayar di kasir</span>
                <span className="block text-[11px] text-neutral-500">Tunai</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] px-3 py-2.5">
            <span className="text-[13px] text-ink-muted">Perkiraan total</span>
            <span className="type-money text-[18px] font-bold text-ink">{formatRupiah(subtotal)}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-neutral-500">
            Total final dihitung server, termasuk pajak bila ada.
          </p>

          <Button type="submit" className="h-12 w-full rounded-[var(--radius-sm)] text-[15px] font-semibold" disabled={loading}>
            {loading ? 'Memproses...' : paymentMode === 'bayar_sekarang' ? 'Pesan & bayar' : 'Pesan & bayar di kasir'}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="text-[13px] font-medium text-ink">{children}</label>
}