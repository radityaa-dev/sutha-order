'use client'

import { useState } from 'react'
import { RowActions } from './row-actions'
import { ActionIcons } from './action-icons'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { Printer, PackageCheck } from 'lucide-react'
import { toast } from 'sonner'
import { printOrder } from '@/lib/print/thermal'
import { CANCELLABLE_UNPAID, CANCELLABLE_PAID, CANCEL_REASON_MIN } from '@/lib/orders/transitions'
import { cancelUnpaidOrder } from '@/app/admin/(dashboard)/orders/actions'

export function OrderActions({
  order,
  onAction,
  onChanged,
}: {
  order: any
  onAction: (order: any, status: string) => void
  onChanged?: () => void
}) {
  const [showCancel, setShowCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [showHandoff, setShowHandoff] = useState(false)
  const [pickupCode, setPickupCode] = useState('')
  const [loading, setLoading] = useState(false)

  const isRemoteHandoff = order.channel === 'remote' && order.order_status === 'ready'

  const getNextAction = (status: string) => {
    switch (status) {
      case 'paid':
      case 'accepted': return { label: 'Mulai Dikerjakan', next: 'preparing', icon: ActionIcons.StartCooking }
      case 'preparing': return { label: 'Menu Selesai', next: 'ready', icon: ActionIcons.FinishCooking }
      case 'ready': return { label: 'Pesanan Selesai', next: 'completed', icon: ActionIcons.CompleteOrder }
      default: return null
    }
  }

  const action = getNextAction(order.order_status)

  async function handleCancel() {
    if (cancelReason.trim().length < CANCEL_REASON_MIN) return
    setLoading(true)
    try {
      await cancelUnpaidOrder(order.id, order.order_status, cancelReason.trim())
      toast.success('Pesanan dibatalkan')
      setShowCancel(false)
      setCancelReason('')
      onChanged?.()
    } catch (e: any) {
      toast.error(e.message || 'Gagal membatalkan pesanan')
    } finally {
      setLoading(false)
    }
  }
  async function handleHandoff() {
    if (!/^\d{4}$/.test(pickupCode.trim())) {
      toast.error('Kode ambil harus 4 digit')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/admin/orders/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, pickupCode: pickupCode.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Gagal menyerahkan pesanan')
      toast.success('Pesanan diserahkan')
      setShowHandoff(false)
      setPickupCode('')
      onChanged?.()
    } catch (e: any) {
      toast.error(e.message || 'Gagal menyerahkan pesanan')
    } finally {
      setLoading(false)
    }
  }

  async function handlePrint() {
    try {
      await printOrder(order)
      toast.success('Struk dikirim ke printer')
    } catch (e: any) {
      toast.error(e.message || 'Gagal mencetak struk')
    }
  }

  return (
    <>
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" size="icon-sm" onClick={handlePrint} aria-label="Cetak struk">
          <Printer className="h-4 w-4" />
        </Button>
        <RowActions
          primary={action ? {
            label: action.label,
            icon: action.icon,
            onClick: () => onAction(order, action.next),
            variant: 'default'
          } : undefined}
          items={[
            // Detail lengkap (item, pajak, status pembayaran) ada di Riwayat
            // Penjualan. Riwayat mencari lewat kolom q (order_code / nama).
            { label: 'Lihat Detail', icon: ActionIcons.Detail, onClick: () => window.location.assign(`/dashboard/history?q=${encodeURIComponent(order.order_code)}`) },
            ...(isRemoteHandoff ? [{
              label: 'Serahkan',
              icon: PackageCheck,
              onClick: () => setShowHandoff(true),
            }] : []),
            // Batalkan hanya untuk pesanan yang belum dibayar. Pesanan berbayar
            // wajib lewat Void di Kasir POS (PIN + alasan + log + refund).
            ...(CANCELLABLE_UNPAID.includes(order.order_status) ? [{
              label: 'Batalkan Pesanan',
              icon: ActionIcons.Cancel,
              destructive: true,
              onClick: () => setShowCancel(true)
            }] : []),
            ...(CANCELLABLE_PAID.includes(order.order_status) ? [{
              label: 'Void (lewat Kasir POS)',
              icon: ActionIcons.Cancel,
              destructive: true,
              onClick: () => toast.info('Pesanan sudah dibayar. Void dilakukan di Kasir POS agar refund dan log tercatat.')
            }] : [])
          ]}
        />
      </div>

      <Dialog open={showCancel} onOpenChange={setShowCancel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan pesanan</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-ink-muted">
            Pesanan {order.order_code} belum dibayar. Alasan wajib diisi agar jejaknya
            bisa diaudit.
          </p>
          <Input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Contoh: pelanggan membatalkan"
            className="h-11"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setShowCancel(false)}>Tutup</Button>
            <Button
              className="h-11"
              variant="destructive"
              onClick={handleCancel}
              disabled={loading || cancelReason.trim().length < CANCEL_REASON_MIN}
            >
              {loading ? 'Memproses...' : 'Batalkan Pesanan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showHandoff} onOpenChange={setShowHandoff}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Serahkan pesanan</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-ink-muted">
            Masukkan kode ambil 4 digit yang ditunjukkan pelanggan.
          </p>
          <Input
            value={pickupCode}
            onChange={(e) => setPickupCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
            inputMode="numeric"
            placeholder="0000"
            maxLength={4}
            className="h-11 text-center text-[18px] tracking-widest"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setShowHandoff(false)}>Batal</Button>
            <Button className="h-11" onClick={handleHandoff} disabled={loading || pickupCode.length !== 4}>
              {loading ? 'Memproses...' : 'Serahkan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
