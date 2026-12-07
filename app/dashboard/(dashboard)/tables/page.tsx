'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  getTablesWithOrders, getAvailableTables, moveOrderTableAction, clearTableAction,
} from './actions'
import { CreateTableForm } from '../../../../components/admin/table-form'
import { useCan } from '../../../../lib/use-permissions'
import { QRCodeDialog } from '../../../../components/admin/table-qrcode'
import { TableActions } from '../../../../components/admin/table-actions'
import { ConfirmDialog } from '../../../../components/admin/confirm-dialog'
import { Badge } from '../../../../components/ui/badge'
import { Card, CardContent } from '../../../../components/ui/card'
import { Button } from '../../../../components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../components/ui/select'
import { formatRupiah } from '../../../../lib/format'
import { toast } from 'sonner'
import { Move, Table as TableIcon, Eraser } from 'lucide-react'

interface TableWithOrders {
  id: string
  name: string
  token: string
  area: string
  capacity: number
  is_active: boolean
  status: 'kosong' | 'terisi' | 'dipesan'
  active_orders: any[]
}

const AREA_LABELS: Record<string, string> = {
  main: 'Utama', vip: 'VIP', bar: 'Bar', outdoor: 'Outdoor',
}

const STATUS_LABELS: Record<string, string> = {
  kosong: 'Kosong', terisi: 'Terisi', dipesan: 'Tagihan terbuka',
}

