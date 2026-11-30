'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type ReadyOrder = {
  short_number: number
  order_code: string
  channel?: string | null
}

export default function QueuePage() {
  const [orders, setOrders] = useState<ReadyOrder[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const supabase = createClient()

    const fetchReady = async () => {
      const query = supabase
        .from('orders')
        .select('short_number, order_code, channel')
        .eq('order_status', 'ready')
        .eq('serving_method', 'ambil_sendiri')
        .order('ready_at', { ascending: true })
        .limit(20)

      let { data, error } = await query
      if (error?.code === '42703') {
        // Migration 021 belum diterapkan: kolom channel belum ada.
        const legacy = await supabase
          .from('orders')
          .select('short_number, order_code')
          .eq('order_status', 'ready')
          .eq('serving_method', 'ambil_sendiri')
          .order('ready_at', { ascending: true })
          .limit(20)
        data = legacy.data as typeof data
        error = legacy.error
      }

      if (!error && data) setOrders(data as ReadyOrder[])
      setLoading(false)
    }

    fetchReady()

    const channel = supabase
      .channel('queue')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: "order_status=eq.ready,serving_method=eq.ambil_sendiri",
        },
        () => fetchReady()
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-[16px] text-ink-muted">Memuat antrean…</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-[var(--line)] bg-[var(--surface)] px-6 py-5">
        <h1 className="type-display text-[28px] text-ink md:text-[34px]">Pesanan siap diambil</h1>
        <p className="mt-1 text-[15px] text-ink-muted">
          Ambil di counter sesuai nomor. Tanpa perlu menunjukkan struk.
        </p>
      </header>

      <main className="flex-1 px-6 py-8">
        {orders.length === 0 ? (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-center">
            <p className="type-display text-[24px] text-ink">Belum ada pesanan siap</p>
            <p className="max-w-[420px] text-[15px] leading-relaxed text-ink-muted">
              Nomor akan muncul di sini begitu dapur menandai pesanan selesai.
            </p>
          </div>
        ) : (
          <div className="mx-auto grid max-w-[1400px] gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {orders.map((o) => (
              <div
                key={o.order_code}
                className="surface flex flex-col items-center justify-center px-6 py-8"
                style={{ animation: 'fadeIn 0.3s ease-out' }}
              >
                <p className="type-hero type-money text-[clamp(72px,10vw,128px)] leading-none text-ink">
                  {String(o.short_number).padStart(3, '0')}
                </p>
                {o.channel === 'remote' && (
                  <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--brand-100)] px-3 py-1 text-[15px] font-semibold text-[var(--brand-900)]">
                    PICKUP
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <style jsx>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; }
        }
      `}</style>
    </div>
  )
}
