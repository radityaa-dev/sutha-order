'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, ChevronRight, Minus, Plus, Trash2 } from 'lucide-react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import { Checkbox } from '../ui/checkbox'
import { formatRupiah } from '../../lib/format'
import { cn } from '../../lib/utils'
import { useCustomerCart } from '../../lib/cart-context'
import type { CustomerMenu } from '../../lib/customer/menu-data'
import type { ModeConfig, PaymentOption } from '../../lib/customer/mode-config'
import { DetailSheet } from './item-sheet'
import { estimateMinutes } from '../../lib/remote/estimate'
import { buildSlots, type PickupSlot } from '../../lib/remote/slots'
import { isValidIndonesianPhone } from '../../lib/remote/phone'
import { rememberOrder } from '../../lib/customer/history-store'

/**
 * Layar 3–5 wireframe dalam satu komponen:
 *   Keranjang → Checkout → Metode Pembayaran.
 *
 * Satu langkah per layar, satu tombol aksi utama, tombol kembali di tiap
 * langkah, dan ringkasan total selalu terlihat sebelum membayar.
 * Mode online menambah nomor HP, jadwal ambil, dan verifikasi Turnstile;
 * mode meja menambah jenis penyajian dan boleh bayar tunai di kasir.
 */

type Step = 'cart' | 'checkout' | 'payment'

const SERVING_OPTIONS = [
  { value: 'ambil_sendiri', label: 'Ambil di counter', hint: 'Paling cepat, tanpa biaya antar.' },
  { value: 'antar_meja', label: 'Antar ke meja', hint: 'Kami antar ke meja Anda.' },
  { value: 'antar_gedung', label: 'Diantar ke gedung', hint: 'Untuk pesanan gedung sebelah.' },
] as const

type ServingValue = (typeof SERVING_OPTIONS)[number]['value']

export interface RemoteCheckout {
  minutes: number
  activeOrders: number
  holdMinutes: number
  hours: unknown
  turnstileSiteKey?: string
}

const JAKARTA_DAY_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        options: {
          sitekey: string
          callback?: (token: string) => void
          'expired-callback'?: () => void
          'error-callback'?: () => void
          theme?: 'auto' | 'light' | 'dark'
        }
      ) => string
      reset: (id?: string) => void
      remove?: (id?: string) => void
    }
  }
}

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let turnstileScriptPromise: Promise<void> | null = null

