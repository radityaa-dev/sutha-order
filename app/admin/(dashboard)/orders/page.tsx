'use client'

import { useEffect, useState } from 'react'
import { supabaseRealtime } from '../../../../lib/supabase/client'
import { toast } from 'sonner'
import { Badge } from '../../../../components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../../components/ui/tabs'
import { updateOrderStatus } from './actions'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/ui/table'
import { OrderActions } from '../../../../components/admin/order-actions'
import { ProblemPaymentsPanel } from '../../../../components/admin/problem-payments'
import { useCan } from '../../../../lib/use-permissions'
import { Input } from '../../../../components/ui/input'

const CHANNEL_FILTERS = [
  { value: '', label: 'Semua' },
  { value: 'table_qr', label: 'QR Meja' },
  { value: 'remote', label: 'Online' },
  { value: 'pos', label: 'Kasir' },
]

const CHANNEL_LABEL: Record<string, string> = {
  table_qr: 'QR Meja',
  remote: 'Online',
  pos: 'Kasir',
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([])
  const [channel, setChannel] = useState('')
  const [search, setSearch] = useState('')

  async function fetchOrders() {
    const params = new URLSearchParams()
    if (channel) params.set('channel', channel)
    if (search.trim()) params.set('q', search.trim())
    const res = await fetch(`/api/admin/orders?${params.toString()}`)
    const data = await res.json()
    if (res.ok) setOrders(data)
  }

  useEffect(() => {
    fetchOrders()
    const realtime = supabaseRealtime
      .channel('orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => fetchOrders())
      .subscribe()
    return () => { supabaseRealtime.removeChannel(realtime) }
  }, [channel, search])

  const handleStatusChange = async (order: any, nextStatus: string) => {
    try {
      await updateOrderStatus(order.id, order.order_status, nextStatus)
      toast.success('Status berhasil diubah')
      fetchOrders()
    } catch (err: any) {
      toast.error(err.message)
      fetchOrders()
    }
  }

  const activeOrders = orders
    .filter((o) => o.payment_status === 'paid' && !['completed', 'cancelled'].includes(o.order_status))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {CHANNEL_FILTERS.map((item) => (
          <button
            key={item.value || 'all'}
            type="button"
            onClick={() => setChannel(item.value)}
            className={
              'h-11 rounded-[var(--radius-sm)] px-3 text-[14px] font-medium ' +
              (channel === item.value
                ? 'bg-[var(--brand-700)] text-white'
                : 'bg-[var(--surface-sunken)] text-ink')
            }
          >
            {item.label}
          </button>
        ))}
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nomor / kode ambil / 4 digit WA"
          className="h-11 max-w-xs text-[14px]"
        />
      </div>

      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Antrean Dapur ({activeOrders.length})</TabsTrigger>
          <TabsTrigger value="all">Semua Riwayat</TabsTrigger>
          <TabsTrigger value="problems">Pembayaran Bermasalah</TabsTrigger>
        </TabsList>
        <TabsContent value="active">
          <OrderTable orders={activeOrders} onAction={handleStatusChange} onChanged={fetchOrders} />
        </TabsContent>
        <TabsContent value="all">
          <OrderTable orders={orders} onAction={handleStatusChange} onChanged={fetchOrders} />
        </TabsContent>
        <TabsContent value="problems">
          <ProblemPaymentsPanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function OrderTable({
  orders,
  onAction,
  onChanged,
}: {
  orders: any[]
  onAction: (order: any, status: string) => void
  onChanged: () => void
}) {
  // Pagar sebenarnya di server (requireFeature 'orders','full'); ini hanya
  // menyembunyikan tombol dari peran yang memang tidak berhak (temuan R18).
  const canEdit = useCan('orders', 'full')
  return (
    <div className="border rounded-[var(--radius-sm)] overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Waktu</TableHead>
              <TableHead>Kode</TableHead>
              <TableHead>Channel</TableHead>
              <TableHead>Nama</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-px whitespace-nowrap text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id}>
                <TableCell>{new Date(order.created_at).toLocaleTimeString()}</TableCell>
                <TableCell className="font-medium">
                  {order.short_number ? `#${String(order.short_number).padStart(3, '0')}` : order.order_code}
                </TableCell>
                <TableCell>
                  {order.channel ? (
                    <Badge variant="outline">{CHANNEL_LABEL[order.channel] ?? order.channel}</Badge>
                  ) : (
                    <span className="text-[13px] text-ink-faint">—</span>
                  )}
                </TableCell>
                <TableCell>{order.customer_name}</TableCell>
                <TableCell>Rp {order.total?.toLocaleString()}</TableCell>
                <TableCell><Badge variant="outline">{order.order_status}</Badge></TableCell>
                <TableCell className="text-right">
                  {canEdit ? (
                    <OrderActions order={order} onAction={onAction} onChanged={onChanged} />
                  ) : (
                    <span className="text-[13px] text-ink-faint">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
