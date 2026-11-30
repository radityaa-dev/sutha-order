'use client'

import { useState } from 'react'
import { RowActions } from './row-actions'
import { ConfirmDialog } from './confirm-dialog'
import { ActionIcons } from './action-icons'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { Printer, PackageCheck } from 'lucide-react'
import { toast } from 'sonner'
import { printOrder } from '@/lib/print/thermal'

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

  function handleCancel() {
    setLoading(true)
    onAction(order, 'cancelled')
    setShowCancel(false)
    setLoading(false)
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
            { label: 'Lihat Detail', icon: ActionIcons.Detail, onClick: () => {} },
            ...(isRemoteHandoff ? [{
              label: 'Serahkan',
              icon: PackageCheck,
              onClick: () => setShowHandoff(true),
            }] : []),
            ...(['paid', 'accepted', 'preparing'].includes(order.order_status) ? [{
              label: 'Batalkan Order',
              icon: ActionIcons.Cancel,
              destructive: true,
              onClick: () => setShowCancel(true)
            }] : [])
          ]}
        />
      </div>

      <ConfirmDialog
        open={showCancel}
        onOpenChange={setShowCancel}
        onConfirm={handleCancel}
        title="Batalkan Order"
        description={`Yakin batalkan order ${order.order_code}?`}
        loading={loading}
      />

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
