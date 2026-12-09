'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../../../components/ui/button'
import { Input } from '../../../../components/ui/input'
import { Badge } from '../../../../components/ui/badge'
import { Card, CardContent } from '../../../../components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../../components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../components/ui/select'
import { Separator } from '../../../../components/ui/separator'
import { Download, Loader2, Printer, Search } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import {
  getSalesHistory, getSalesDetail, exportSalesHistoryCsv,
} from './actions'
import type { HistoryFilters, HistoryResult, HistoryDetail } from '../../../../lib/history'
import {
  ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, CHANNEL_LABEL,
} from '../../../../lib/labels'
import { formatRupiah } from '../../../../lib/format'
import { cn } from '../../../../lib/utils'

const CHANNELS = [
  { value: '', label: 'Semua channel' },
  { value: 'table_qr', label: 'QR Meja' },
  { value: 'remote', label: 'Online' },
  { value: 'pos', label: 'Kasir' },
]

const STATUSES = [
  { value: '', label: 'Semua status' },
  ...Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => ({ value, label })),
]

const METHODS = [
  { value: '', label: 'Semua metode' },
  ...Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label })),
]

function todayKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

function monthStartKey(): string {
  return `${todayKey().slice(0, 7)}-01`
}

export default function HistoryPage() {
  // ?q= dari tautan "Lihat Detail" di Order Masuk: langsung terfilter.
  const initialQ = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '').get('q') ?? ''
  const [filters, setFilters] = useState<HistoryFilters>({ from: monthStartKey(), to: todayKey(), q: initialQ || undefined })
  const [search, setSearch] = useState(initialQ)
  const [showSummary, setShowSummary] = useState(true)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<HistoryResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState<HistoryDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const load = useCallback(async (nextFilters: HistoryFilters, nextPage: number) => {
    setLoading(true)
    try {
      const data = await getSalesHistory(nextFilters, nextPage, showSummary)
      setResult(data)
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat riwayat')
    } finally {
      setLoading(false)
    }
  }, [showSummary])

  useEffect(() => { load(filters, page) }, [filters, page, load])

  function apply() {
    setPage(1)
    setFilters((f) => ({ ...f, q: search.trim() || undefined }))
  }

  async function openDetail(id: string) {
    setDetailLoading(true)
    try {
      setDetail(await getSalesDetail(id))
    } catch (e: any) {
      toast.error(e.message || 'Gagal memuat detail')
    } finally {
      setDetailLoading(false)
    }
  }

  async function exportCsv() {
    try {
      const csv = await exportSalesHistoryCsv(filters)
      const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `riwayat-penjualan-${todayKey()}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      toast.error(e.message || 'Gagal mengekspor')
    }
  }

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-[13px] text-ink-muted">Semua transaksi lunas dan belum lunas, terbaru dulu.</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex min-h-11 items-center gap-2 text-[13px] text-ink-muted">
            <input
              type="checkbox"
              checked={showSummary}
              onChange={(e) => setShowSummary(e.target.checked)}
              className="h-4 w-4 accent-[var(--brand-700)]"
            />
            Ringkasan
          </label>
          <Button variant="outline" className="h-11 gap-2 rounded-[var(--radius-sm)] px-3 text-[13px]" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Ekspor CSV
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-muted">
          Dari
          <Input type="date" value={filters.from ?? ''} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} className="h-11 text-[14px]" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-muted">
          Sampai
          <Input type="date" value={filters.to ?? ''} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} className="h-11 text-[14px]" />
        </label>
        <Select value={filters.status ?? ''} onValueChange={(v) => { setPage(1); setFilters((f) => ({ ...f, status: typeof v === 'string' && v ? v : undefined })) }}>
          <SelectTrigger className="h-11 w-[170px] text-[14px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>{STATUSES.map((s) => <SelectItem key={s.value || 'all'} value={s.value || 'all'}>{s.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filters.method ?? ''} onValueChange={(v) => { setPage(1); setFilters((f) => ({ ...f, method: typeof v === 'string' && v ? v : undefined })) }}>
          <SelectTrigger className="h-11 w-[170px] text-[14px]"><SelectValue placeholder="Metode" /></SelectTrigger>
          <SelectContent>{METHODS.map((m) => <SelectItem key={m.value || 'all'} value={m.value || 'all'}>{m.label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filters.channel ?? ''} onValueChange={(v) => { setPage(1); setFilters((f) => ({ ...f, channel: typeof v === 'string' && v ? v : undefined })) }}>
          <SelectTrigger className="h-11 w-[150px] text-[14px]"><SelectValue placeholder="Channel" /></SelectTrigger>
          <SelectContent>{CHANNELS.map((c) => <SelectItem key={c.value || 'all'} value={c.value || 'all'}>{c.label}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Nomor atau nama…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') apply() }}
            className="h-11 w-[200px] text-[14px]"
          />
          <Button className="h-11 gap-2 rounded-[var(--radius-sm)] px-3 text-[13px] font-semibold" onClick={apply}>
            <Search className="h-4 w-4" /> Cari
          </Button>
        </div>
      </div>

      {showSummary && result?.summary && (
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px]">
            {result.summary.count} transaksi
          </Badge>
          <Badge variant="outline" className="rounded-[var(--radius-sm)] px-3 py-1.5 text-[13px]">
            Total {formatRupiah(result.summary.total)}
          </Badge>
        </div>
      )}

      <Card className="sutha-card overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-[14px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat riwayat…
            </div>
          ) : !result || result.rows.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 px-6">
              <p className="max-w-[42ch] text-center text-[14px] text-ink-muted">
                Tidak ada transaksi pada filter ini. Ubah rentang tanggal atau status.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[12px] text-ink-faint">
                    <th className="px-3 py-2.5 font-semibold">Nomor</th>
                    <th className="px-3 py-2.5 font-semibold">Waktu (WIB)</th>
                    <th className="px-3 py-2.5 font-semibold">Channel</th>
                    <th className="px-3 py-2.5 font-semibold">Meja</th>
                    <th className="px-3 py-2.5 font-semibold">Nama</th>
                    <th className="px-3 py-2.5 font-semibold">Item</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                    <th className="px-3 py-2.5 font-semibold">Bayar</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--line)] last:border-0 hover:bg-[var(--surface-sunken)]">
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium tabular-nums text-ink">
                        #{String(row.short_number).padStart(3, '0')}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink-muted">
                        {format(new Date(row.created_at), 'dd/MM/yyyy HH:mm')}
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">{CHANNEL_LABEL[row.channel ?? ''] ?? '—'}</td>
                      <td className="px-3 py-2.5 text-ink-muted">{row.table_name || '—'}</td>
                      <td className="max-w-[140px] truncate px-3 py-2.5 text-ink">{row.customer_name || '—'}</td>
                      <td className="max-w-[200px] truncate px-3 py-2.5 text-ink-muted">{row.items_summary}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-ink">{formatRupiah(row.total)}</td>
                      <td className="px-3 py-2.5 text-ink-muted">{PAYMENT_METHOD_LABEL[row.payment_method ?? ''] ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline" className="rounded-[var(--radius-sm)] text-[12px]">
                          {ORDER_STATUS_LABEL[row.order_status as keyof typeof ORDER_STATUS_LABEL] ?? row.order_status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button variant="ghost" className="h-9 rounded-[var(--radius-sm)] px-2 text-[13px]" onClick={() => openDetail(row.id)}>
                          Detail
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {result && result.total > result.pageSize && (
        <div className="flex items-center justify-between">
          <p className="text-[13px] text-ink-muted">
            Halaman {result.page} dari {totalPages} · {result.total} transaksi
          </p>
          <div className="flex gap-2">
            <Button variant="outline" className="h-10 rounded-[var(--radius-sm)] px-3 text-[13px]" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Sebelumnya
            </Button>
            <Button variant="outline" className="h-10 rounded-[var(--radius-sm)] px-3 text-[13px]" disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)}>
              Berikutnya
            </Button>
          </div>
        </div>
      )}

      <Dialog open={!!detail || detailLoading} onOpenChange={(open) => { if (!open) { setDetail(null); setDetailLoading(false) } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-[16px]">
              {detail ? `#${String(detail.order.short_number).padStart(3, '0')} · ${detail.order.order_code}` : 'Memuat detail…'}
            </DialogTitle>
          </DialogHeader>
          {detailLoading || !detail ? (
            <div className="flex h-40 items-center justify-center gap-2 text-[14px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat…
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <p className="text-ink-muted">Waktu</p><p className="text-ink">{format(new Date(detail.order.created_at), 'dd/MM/yyyy HH:mm')}</p>
                <p className="text-ink-muted">Channel</p><p className="text-ink">{CHANNEL_LABEL[detail.order.channel ?? ''] ?? '—'}</p>
                <p className="text-ink-muted">Meja</p><p className="text-ink">{detail.order.table_name || '—'}</p>
                <p className="text-ink-muted">Nama</p><p className="text-ink">{detail.order.customer_name || '—'}</p>
                <p className="text-ink-muted">Nomor WA</p><p className="text-ink">{detail.order.customer_phone || '—'}</p>
                <p className="text-ink-muted">Status</p><p className="text-ink">{ORDER_STATUS_LABEL[detail.order.order_status as keyof typeof ORDER_STATUS_LABEL] ?? detail.order.order_status}</p>
              </div>

              <Separator />

              <div className="space-y-2">
                {detail.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="text-ink">{item.qty}× {item.menu_name}</p>
                      <p className="text-[12px] text-ink-faint">{item.category_name || '—'}</p>
                      {item.modifiers.length > 0 && (
                        <p className="text-[12px] text-ink-muted">
                          {item.modifiers.map((m) => m.option_name).join(', ')}
                        </p>
                      )}
                      {item.notes && <p className="text-[12px] italic text-ink-muted">{item.notes}</p>}
                    </div>
                    <p className="shrink-0 tabular-nums text-ink">{formatRupiah(item.price * item.qty)}</p>
                  </div>
                ))}
              </div>

              <Separator />

              <div className="space-y-1 text-[13px]">
                <div className="flex justify-between"><span className="text-ink-muted">Diskon</span><span className="tabular-nums text-ink">{formatRupiah(Number(detail.order.discount_amount ?? 0))}</span></div>
                <div className="flex justify-between"><span className="text-ink-muted">Pajak</span><span className="tabular-nums text-ink">{formatRupiah(Number(detail.order.tax_amount ?? 0))}</span></div>
                <div className="flex justify-between font-semibold"><span className="text-ink">Total</span><span className="tabular-nums text-ink">{formatRupiah(Number(detail.order.total ?? 0))}</span></div>
              </div>

              <Separator />

              <div className="space-y-1 text-[13px]">
                <p className="font-medium text-ink">Pembayaran</p>
                {detail.payments.length === 0 ? (
                  <p className="text-ink-muted">Belum ada pembayaran.</p>
                ) : detail.payments.map((p) => (
                  <div key={p.id} className="flex justify-between gap-2 text-ink-muted">
                    <span>{PAYMENT_METHOD_LABEL[p.method ?? ''] ?? p.method ?? '—'}{p.shift_id ? ` · shift ${p.shift_id.slice(0, 8)}` : ''}</span>
                    <span className="tabular-nums">{formatRupiah(Number(p.amount ?? 0))}</span>
                  </div>
                ))}
              </div>

              {detail.voids.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-1 text-[13px]">
                    <p className="font-medium text-[var(--danger)]">Log Void</p>
                    {detail.voids.map((v) => (
                      <div key={v.id} className={cn('rounded-[var(--radius-sm)] border border-[var(--line)] px-2 py-1.5')}>
                        <p className="text-ink">{v.reason}</p>
                        <p className="text-[12px] text-ink-faint">
                          {format(new Date(v.created_at), 'dd/MM/yyyy HH:mm')} · {v.status}
                          {v.approver ? ` · disetujui ${v.approver}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" className="h-10 gap-2 rounded-[var(--radius-sm)] px-3 text-[13px]" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Cetak struk
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
