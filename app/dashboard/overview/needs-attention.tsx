'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card'
import { AlertTriangle, ArrowRight, Info, Loader2, ShieldAlert } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { getNeedsAttention, type ActionItem } from './actions'

const TONES = {
  danger: { wrap: 'border-[var(--danger)] bg-[var(--danger-soft)]', icon: 'text-[var(--danger)]', badge: 'bg-[var(--danger-soft)] text-[var(--danger)]' },
  warning: { wrap: 'border-[var(--warning)] bg-[var(--warning-soft)]', icon: 'text-[var(--warning)]', badge: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
  info: { wrap: 'border-[var(--info)] bg-[var(--info-soft)]', icon: 'text-[var(--info)]', badge: 'bg-[var(--info-soft)] text-[var(--info)]' },
} as const

export function NeedsAttentionPanel() {
  const [items, setItems] = useState<ActionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getNeedsAttention()
      .then(setItems)
      .catch((e: any) => setError(e.message || 'Gagal memuat'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <Card className="sutha-card h-full">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ShieldAlert className="h-4 w-4 text-[var(--brand-700)]" /> Perlu Tindakan
        </CardTitle>
        <p className="text-[13px] text-ink-muted">Item yang menunggu keputusan admin</p>
      </CardHeader>
      <CardContent className="pt-0">
        {loading ? (
          <div className="flex h-28 items-center justify-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
          </div>
        ) : error ? (
          <p className="py-6 text-center text-[13px] text-[var(--danger)]">{error}</p>
        ) : items.length === 0 ? (
          <div className="flex h-28 flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border border-dashed border-[var(--line)] bg-[var(--canvas)]">
            <Info className="h-5 w-5 text-[var(--success)]" />
            <p className="text-[13px] text-ink-muted">Tidak ada yang perlu ditindak</p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => {
              const tone = TONES[item.tone]
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-[var(--radius-lg)] border px-3 py-2.5 transition-colors hover:brightness-[0.98]',
                    tone.wrap
                  )}
                >
                  <AlertTriangle className={cn('h-4 w-4 shrink-0', tone.icon)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{item.label}</p>
                    <p className="truncate text-[12px] text-ink-muted">{item.detail}</p>
                  </div>
                  <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[13px] font-semibold tabular-nums', tone.badge)}>
                    {item.count}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                </Link>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}