export default function TablesPage() {
  const canManageTables = useCan('catalog', 'full')
  const [tables, setTables] = useState<TableWithOrders[]>([])
  const [qrTable, setQrTable] = useState<any>(null)
  const [selectedTable, setSelectedTable] = useState<TableWithOrders | null>(null)
  const [moveDialog, setMoveDialog] = useState<{ order: any; tables: any[] } | null>(null)
  const [clearTarget, setClearTarget] = useState<TableWithOrders | null>(null)
  const [settlePrompt, setSettlePrompt] = useState<{
    table: TableWithOrders
    paid: { shortNumber: number | null; total: number; status: string }[]
  } | null>(null)
  const [clearing, setClearing] = useState(false)
  const [loading, setLoading] = useState(false)

  const loadTables = useCallback(async () => {
    const result = await getTablesWithOrders()
    if ('failed' in result) {
      toast.error(result.failed)
      return
    }
    setTables(result.tables)
  }, [])

  useEffect(() => { loadTables() }, [loadTables])

  async function handleMoveConfirm(orderId: string, newTableId: string) {
    setLoading(true)
    const result = await moveOrderTableAction(orderId, newTableId)
    setLoading(false)
    if ('failed' in result) {
      toast.error(result.failed)
      return
    }
    toast.success('Pesanan dipindah meja')
    setMoveDialog(null)
    loadTables()
  }

  async function runClear(table: TableWithOrders, settleServed: boolean) {
    if (clearing) return
    setClearing(true)
    try {
      const result = await clearTableAction(table.id, { settleServed })

      if ('failed' in result) {
        toast.error(result.failed)
        return
      }

      // Ada pesanan lunas: tampilkan nominalnya dulu sebelum ditutup sebagai selesai.
      if ('needsConfirm' in result) {
        setClearTarget(null)
        setSettlePrompt({ table, paid: result.paid })
        return
      }

      const parts = [
        result.cleared > 0 ? `${result.cleared} tagihan dibatalkan` : null,
        result.settled > 0 ? `${result.settled} pesanan lunas diselesaikan` : null,
      ].filter(Boolean)
      toast.success(
        parts.length > 0 ? `${parts.join(', ')} — ${table.name} kosong` : `${table.name} dikosongkan`
      )
      setClearTarget(null)
      setSettlePrompt(null)
      setSelectedTable(null)
      loadTables()
    } catch (e: any) {
      toast.error(e.message || 'Gagal mengosongkan meja')
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="type-display text-[18px] text-ink md:text-[20px]">Meja</h2>
          <p className="text-[13px] text-ink-muted">
            Status tiap meja, QR pelanggan, pindah tagihan, dan kosongkan meja.
          </p>
        </div>
        {canManageTables && <CreateTableForm />}
      </div>

      {tables.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-[var(--line)]">
          <TableIcon className="h-6 w-6 text-ink-faint" strokeWidth={1.5} />
          <p className="max-w-[40ch] text-center text-[14px] text-ink-muted">
            Belum ada meja aktif. Tambahkan meja untuk mencetak QR pelanggan.
          </p>
        </div>
      ) : (
        <Card className="sutha-card overflow-hidden">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[12px] text-ink-faint">
                    <th className="px-3 py-2.5 font-semibold">Meja</th>
                    <th className="px-3 py-2.5 font-semibold">Area</th>
                    <th className="px-3 py-2.5 font-semibold">Kapasitas</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Tagihan aktif</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {tables.map((table) => (
                    <tr key={table.id} className="border-b border-[var(--line)] last:border-0">
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedTable(table)}
                          className="font-medium text-ink underline-offset-4 hover:underline"
                        >
                          {table.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">{AREA_LABELS[table.area] ?? table.area}</td>
                      <td className="px-3 py-2.5 tabular-nums text-ink-muted">{table.capacity}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline" className="rounded-[var(--radius-sm)] text-[12px]">
                          {STATUS_LABELS[table.status] ?? table.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">
                        {table.active_orders.length === 0
                          ? '—'
                          : `${table.active_orders.length} tagihan · ${formatRupiah(
                              table.active_orders.reduce((sum: number, o: any) => sum + Number(o.total ?? 0), 0)
                            )}`}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          {canManageTables && (
                            <TableActions table={table} onViewQR={() => setQrTable(table)} onSuccess={loadTables} />
                          )}
                          {table.active_orders.length > 0 && (
                            <Button
                              variant="ghost"
                              className="h-9 rounded-[var(--radius-sm)] px-2 text-[13px]"
                              onClick={async () => {
                                const available = await getAvailableTables(table.id)
                                if ('failed' in available) {
                                  toast.error(available.failed)
                                  return
                                }
                                setMoveDialog({ order: table.active_orders[0], tables: available.tables })
                              }}
                            >
                              <Move className="mr-1 h-3.5 w-3.5" /> Pindah
                            </Button>
                          )}
                          {canManageTables && table.status !== 'kosong' && (
                            <Button
                              variant="ghost"
                              className="h-9 rounded-[var(--radius-sm)] px-2 text-[13px] text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              onClick={() => setClearTarget(table)}
                            >
                              <Eraser className="mr-1 h-3.5 w-3.5" /> Kosongkan
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {qrTable && <QRCodeDialog table={qrTable} open={!!qrTable} setOpen={() => setQrTable(null)} />}

      {selectedTable && (
        <Dialog open onOpenChange={(o) => !o && setSelectedTable(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {selectedTable.name} · {STATUS_LABELS[selectedTable.status] ?? selectedTable.status}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {selectedTable.active_orders.length === 0 ? (
                <p className="py-4 text-center text-ink-muted">Tidak ada tagihan aktif.</p>
              ) : (
                selectedTable.active_orders.map((order: any) => (
                  <div key={order.id} className="rounded-[var(--radius-lg)] border border-[var(--line)] p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">#{String(order.short_number).padStart(3, '0')}</span>
                      <Badge variant="outline" className="rounded-[var(--radius-sm)] text-[12px]">{order.order_status}</Badge>
                    </div>
                    <p className="text-[13px] text-ink-muted">
                      {order.customer_name || 'Walk-in'} · {formatRupiah(order.total)}
                    </p>
                    <Button
                      variant="outline"
                      className="mt-2 h-9 rounded-[var(--radius-sm)] px-2 text-[13px]"
                      onClick={async () => {
                        const available = await getAvailableTables(selectedTable.id)
                        if ('failed' in available) {
                          toast.error(available.failed)
                          return
                        }
                        setMoveDialog({ order, tables: available.tables })
                      }}
                    >
                      <Move className="mr-1 h-3.5 w-3.5" /> Pindah meja
                    </Button>
                  </div>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {moveDialog && (
        <Dialog open onOpenChange={(o) => !o && setMoveDialog(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Pindah Meja — {moveDialog.order.order_code}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-[13px] text-ink-muted">Pilih meja tujuan yang masih kosong.</p>
              {moveDialog.tables.length === 0 ? (
                <p className="py-4 text-center text-ink-muted">Tidak ada meja kosong.</p>
              ) : (
                <Select
                  disabled={loading}
                  onValueChange={(value) => {
                    if (typeof value === 'string') handleMoveConfirm(moveDialog.order.id, value)
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pilih meja tujuan" />
                  </SelectTrigger>
                  <SelectContent>
                    {moveDialog.tables.map((t: any) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({AREA_LABELS[t.area] ?? t.area}) · Kap {t.capacity}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => setMoveDialog(null)}>Batal</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <ConfirmDialog
        open={!!clearTarget}
        onOpenChange={(o) => !o && setClearTarget(null)}
        onConfirm={() => clearTarget && runClear(clearTarget, false)}
        loading={clearing}
        title={`Kosongkan ${clearTarget?.name ?? 'meja'}?`}
        description={
          clearTarget && clearTarget.active_orders.length > 0
            ? `${clearTarget.active_orders.length} tagihan aktif (${formatRupiah(
                clearTarget.active_orders.reduce((s: number, o: any) => s + Number(o.total ?? 0), 0)
              )}) akan dibatalkan. Jika ada yang sudah lunas, nominalnya akan ditampilkan dulu sebelum diselesaikan.`
            : 'Meja akan ditandai kosong.'
        }
        confirmText="Kosongkan meja"
      />

      {/* Pesanan lunas: tampilkan nominal, lalu butuh konfirmasi kedua. */}
      <Dialog open={!!settlePrompt} onOpenChange={(o) => !o && setSettlePrompt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Selesaikan pesanan lunas — {settlePrompt?.table.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-ink-muted">
              Pesanan berikut sudah dibayar. Mengosongkan meja akan menutupnya sebagai
              selesai tanpa refund. Untuk mengembalikan uang, gunakan Void di Kasir POS.
            </p>
            <ul className="space-y-1.5">
              {settlePrompt?.paid.map((o, index) => (
                <li key={o.shortNumber ?? index} className="flex items-baseline justify-between gap-3 text-[14px]">
                  <span className="font-medium text-ink">
                    #{String(o.shortNumber ?? 0).padStart(3, '0')}
                    <span className="ml-2 font-normal text-ink-muted">{o.status}</span>
                  </span>
                  <span className="type-money text-ink">{formatRupiah(o.total)}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t border-white/60 pt-2 text-[14px] font-semibold text-ink">
              <span>Total sudah dibayar</span>
              <span className="type-money">
                {formatRupiah((settlePrompt?.paid ?? []).reduce((s, o) => s + o.total, 0))}
              </span>
            </p>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setSettlePrompt(null)}>Batal</Button>
            <Button
              disabled={clearing}
              onClick={() => settlePrompt && runClear(settlePrompt.table, true)}
            >
              {clearing ? 'Memproses…' : 'Selesaikan & kosongkan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
