'use client'

import { useEffect, useState } from 'react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Badge } from '../ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import { getProblemPayments, resolveProblemPayment, type ProblemPayment } from '../../app/admin/(dashboard)/orders/actions'

/**
 * Kasih pembayaran bermasalah: uang sudah masuk tapi tidak bisa diproses
 * otomatis (QRIS telat, nominal tidak cocok). Admin memutuskan hasilnya:
 * 'refunded' (dikembalikan di luar aplikasi) atau 'paid' (ternyata sah,
 * order lanjut ke dapur).
 */
export function ProblemPaymentsPanel() {
  const [rows, setRows] = useState<ProblemPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [resolving, setResolving] = useState<ProblemPayment | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  function load() {
    getProblemPayments()
      .then(setRows)
      .catch((e) => toast.error(e.message || 'Gagal memuat daftar'))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  async function submit(outcome: 'refunded' | 'paid') {
    if (!resolving) return
    setBusy(true)
    try {
      const result = await resolveProblemPayment(resolving.id, outcome, note)
      if ('failed' in result) {
        toast.error(result.failed)
        return
      }
      toast.success(outcome === 'refunded' ? 'Ditandai sudah dikembalikan' : 'Ditandai lunas, pesanan lanjut')
      setResolving(null)
      setNote('')
      load()
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-32 items-center justify-center gap-2 text-[14px] text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat…
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {rows.length === 0 ? (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--line)] px-4 py-8 text-center text-[14px] text-ink-muted">
          Tidak ada pembayaran yang menunggu keputusan.
        </p>
      ) : (
        rows.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--warning)]/30 bg-[var(--warning-soft)]/60 px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-ink">
                {row.shortNumber ? `#${String(row.shortNumber).padStart(3, '0')}` : row.orderCode ?? '—'} · {formatRupiah(row.amount)}
              </p>
              <p className="text-[12px] text-ink-muted">
                {row.status === 'refund_pending' ? 'Uang masuk setelah invoice/order ditutup' : 'Nominal tidak cocok'}
                {row.reason ? ` · ${row.reason}` : ''}
              </p>
            </div>
            <Badge variant="outline">{row.status === 'refund_pending' ? 'Perlu dikembalikan' : 'Nominal tidak cocok'}</Badge>
            <Button size="sm" variant="outline" className="h-9" onClick={() => { setResolving(row); setNote('') }}>
              Tangani
            </Button>
          </div>
        ))
      )}

      <Dialog open={!!resolving} onOpenChange={(o) => !o && setResolving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Selesaikan {resolving?.shortNumber ? `#${String(resolving.shortNumber).padStart(3, '0')}` : resolving?.orderCode} · {formatRupiah(resolving?.amount ?? 0)}
            </DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-ink-muted">
            Uang sudah masuk di Xendit. Pilih hasilnya — keduanya tercatat di log audit.
          </p>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan (wajib): mis. sudah ditransfer ke 0812…"
            className="h-11"
            maxLength={200}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setResolving(null)}>Tutup</Button>
            <Button
              variant="destructive"
              className="h-11"
              disabled={busy || !note.trim()}
              onClick={() => submit('refunded')}
            >
              Sudah dikembalikan
            </Button>
            <Button className="h-11" disabled={busy || !note.trim()} onClick={() => submit('paid')}>
              Lunas, lanjutkan pesanan
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
