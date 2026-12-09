'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { formatRupiah } from '../../lib/format'
import {
  ORDER_STEPS,
  REMOTE_ORDER_STEPS,
  TABLE_STEP_INDEX,
  REMOTE_STEP_INDEX,
  PAYMENT_STATUS_LABEL,
  SERVING_METHOD_LABEL,
  tableLabel,
} from '../../lib/labels'
import { PayButton } from './pay-button'
import { Order } from '../../lib/types'
import { Button } from '../ui/button'
import { Home, RefreshCw, Check, ChevronRight, Ban } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '../../lib/utils'
import { CustomerTabBar } from './customer-tabbar'
import { updateHistoryStatus } from '../../lib/customer/history-store'
import { usePathname, useSearchParams } from 'next/navigation'

// Stepper & label status berasal dari lib/labels.ts (satu sumber).
const STEPS = ORDER_STEPS
const REMOTE_STEPS = REMOTE_ORDER_STEPS

const SCHEDULED_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatScheduled(value: string | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return `${SCHEDULED_FORMAT.format(date)} WIB`
}

const PAYMENT_LABEL = PAYMENT_STATUS_LABEL
const SERVING_LABEL = SERVING_METHOD_LABEL

export default function OrderStatusClient({
  accessToken,
  tableToken,
  remoteHref,
  initialOrder,
  justPlaced = false,
}: {
  accessToken: string
  tableToken?: string | null
  remoteHref?: string | null
  initialOrder: Order
  /** Baru dibuat dari checkout: tampilkan layar "Pesanan Berhasil Diterima". */
  justPlaced?: boolean
}) {
  const [order, setOrder] = useState<Order>(initialOrder)
  // Layar 8 wireframe: hanya tampil sekali setelah checkout.
  const [showSuccess, setShowSuccess] = useState(justPlaced)
  const [loading, setLoading] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const prevStatus = useRef(order.order_status)

  // Layar 9: status terbaru ikut disimpan di perangkat agar daftar
  // "Pesanan Saya" tidak menampilkan status basi sebelum server menjawab.
  // Kunci riwayat dipindai, bukan ditebak: satu perangkat bisa punya
  // beberapa kunci (per meja dan online).
  useEffect(() => {
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i)
        if (key && key.startsWith('sutha-history-')) {
          updateHistoryStatus(key, accessToken, order.order_status)
        }
      }
    } catch {
      /* storage diblokir */
    }
  }, [order.order_status, accessToken])

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${accessToken}`)
        if (!res.ok) return
        const data = await res.json()
        setOrder(data)
      } catch {
        /* coba lagi tick berikutnya */
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [accessToken])

  // Bunyi + getar saat siap
  useEffect(() => {
    if (order.order_status === 'ready' && prevStatus.current !== 'ready') {
      try {
        const AudioCtor = window.AudioContext || (window as any).webkitAudioContext
        const ctx = new AudioCtor()
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.frequency.setValueAtTime(880, ctx.currentTime)
        osc.frequency.setValueAtTime(660, ctx.currentTime + 0.2)
        gain.gain.setValueAtTime(0.2, ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5)
        osc.start()
        osc.stop(ctx.currentTime + 0.5)
      } catch {
        /* audio tidak tersedia */
      }
      try { navigator.vibrate?.([300, 150, 300]) } catch { /* tidak didukung */ }
      toast.success('Pesanan siap diambil')
    }
    prevStatus.current = order.order_status
  }, [order.order_status])

  const isPaid = order.payment_status === 'paid'
  const isExpired = order.payment_status === 'expired'
  const isReady = order.order_status === 'ready'
  const isCashierPay = order.payment_mode === 'tunai_kasir'
  const isRemote = order.channel === 'remote'

  const statusToStep = isRemote ? REMOTE_STEP_INDEX : TABLE_STEP_INDEX
  const currentStep = statusToStep[order.order_status] ?? -1
  const scheduledLabel = useMemo(() => formatScheduled(order.scheduled_for), [order.scheduled_for])
  const canCancel =
    isRemote &&
    ['pending', 'scheduled', 'accepted'].includes(order.order_status)

  async function handleRetryPayment() {
    setLoading(true)
    try {
      const res = await fetch(`/api/orders/${accessToken}/pay`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Pembayaran belum bisa dibuat. Coba lagi.')
      if (data.invoiceUrl) window.location.assign(data.invoiceUrl)
    } catch (err: any) {
      toast.error(err.message || 'Pembayaran belum bisa dibuat. Coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  async function handleCancel() {
    if (cancelling) return
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Batalkan pesanan ini? Pesanan yang sudah diproses dapur tidak bisa dibatalkan.')
    ) {
      return
    }

    setCancelling(true)
    try {
      const res = await fetch(`/api/orders/${accessToken}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Dibatalkan pelanggan' }),
      })
      let data: any = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      if (!res.ok) throw new Error(data?.error || 'Pesanan belum bisa dibatalkan. Coba lagi.')
      toast.success('Pesanan dibatalkan')
      window.location.reload()
    } catch (err: any) {
      toast.error(err?.message || 'Pesanan belum bisa dibatalkan. Coba lagi.')
    } finally {
      setCancelling(false)
    }
  }

  function handleBackToMenu() {
    if (remoteHref) {
      window.location.assign(remoteHref)
      return
    }
    if (tableToken) {
      window.location.assign(`/m/${tableToken}`)
      return
    }
    fetch(`/api/orders/${accessToken}/table`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.tableToken) window.location.assign(`/m/${d.tableToken}`)
        else toast.error('Menu meja belum tersedia. Silakan hubungi staf kami.')
      })
      .catch(() => toast.error('Menu belum bisa dibuka. Coba lagi sebentar.'))
  }

  const headerDetail = [
    order.tables?.name ? tableLabel(order.tables.name) : null,
    order.serving_method ? SERVING_LABEL[order.serving_method] ?? null : null,
  ].filter(Boolean)

  const steps = isRemote ? REMOTE_STEPS : STEPS
  const stepLabel = currentStep >= 0 ? steps[currentStep]?.label : null
  // `cancelled`/`tidak_diambil` bukan bagian urutan langkah: tampilkan catatan
  // khusus, bukan langkah aktif yang menyesatkan.
  const cancelled = order.order_status === 'cancelled'
  const notPickedUp = order.order_status === 'tidak_diambil'
  const closedNote = cancelled
    ? {
        title: 'Pesanan dibatalkan',
        body: 'Pesanan ini sudah dibatalkan. Hubungi kasir bila ada pertanyaan.',
        tone: 'danger' as const,
      }
    : notPickedUp
      ? {
          title: 'Pesanan tidak jadi diambil',
          body: 'Pesanan melewati batas waktu pengambilan dan sudah kami tutup. Silakan pesan kembali atau hubungi staf kami bila butuh bantuan.',
          tone: 'neutral' as const,
        }
      : null

  return (
    <div className="stage mx-auto min-h-screen w-full max-w-[480px] px-4 pb-24 pt-5">
      {showSuccess && (
        <section className="mb-4 rounded-[18px] border border-[var(--success)]/35 bg-[var(--success-soft)]/85 p-4 shadow-[0_10px_28px_-14px_rgb(47_107_70/0.5)] backdrop-blur-sm">
          <p className="type-title text-[18px] text-[var(--success)]">Pesanan berhasil diterima</p>
          <p className="mt-1 text-[14px] leading-relaxed text-[var(--success)]/85">
            {order.payment_status === 'paid'
              ? 'Pembayaran diterima. Pesanan diteruskan ke dapur.'
              : order.order_status === 'menunggu_bayar_tunai'
                ? `Tunjukkan nomor #${String(order.short_number ?? 0).padStart(3, '0')} ke kasir untuk membayar.`
                : 'Pesanan tercatat. Selesaikan pembayaran agar masuk dapur.'}
          </p>
          <button
            type="button"
            onClick={() => setShowSuccess(false)}
            className="mt-3 flex h-11 items-center rounded-full border border-[var(--success)]/35 bg-white/50 px-4 text-[13px] font-semibold text-[var(--success)] transition-colors hover:bg-white/80"
          >
            Lihat status pesanan
          </button>
        </section>
      )}

      <header className="pb-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] text-ink-muted">Pesanan Anda</p>
          {isRemote && (
            <span className="rounded-full bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_100%)] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white shadow-[0_4px_10px_-4px_rgb(110_58_12/0.55)]">
              PICKUP
            </span>
          )}
        </div>
        {order.short_number ? (
          <p className="type-hero type-money mt-1 text-[56px] leading-none text-ink">
            #{String(order.short_number).padStart(3, '0')}
          </p>
        ) : (
          <p className="type-display mt-1 text-[24px] text-ink">{order.order_code}</p>
        )}
        {headerDetail.length > 0 && <p className="mt-2 text-[13px] text-ink-muted">{headerDetail.join(' · ')}</p>}

        {isRemote && order.pickup_code && (
          <div className="glass mt-3 rounded-2xl px-4 py-3">
            <p className="text-[12px] text-ink-muted">Kode ambil</p>
            <p className="type-hero type-money text-[40px] leading-tight tracking-[0.15em] text-ink">
              {order.pickup_code}
            </p>
            <p className="text-[12px] text-ink-muted">Tunjukkan kode ini di counter.</p>
          </div>
        )}

        {isRemote && scheduledLabel && (
          <p className="mt-2 text-[13px] text-ink-muted">Jadwal ambil: <b className="text-ink">{scheduledLabel}</b></p>
        )}
      </header>

      {isRemote && closedNote && (
        <div
          className={cn(
            'mt-4 rounded-[18px] border px-4 py-3',
            closedNote.tone === 'danger'
              ? 'border-[var(--danger)]/30 bg-[var(--danger-soft)]/90'
              : 'glass-card'
          )}
        >
          <p
            className={cn(
              'text-[15px] font-semibold',
              closedNote.tone === 'danger' ? 'text-[var(--danger)]' : 'text-ink'
            )}
          >
            {closedNote.title}
          </p>
          <p
            className={cn(
              'mt-0.5 text-[13px]',
              closedNote.tone === 'danger' ? 'text-[var(--danger)]/85' : 'text-ink-muted'
            )}
          >
            {closedNote.body}
          </p>
        </div>
      )}

      {/* Siap diambil */}
      {isReady && (
        <div className="mt-4 flex items-center gap-3 rounded-[18px] border border-[var(--success)]/35 bg-[var(--success-soft)]/90 px-4 py-3 shadow-[0_10px_28px_-16px_rgb(47_107_70/0.45)]">
          <Check className="h-5 w-5 shrink-0 text-[var(--success)]" strokeWidth={2} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-[var(--success)]">Siap diambil</p>
            <p className="text-[13px] text-[var(--success)]/80">
              {order.serving_method === 'ambil_sendiri'
                ? 'Ambil di counter.'
                : 'Pesanan sedang diantar.'}
            </p>
          </div>
        </div>
      )}

      {/* Bayar di kasir */}
      {isCashierPay && !isPaid && !isExpired && (
        <div className="mt-4 rounded-[18px] border border-[var(--warning)]/30 bg-[var(--warning-soft)]/92 px-4 py-3">
          <p className="text-[15px] font-semibold text-[var(--warning)]">Bayar di kasir</p>
          <p className="mt-0.5 text-[13px] text-[var(--warning)]/85">
            Tunjukkan nomor <b>#{String(order.short_number).padStart(3, '0')}</b> ke kasir untuk membayar dan agar pesanan diproses.
          </p>
        </div>
      )}

      {/* Belum dibayar (online) */}
      {!isPaid && !isExpired && order.payment_status === 'pending' && !isCashierPay && (
        <div className="glass-card mt-4 rounded-[18px] px-4 py-3">
          <p className="text-[15px] font-semibold text-ink">Belum dibayar</p>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Selesaikan pembayaran agar pesanan masuk dapur.
          </p>
          <div className="mt-3">
            <PayButton accessToken={accessToken} />
          </div>
        </div>
      )}

      {/* Kedaluwarsa */}
      {isExpired && !isPaid && (
        <div className="mt-4 rounded-[18px] border border-[var(--danger)]/30 bg-[var(--danger-soft)]/92 px-4 py-3">
          <p className="text-[15px] font-semibold text-[var(--danger)]">Waktu pembayaran habis</p>
          <p className="mt-0.5 text-[13px] text-[var(--danger)]/85">
            Pesanan belum masuk dapur. Buat ulang pembayaran untuk melanjutkan.
          </p>
          <Button
            size="lg"
            className="mt-3 w-full rounded-full text-[15px] font-semibold"
            onClick={handleRetryPayment}
            disabled={loading}
          >
            <RefreshCw className="mr-1.5 h-4 w-4" strokeWidth={1.75} />
            {loading ? 'Memproses...' : 'Bayar ulang'}
          </Button>
        </div>
      )}

      {/* Progres */}
      <section className="glass-card mt-5 rounded-[18px] p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="type-title text-[15px] text-ink">Progres pesanan</h2>
          <span className="text-[12px] text-ink-muted">
            {currentStep < 0
              ? isCashierPay
                ? 'Menunggu pembayaran di kasir'
                : 'Menunggu pembayaran'
              : stepLabel}
          </span>
        </div>

        <ol className="mt-3 space-y-2.5">
          {steps.map((step, i) => {
            const done = i < currentStep
            const active = i === currentStep
            return (
              <li key={step.key} className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold',
                    done && 'bg-[var(--success-soft)] text-[var(--success)]',
                    active &&
                      'bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_100%)] text-white shadow-[0_4px_10px_-4px_rgb(110_58_12/0.55)]',
                    !done && !active && 'bg-white/70 text-ink-faint'
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : i + 1}
                </span>
                <span
                  className={cn(
                    'text-[15px]',
                    active ? 'font-semibold text-ink' : done ? 'text-ink-muted' : 'text-ink-faint'
                  )}
                >
                  {step.label}
                </span>
                {active && (
                  <ChevronRight className="ml-auto h-4 w-4 text-[var(--brand-700)]" strokeWidth={1.75} />
                )}
              </li>
            )
          })}
        </ol>
      </section>

      {/* Rincian */}
      <section className="glass-card mt-4 rounded-[18px] p-4">
        <h2 className="type-title mb-2.5 text-[15px] text-ink">Rincian</h2>
        <ul className="space-y-2">
          {order.order_items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="type-money mr-1.5 text-[14px] font-semibold text-ink-muted">{item.qty}×</span>
                <span className="text-[14px] text-ink">{item.menu_name}</span>
                {(item as any).modifiers?.length > 0 && (
                  <span className="block text-[12px] text-ink-muted">
                    {(item as any).modifiers.map((m: any) => m.option_name).join(', ')}
                  </span>
                )}
              </span>
              <span className="type-money shrink-0 text-[14px] text-ink">
                {formatRupiah(item.price * item.qty)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-baseline justify-between border-t border-[var(--line)] pt-3">
          <span className="text-[13px] text-ink-muted">Total</span>
          <span className="type-display type-money text-[20px] text-ink">{formatRupiah(order.total)}</span>
        </div>
        <dl className="mt-2.5 space-y-1 border-t border-[var(--line)] pt-2.5 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-ink-muted">Pembayaran</dt>
            <dd
              className={cn(
                'font-medium',
                isPaid && 'text-[var(--success)]',
                isExpired && 'text-[var(--danger)]'
              )}
            >
              {PAYMENT_LABEL[order.payment_status] ?? order.payment_status}
            </dd>
          </div>
        </dl>
      </section>

      {/* Aksi utama tunggal. "Kembali ke menu" adalah jalur aman, jadi
          tampil lebih tenang; membatalkan pesanan tetap terbaca sebagai bahaya. */}
      <div className="mt-5 space-y-2">
        <Button
          variant="outline"
          size="lg"
          className="w-full rounded-full text-[15px] font-semibold"
          onClick={handleBackToMenu}
        >
          <Home className="mr-1.5 h-4 w-4" strokeWidth={1.75} />
          Kembali ke menu
        </Button>

        {canCancel && (
          <Button
            variant="outline"
            size="lg"
            className="w-full rounded-full border-[var(--danger)]/35 text-[15px] font-semibold text-[var(--danger)] hover:border-[var(--danger)]/60 hover:text-[var(--danger)]"
            onClick={handleCancel}
            disabled={cancelling}
          >
            <Ban className="mr-1.5 h-4 w-4" strokeWidth={1.75} />
            {cancelling ? 'Membatalkan...' : 'Batalkan pesanan'}
          </Button>
        )}
      </div>

      <CustomerTabBar
        active="history"
        tableToken={tableToken}
        menuHref={remoteHref ?? undefined}
      />
    </div>
  )
}