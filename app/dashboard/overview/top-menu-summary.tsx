'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card'
import { ArrowRight, Loader2, Trophy } from 'lucide-react'
import { getTopMenu, type TopMenuResult } from '../../dashboard/(dashboard)/top-menu/actions'

/** Ringkasan Top 5 hari ini untuk beranda admin. */
export function TopMenuSummary() {
  const [data, setData] = useState<TopMenuResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getTopMenu('today')
      .then(setData)
      .catch((e: any) => setError(e.message || 'Gagal memuat menu terlaris'))
      .finally(() => setLoading(false))
  }, [])

  // Ambil lima teratas lintas kategori untuk ringkasan pendek.
  const flat = (data?.categories ?? [])
    .flatMap((c) => c.items.map((i) => ({ ...i, category: c.category })))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'id'))
    .slice(0, 5)
  const max = flat[0]?.qty ?? 0

  return (
    <Card className="sutha-card h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Trophy className="h-4 w-4 text-[var(--brand-700)]" strokeWidth={1.75} /> Menu Terlaris
          </CardTitle>
          <p className="text-[12px] text-ink-muted">Porsi terjual hari ini</p>
        </div>
        <Link
          href="/dashboard/top-menu"
          className="flex items-center gap-0.5 text-[13px] font-medium text-[var(--brand-700)] hover:underline"
        >
          Semua <ArrowRight className="h-3 w-3" />
        </Link>
      </CardHeader>
      <CardContent className="pt-0">
        {loading ? (
          <div className="flex h-28 items-center justify-center gap-2 text-[12px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat…
          </div>
        ) : error ? (
          <p className="py-6 text-center text-[12px] text-[var(--danger)]">{error}</p>
        ) : flat.length === 0 ? (
          <div className="flex h-28 flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--line)] bg-[var(--canvas)] px-4">
            <p className="text-center text-[12px] text-ink-muted">
              Belum ada penjualan hari ini. Buat pesanan dari kasir untuk mengisi peringkat.
            </p>
          </div>
        ) : (
          <ol className="space-y-2">
            {flat.map((item, index) => (
              <li key={`${item.category}-${item.name}`} className="flex items-center gap-2.5">
                <span className="w-4 shrink-0 text-[13px] font-semibold tabular-nums text-ink-faint">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{item.name}</p>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand-700)]"
                      style={{ width: `${max > 0 ? Math.round((item.qty / max) * 100) : 0}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-ink">
                  {item.qty}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