function loadTurnstile(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.turnstile) return Promise.resolve()
  if (turnstileScriptPromise) return turnstileScriptPromise

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`)
    const script = existing ?? document.createElement('script')
    script.src = TURNSTILE_SRC
    script.async = true
    script.defer = true
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error('Gagal memuat Turnstile')))
    if (!existing) document.head.appendChild(script)
  }).catch((err) => {
    turnstileScriptPromise = null
    throw err
  })

  return turnstileScriptPromise
}

function dayLabel(iso: string): string {
  return JAKARTA_DAY_FORMAT.format(new Date(iso))
}

export function CheckoutFlow({
  config,
  menusById,
  taxRate,
  remote,
}: {
  config: ModeConfig
  menusById: Record<string, CustomerMenu>
  taxRate: number
  remote?: RemoteCheckout
}) {
  const { useStore, useUi } = useCustomerCart()
  const items = useStore((s) => s.items)
  const updateQty = useStore((s) => s.updateQty)
  const removeItem = useStore((s) => s.removeItem)
  const setLine = useStore((s) => s.setLine)
  const clearCart = useStore((s) => s.clearCart)
  const open = useUi((s) => s.open)
  const setOpen = useUi((s) => s.setOpen)

  const [step, setStep] = useState<Step>('cart')
  const [editing, setEditing] = useState<{ menu: CustomerMenu; item: any } | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [servingMethod, setServingMethod] = useState<ServingValue>('ambil_sendiri')
  const [paymentMode, setPaymentMode] = useState<PaymentOption['value']>('bayar_sekarang')
  const [pickupMode, setPickupMode] = useState<'asap' | 'scheduled'>('asap')
  const [scheduledFor, setScheduledFor] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const turnstileRef = useRef<HTMLDivElement | null>(null)
  const turnstileIdRef = useRef<string | null>(null)

  const isRemote = !!remote
  const count = items.reduce((n, i) => n + i.qty, 0)
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0)
  const tax = taxRate > 0 ? Math.round((subtotal * taxRate) / 100) : 0
  const total = subtotal + tax
  const servedBy = SERVING_OPTIONS.find((s) => s.value === servingMethod)

  const asapEstimate = useMemo(
    () => (remote ? estimateMinutes(remote.minutes, remote.activeOrders) : 0),
    [remote]
  )

  const slots = useMemo(() => {
    if (!remote) return []
    return buildSlots(new Date(), remote.hours ?? null, 7)
  }, [remote])

  const slotGroups = useMemo(() => {
    const groups: { label: string; slots: PickupSlot[] }[] = []
    for (const slot of slots) {
      const label = dayLabel(slot.iso)
      const last = groups[groups.length - 1]
      if (last && last.label === label) last.slots.push(slot)
      else groups.push({ label, slots: [slot] })
    }
    return groups
  }, [slots])

  // Turnstile hanya untuk pesanan online, dipasang saat layar pembayaran dibuka.
  useEffect(() => {
    const siteKey = remote?.turnstileSiteKey
    if (!open || step !== 'payment' || !isRemote || !siteKey) return
    let cancelled = false
    setTurnstileToken('')

    loadTurnstile()
      .then(() => {
        if (cancelled || !window.turnstile || !turnstileRef.current) return
        if (turnstileIdRef.current) return
        turnstileIdRef.current = window.turnstile.render(turnstileRef.current, {
          sitekey: siteKey,
          callback: (token) => setTurnstileToken(token),
          'expired-callback': () => setTurnstileToken(''),
          'error-callback': () => setTurnstileToken(''),
        })
      })
      .catch(() => toast.error('Verifikasi keamanan belum bisa dimuat. Muat ulang halaman ini.'))

    return () => {
      cancelled = true
      const id = turnstileIdRef.current
      turnstileIdRef.current = null
      if (id && window.turnstile?.remove) {
        try {
          window.turnstile.remove(id)
        } catch {
          /* widget sudah hilang */
        }
      }
    }
  }, [open, step, isRemote, remote?.turnstileSiteKey])

  const resetTurnstile = useCallback(() => {
    setTurnstileToken('')
    if (turnstileIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(turnstileIdRef.current)
      } catch {
        /* widget sudah tidak ada */
      }
    }
  }, [])

  function close() {
    setOpen(false)
    setStep('cart')
  }

  function go(next: Step) {
    if (next === 'checkout') {
      if (items.length === 0) {
        toast.error('Keranjang masih kosong.')
        return
      }
      setStep('checkout')
      return
    }
    if (next === 'payment') {
      if (!name.trim()) {
        toast.error('Mohon isi nama pemesan.')
        return
      }
      if (isRemote && !isValidIndonesianPhone(phone)) {
        toast.error('Nomor HP tidak valid. Contoh: 081234567890')
        return
      }
      if (isRemote && pickupMode === 'scheduled' && !scheduledFor) {
        toast.error('Mohon pilih waktu pengambilan.')
        return
      }
      setStep('payment')
      return
    }
    setStep(next)
  }

  async function placeOrder() {
    if (submitting) return
    if (items.length === 0) {
      toast.error('Keranjang masih kosong. Tambahkan menu terlebih dahulu.')
      return
    }
    if (!name.trim()) {
      toast.error('Mohon isi nama pemesan.')
      return
    }
    if (isRemote && !isValidIndonesianPhone(phone)) {
      toast.error('Nomor HP tidak valid. Contoh: 081234567890')
      return
    }
    if (isRemote && !agreed) {
      toast.error('Mohon setujui kebijakan pesanan terlebih dahulu.')
      return
    }

    const mappedItems = items.map((i) => ({
      menuId: i.id,
      qty: i.qty,
      notes: i.notes ? i.notes : undefined,
      optionIds: i.modifiers.map((m) => m.option_id).filter(Boolean),
    }))

    setSubmitting(true)
    try {
      const url = isRemote ? '/api/orders/remote' : '/api/orders'
      const payload = isRemote
        ? {
            name: name.trim(),
            phone: phone.trim(),
            notes: notes.trim() ? notes.trim() : undefined,
            pickupMode,
            scheduledFor: pickupMode === 'scheduled' ? scheduledFor : undefined,
            agreed: true as const,
            turnstileToken: remote?.turnstileSiteKey ? turnstileToken || undefined : undefined,
            items: mappedItems,
          }
        : {
            token: config.tableToken ?? undefined,
            name: name.trim(),
            notes: notes.trim(),
            serving_method: servingMethod,
            payment_mode: paymentMode,
            items: mappedItems.map((i) => ({ ...i, notes: i.notes ?? '' })),
          }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json().catch(() => null)
      const ok = isRemote ? res.ok && data?.access_token : res.ok
      if (!ok) throw new Error(data?.error || 'Pesanan belum terkirim. Periksa koneksi lalu coba lagi.')

      // Simpan token di perangkat supaya muncul di tab Pesanan Saya (Layar 9).
      rememberOrder(config.historyKey, {
        accessToken: data.access_token,
        orderCode: data.order_code,
        shortNumber: data.short_number ?? null,
        mode: config.mode,
        createdAt: new Date().toISOString(),
        status: isRemote ? 'pending' : paymentMode === 'tunai_kasir' ? 'menunggu_bayar_tunai' : 'pending',
      })

      clearCart()
      setOpen(false)
      // Layar 8: Pesanan Berhasil Diterima.
      window.location.assign(`/order/${data.access_token}?baru=1`)
    } catch (err: any) {
      toast.error(err.message || 'Pesanan belum terkirim. Periksa koneksi lalu coba lagi.')
      resetTurnstile()
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) return null

  return (
    // z-50: harus di atas tab bar bawah (z-40), yang dirender sesudah sheet
    // ini di halaman dan kini menutupi tombol "Lanjut Checkout".
    <div className="stage fixed inset-0 z-50 flex flex-col" role="dialog" aria-modal="true">
      <header className="glass-bar sticky top-0 z-10 flex items-center gap-2 border-b px-2 py-2">
        <button
          type="button"
          onClick={() => {
            if (step === 'cart') close()
            else if (step === 'checkout') setStep('cart')
            else setStep('checkout')
          }}
          aria-label="Kembali"
          className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-white/60 active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="type-title truncate text-[17px] text-ink">
            {step === 'cart' ? 'Keranjang' : step === 'checkout' ? 'Checkout' : 'Metode Pembayaran'}
          </h2>
          <p className="text-[12px] text-ink-muted">
            {step === 'cart'
              ? `${count} item · ${config.headerSubLabel}`
              : step === 'checkout'
                ? (isRemote ? 'Data pemesan & waktu ambil' : 'Data pesanan')
                : 'Pilih cara membayar'}
          </p>
        </div>
        <StepDots step={step} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {step === 'cart' && (
          <CartStep
            items={items}
            menusById={menusById}
            updateQty={updateQty}
            removeItem={removeItem}
            onEdit={(menu, item) => setEditing({ menu, item })}
            taxRate={taxRate}
            subtotal={subtotal}
            tax={tax}
            total={total}
          />
        )}

        {step === 'checkout' && (
          <div className="space-y-5">
            <div>
              <label htmlFor="checkout-name" className="text-[14px] font-semibold text-ink">
                Nama pemesan <span className="text-[var(--danger)]">*</span>
              </label>
              <Input
                id="checkout-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                autoComplete="name"
                placeholder="Nama Anda"
                className="mt-1.5 h-11 rounded-2xl border-white/70 bg-white/60 text-[15px] shadow-[0_6px_18px_rgba(58,29,13,0.06)] focus-visible:border-[var(--brand-300)]"
              />
            </div>

            {isRemote ? (
              <>
                <div>
                  <label htmlFor="checkout-phone" className="text-[14px] font-semibold text-ink">
                    Nomor WhatsApp <span className="text-[var(--danger)]">*</span>
                  </label>
                  <Input
                    id="checkout-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={20}
                    placeholder="081234567890"
                    className="mt-1.5 h-11 rounded-2xl border-white/70 bg-white/60 text-[15px] shadow-[0_6px_18px_rgba(58,29,13,0.06)] focus-visible:border-[var(--brand-300)]"
                  />
                  <p className="mt-1 text-[12px] text-ink-muted">Dipakai kasir bila pesanan perlu dikonfirmasi.</p>
                </div>

                <section>
                  <p className="text-[14px] font-semibold text-ink">Waktu pengambilan</p>
                  <div className="mt-2 space-y-2">
                    <label className="glass-card flex min-h-[52px] cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors has-[:checked]:border-[var(--brand-300)] has-[:checked]:bg-[var(--brand-100)]/90">
                      <input
                        type="radio"
                        name="pickup"
                        checked={pickupMode === 'asap'}
                        onChange={() => setPickupMode('asap')}
                        className="mt-1 h-4 w-4 accent-[var(--brand-700)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium text-ink">Secepatnya</span>
                        <span className="block text-[13px] text-ink-muted">Estimasi siap ±{asapEstimate} menit</span>
                      </span>
                    </label>
                    <label className="glass-card flex min-h-[52px] cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors has-[:checked]:border-[var(--brand-300)] has-[:checked]:bg-[var(--brand-100)]/90">
                      <input
                        type="radio"
                        name="pickup"
                        checked={pickupMode === 'scheduled'}
                        onChange={() => setPickupMode('scheduled')}
                        className="mt-1 h-4 w-4 accent-[var(--brand-700)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium text-ink">Pilih jadwal</span>
                        <span className="block text-[13px] text-ink-muted">Ambil pada jam tertentu</span>
                      </span>
                    </label>
                  </div>

                  {pickupMode === 'scheduled' && (
                    <select
                      aria-label="Jadwal ambil"
                      value={scheduledFor}
                      onChange={(e) => setScheduledFor(e.target.value)}
                      className="mt-2 h-11 w-full rounded-2xl border border-white/70 bg-white/60 px-3 text-[15px] text-ink shadow-[0_6px_18px_rgba(58,29,13,0.06)]"
                    >
                      <option value="">Pilih waktu</option>
                      {slotGroups.map((group) => (
                        <optgroup key={group.label} label={group.label}>
                          {group.slots.map((slot) => (
                            <option key={slot.iso} value={slot.iso}>{slot.label}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  )}
                </section>
              </>
            ) : (
              <section>
                <p className="text-[14px] font-semibold text-ink">Jenis penyajian</p>
                <div className="mt-2 space-y-2">
                  {SERVING_OPTIONS.map((opt) => {
                    const checked = servingMethod === opt.value
                    return (
                      <label
                        key={opt.value}
                        className={cn(
                          'glass-card flex min-h-[56px] cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors',
                          checked && 'border-[var(--brand-300)] bg-[var(--brand-100)]/90'
                        )}
                      >
                        <input
                          type="radio"
                          name="serving"
                          checked={checked}
                          onChange={() => setServingMethod(opt.value)}
                          className="mt-1 h-4 w-4 accent-[var(--brand-700)]"
                        />
                        <span className="min-w-0">
                          <span className="block text-[15px] font-medium text-ink">{opt.label}</span>
                          <span className="block text-[13px] text-ink-muted">{opt.hint}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </section>
            )}

            <div>
              <label htmlFor="checkout-notes" className="text-[14px] font-semibold text-ink">
                Catatan pesanan
              </label>
              <Textarea
                id="checkout-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, 300))}
                maxLength={300}
                rows={2}
                placeholder="Contoh: satu pesanan tanpa sambal"
                className="mt-1.5 rounded-2xl border-white/70 bg-white/60 text-[15px] shadow-[0_6px_18px_rgba(58,29,13,0.06)] focus-visible:border-[var(--brand-300)]"
              />
            </div>

            <Summary subtotal={subtotal} tax={tax} taxRate={taxRate} total={total} />
          </div>
        )}

        {step === 'payment' && (
          <div className="space-y-5">
            <div className="space-y-2">
              {config.paymentOptions.map((opt) => {
                const checked = paymentMode === opt.value
                return (
                  <label
                    key={opt.value}
                    className={cn(
                      'glass-card flex min-h-[64px] cursor-pointer items-start gap-3 rounded-2xl px-3 py-3 transition-colors',
                      checked && 'border-[var(--brand-300)] bg-[var(--brand-100)]/90'
                    )}
                  >
                    <input
                      type="radio"
                      name="payment"
                      checked={checked}
                      onChange={() => setPaymentMode(opt.value)}
                      className="mt-1 h-4 w-4 accent-[var(--brand-700)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-ink">{opt.title}</span>
                      <span className="block text-[13px] leading-snug text-ink-muted">{opt.description}</span>
                    </span>
                  </label>
                )
              })}
            </div>

            <div className="glass-card rounded-2xl px-4 py-3">
              <p className="text-[13px] text-ink-muted">Pesanan</p>
              <p className="text-[14px] text-ink">
                {count} item · {isRemote ? 'Ambil di counter' : servedBy?.label} · atas nama {name.trim()}
              </p>
              {isRemote && pickupMode === 'scheduled' && scheduledFor && (
                <p className="mt-0.5 text-[13px] text-ink-muted">
                  Jadwal ambil: {JAKARTA_DAY_FORMAT.format(new Date(scheduledFor))} {new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(scheduledFor))} WIB
                </p>
              )}
            </div>

            <Summary subtotal={subtotal} tax={tax} taxRate={taxRate} total={total} />

            {isRemote && (
              <>
                <p className="text-[12px] leading-relaxed text-ink-muted">
                  Pesanan yang sudah diproses dapur tidak dapat dibatalkan atau diuangkan kembali.
                  Silakan ambil dalam {remote.holdMinutes} menit setelah status siap.
                </p>

                <label className="flex items-start gap-2 text-[13px] text-ink">
                  <Checkbox
                    checked={agreed}
                    onCheckedChange={(checked) => setAgreed(checked === true)}
                    className="mt-0.5"
                  />
                  <span>Saya menyetujui kebijakan pesanan di atas.</span>
                </label>

                {remote?.turnstileSiteKey && <div ref={turnstileRef} className="min-h-[65px]" />}
              </>
            )}
          </div>
        )}
      </div>

      <footer className="glass-bar shrink-0 border-t p-4">
        {step === 'cart' && (
          <Button
            className="h-12 w-full rounded-full text-[15px] font-semibold"
            onClick={() => go('checkout')}
            disabled={items.length === 0}
            data-testid="lanjut-checkout"
          >
            Lanjut Checkout
            <ChevronRight className="ml-1 h-4 w-4" strokeWidth={2.25} />
          </Button>
        )}
        {step === 'checkout' && (
          <Button className="h-12 w-full rounded-full text-[15px] font-semibold" onClick={() => go('payment')}>
            Pilih Pembayaran
            <ChevronRight className="ml-1 h-4 w-4" strokeWidth={2.25} />
          </Button>
        )}
        {step === 'payment' && (
          <Button
            className="h-12 w-full rounded-full text-[15px] font-semibold"
            onClick={placeOrder}
            disabled={submitting}
          >
            {submitting
              ? 'Memproses…'
              : !isRemote && paymentMode === 'tunai_kasir'
                ? `Pesan, bayar ${formatRupiah(total)} di kasir`
                : `Pesan dan bayar ${formatRupiah(total)}`}
          </Button>
        )}
      </footer>

      {editing && (
        <DetailSheet
          menu={editing.menu}
          editing={editing.item}
          onClose={() => setEditing(null)}
          onSave={(patch, lineId) => setLine(patch, lineId)}
        />
      )}
    </div>
  )
}

function StepDots({ step }: { step: Step }) {
  const idx = step === 'cart' ? 0 : step === 'checkout' ? 1 : 2
  return (
    <div className="flex shrink-0 items-center gap-1 pr-2" aria-hidden>
      {[0, 1, 2].map((n) => (
        <span
          key={n}
          className={cn(
            'h-1.5 rounded-full transition-all',
            n === idx ? 'w-5 bg-[var(--brand-700)]' : 'w-1.5 bg-[var(--line)]'
          )}
        />
      ))}
    </div>
  )
}

function Summary({
  subtotal, tax, taxRate, total,
}: { subtotal: number; tax: number; taxRate: number; total: number }) {
  return (
    <dl className="glass-card space-y-1.5 rounded-2xl p-4 text-[14px]">
      <div className="flex justify-between">
        <dt className="text-ink-muted">Subtotal</dt>
        <dd className="type-money text-ink">{formatRupiah(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-ink-muted">
          {taxRate > 0 ? `Pajak & biaya layanan (${taxRate}%)` : 'Pajak & biaya layanan'}
        </dt>
        <dd className="type-money text-ink">
          {taxRate > 0 ? formatRupiah(tax) : 'Tidak ada'}
        </dd>
      </div>
      <div className="flex justify-between border-t border-[var(--line)] pt-1.5">
        <dt className="font-semibold text-ink">Total</dt>
        <dd className="type-display type-money text-[19px] font-semibold text-ink">{formatRupiah(total)}</dd>
      </div>
      <p className="pt-1 text-[12px] text-ink-faint">Total final dihitung server, termasuk pajak bila ada.</p>
    </dl>
  )
}

function CartStep({
  items, menusById, updateQty, removeItem, onEdit, taxRate, subtotal, tax, total,
}: {
  items: any[]
  menusById: Record<string, CustomerMenu>
  updateQty: (lineId: string, delta: number) => void
  removeItem: (lineId: string) => void
  onEdit: (menu: CustomerMenu, item: any) => void
  taxRate: number
  subtotal: number
  tax: number
  total: number
}) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center">
        <p className="text-[16px] font-medium text-ink">Keranjang masih kosong</p>
        <p className="max-w-[30ch] text-[13px] text-ink-muted">
          Pilih menu, lalu tekan Tambah untuk memasukkannya ke sini.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.lineId} className="glass-card rounded-2xl p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-ink">{item.name}</p>
              {item.modifiers.length > 0 && (
                <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">
                  {item.modifiers.map((m: any) => m.option_name).join(', ')}
                </p>
              )}
              {item.notes && (
                <p className="mt-0.5 text-[13px] italic leading-snug text-ink-muted">{item.notes}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeItem(item.lineId)}
              aria-label={`Hapus ${item.name}`}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="type-money text-[14px] text-ink-muted">{formatRupiah(item.price)}</p>
              {menusById[item.id] && (
                <button
                  type="button"
                  onClick={() => onEdit(menusById[item.id], item)}
                  className="mt-1 flex h-11 items-center text-[13px] font-medium text-[var(--brand-700)]"
                >
                  Edit
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateQty(item.lineId, -1)}
                aria-label={`Kurangi ${item.name}`}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] bg-white/60 text-ink transition-transform active:scale-90"
              >
                <Minus className="h-4 w-4" strokeWidth={2} />
              </button>
              <span className="type-money w-8 text-center text-[16px] font-semibold text-ink">{item.qty}</span>
              <button
                type="button"
                onClick={() => updateQty(item.lineId, 1)}
                aria-label={`Tambah ${item.name}`}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] bg-white/60 text-ink transition-transform active:scale-90"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      ))}

      <Summary subtotal={subtotal} tax={tax} taxRate={taxRate} total={total} />
    </div>
  )
}
