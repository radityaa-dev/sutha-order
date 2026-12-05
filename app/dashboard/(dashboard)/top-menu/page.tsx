'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../../../components/ui/button'
import { Input } from '../../../../components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../components/ui/card'
import { Loader2, Trophy } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { getTopMenu, type TopMenuResult } from './actions'
import type { PeriodKey } from '../../../../lib/time'

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: 'month', label: 'Bulan Ini' },
  { key: 'custom', label: 'Kustom' },
]

export default function TopMenuPage() {
  const [period, setPeriod] = useState<PeriodKey>('today')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [data, setData] = useState<TopMenuResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (key: PeriodKey, from: string, to: string) => {
    setLoading(true)
    setError(null)
    try {
      const result = await getTopMenu(
        key,
        key === 'custom' ? { from, to } : undefined
      )
      setData(result)
    } catch (e: any) {
      setError(e.message || 'Gagal memuat menu terlaris')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (period === 'custom' && (!customFrom || !customTo)) return
    load(period, customFrom, customTo)
  }, [period, customFrom, customTo, load])

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="type-display text-[18px] text-ink md:text-[20px]">Menu Terlaris</h2>
          <p className="text-[13px] text-ink-muted">
            Lima menu teratas tiap kategori menurut porsi terjual.
          </p>
        </div>
        <div className="glass flex flex-wrap gap-1 rounded-[14px] p-1">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              aria-pressed={period === p.key}
              className={cn(
                'h-10 rounded-[var(--radius-sm)] px-3 text-[13px] font-medium transition-colors',
                period === p.key
                  ? 'bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_58%,#7C3F0E_100%)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_6px_14px_-6px_rgb(110_58_12/0.5)]'
                  : 'text-ink/70 hover:bg-white/70'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {period === 'custom' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-muted">
            Dari
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-11 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-muted">
            Sampai
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-11 text-[14px]"
            />
          </label>
          <Button
            className="h-11 rounded-[var(--radius-sm)] px-4 text-[14px] font-semibold"
            onClick={() => load('custom', customFrom, customTo)}
            disabled={!customFrom || !customTo || loading}
          >
            Terapkan
          </Button>
        </div>
      )}

      {error && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[14px] text-[var(--danger)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-[14px] text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Menghitung peringkat…
        </div>
      ) : data && data.categories.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-[var(--line)]">
          <Trophy className="h-6 w-6 text-ink-faint" strokeWidth={1.5} />
          <p className="max-w-[40ch] text-center text-[14px] text-ink-muted">
            Belum ada penjualan lunas pada periode ini. Coba rentang lain.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data?.categories.map((category) => {
            const max = category.items[0]?.qty ?? 0
            return (
              <Card key={category.category} className="sutha-card">
                <CardHeader className="pb-2">
                  <CardTitle className="text-[15px] font-semibold text-ink">{category.category}</CardTitle>
                  <p className="text-[12px] text-ink-muted">{data.label}</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {category.items.map((item) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-[14px] text-ink">
                          <span className="mr-1.5 inline-block w-4 text-[13px] font-semibold tabular-nums text-ink-faint">
                            {item.rank}
                          </span>
                          {item.name}
                        </span>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-ink">
                          {item.qty}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand-700)]"
                          style={{ width: `${max > 0 ? Math.round((item.qty / max) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
