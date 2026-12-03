'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useCustomerCart } from '../../lib/cart-context'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import { Checkbox } from '../ui/checkbox'
import { CartLines } from './cart-lines'
import { formatRupiah } from '../../lib/format'
import { estimateMinutes } from '../../lib/remote/estimate'
import { buildSlots, type PickupSlot } from '../../lib/remote/slots'
import { isValidIndonesianPhone } from '../../lib/remote/phone'

interface RemoteCartSheetProps {
  minutes: number
  activeOrders: number
  holdMinutes: number
  turnstileSiteKey?: string
  /** Opening hours from store_settings; undefined/null means unrestricted. */
  hours?: unknown
}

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
        },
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

const JAKARTA_DAY_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

function dayLabel(iso: string): string {
  return JAKARTA_DAY_FORMAT.format(new Date(iso))
}

export function RemoteCartSheet({
  minutes,
  activeOrders,
  holdMinutes,
  turnstileSiteKey,
  hours,
}: RemoteCartSheetProps) {
  const { store, ui, mode } = useCustomerCart()
  const items = store((s) => s.items)
  const updateQty = store((s) => s.updateQty)
  const removeItem = store((s) => s.removeItem)
  const setLine = store((s) => s.setLine)
  const clearCart = store((s) => s.clearCart)
  const open = ui((s) => s.open)
  const setOpen = ui((s) => s.setOpen)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [pickupMode, setPickupMode] = useState<'asap' | 'scheduled'>('asap')
  const [scheduledFor, setScheduledFor] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [slots, setSlots] = useState<PickupSlot[]>([])

  const turnstileRef = useRef<HTMLDivElement | null>(null)
  const turnstileIdRef = useRef<string | null>(null)

  // Slot dihitung di klien saja agar hasil render server dan klien tidak berbeda.
  // `hours` berasal dari props (objek JSON Supabase); dipakai bentuk string-nya
  // sebagai dependensi agar referensi objek baru tidak memicu efek berulang.
  const hoursKey = useMemo(() => JSON.stringify(hours ?? null), [hours])
  useEffect(() => {
    if (!open) return
    setSlots(buildSlots(new Date(), JSON.parse(hoursKey), 7))
  }, [open, hoursKey])

  // Pasang widget Turnstile saat sheet dibuka.
  useEffect(() => {
    if (!open || !turnstileSiteKey) return
    let cancelled = false
    setTurnstileToken('')

    loadTurnstile()
      .then(() => {
        if (cancelled || !window.turnstile || !turnstileRef.current) return
        if (turnstileIdRef.current) return
        turnstileIdRef.current = window.turnstile.render(turnstileRef.current, {
          sitekey: turnstileSiteKey,
          callback: (token) => setTurnstileToken(token),
          'expired-callback': () => setTurnstileToken(''),
          'error-callback': () => setTurnstileToken(''),
        })
      })
      .catch(() => toast.error('Verifikasi keamanan gagal dimuat. Muat ulang halaman.'))

    return () => {
      cancelled = true
      // Sheet tertutup = wadah widget ikut lepas. Hapus widget agar id lama
      // tidak dipakai ulang saat sheet dibuka kembali.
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
  }, [open, turnstileSiteKey])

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

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0)
  const asapEstimate = useMemo(() => estimateMinutes(minutes, activeOrders), [minutes, activeOrders])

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

  async function handleSubmit() {
    if (submitting) return

    if (items.length === 0) {
      toast.error('Keranjang masih kosong.')
      return
    }
    if (!name.trim()) {
      toast.error('Nama wajib diisi.')
      return
    }
    if (!isValidIndonesianPhone(phone)) {
      toast.error('Nomor HP tidak valid. Contoh: 081234567890')
      return
    }
    if (pickupMode === 'scheduled' && !scheduledFor) {
      toast.error('Pilih waktu pengambilan.')
      return
    }
    if (!agreed) {
      toast.error('Centang persetujuan kebijakan pesanan.')
      return
    }

    const payload = {
      name: name.trim(),
      phone: phone.trim(),
      notes: notes.trim() ? notes.trim() : undefined,
      pickupMode,
      scheduledFor: pickupMode === 'scheduled' ? scheduledFor : undefined,
      agreed: true as const,
      turnstileToken: turnstileSiteKey ? turnstileToken || undefined : undefined,
      items: items.map((i) => ({
        menuId: i.id,
        qty: i.qty,
        notes: i.notes ? i.notes : undefined,
        optionIds: i.modifiers.map((m) => m.option_id).filter(Boolean),
      })),
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/orders/remote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      let data: any = null
      try {
        data = await res.json()
      } catch {
        data = null
      }

      if (!res.ok || !data?.access_token) {
        throw new Error(data?.error || 'Pesanan gagal dibuat. Coba lagi.')
      }

      clearCart()
      setOpen(false)
      window.location.assign('/order/' + data.access_token)
    } catch (err: any) {
      toast.error(err?.message || 'Pesanan gagal dibuat. Coba lagi.')
      resetTurnstile()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-[var(--radius-lg)] p-4">
        <SheetHeader className="p-0">
          <SheetTitle className="type-title text-[18px] text-ink">Keranjang</SheetTitle>
        </SheetHeader>
        <p className="mt-1 text-[13px] text-ink-muted">Ambil di counter</p>

        <CartLines items={items} updateQty={updateQty} removeItem={removeItem} setLine={setLine} disabled={!mode} />

        <div className="flex items-baseline justify-between border-t border-[var(--line)] pt-3">
          <span className="text-[13px] text-ink-muted">Subtotal</span>
          <span className="type-display type-money text-[20px] text-ink">{formatRupiah(subtotal)}</span>
        </div>

        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit()
          }}
        >
          <div>
            <label htmlFor="remote-name" className="mb-1 block text-[13px] font-medium text-ink">
              Nama
            </label>
            <Input
              id="remote-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoComplete="name"
              placeholder="Nama pemesan"
              className="h-11 text-[15px]"
            />
          </div>

          <div>
            <label htmlFor="remote-phone" className="mb-1 block text-[13px] font-medium text-ink">
              Nomor HP
            </label>
            <Input
              id="remote-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              placeholder="081234567890"
              className="h-11 text-[15px]"
            />
          </div>

          <div>
            <label htmlFor="remote-notes" className="mb-1 block text-[13px] font-medium text-ink">
              Catatan <span className="text-ink-faint">(opsional)</span>
            </label>
            <Textarea
              id="remote-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 200))}
              maxLength={200}
              rows={2}
              placeholder="Mis. tanpa sambal"
              className="text-[15px]"
            />
          </div>

          <fieldset>
            <legend className="mb-1 block text-[13px] font-medium text-ink">Waktu pengambilan</legend>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[14px] text-ink">
                <input
                  type="radio"
                  name="remote-pickup-mode"
                  value="asap"
                  checked={pickupMode === 'asap'}
                  onChange={() => setPickupMode('asap')}
                  className="h-4 w-4 accent-[var(--brand-700)]"
                />
                <span>
                  Secepatnya · estimasi <b>{asapEstimate} menit</b>
                </span>
              </label>
              <label className="flex items-center gap-2 text-[14px] text-ink">
                <input
                  type="radio"
                  name="remote-pickup-mode"
                  value="scheduled"
                  checked={pickupMode === 'scheduled'}
                  onChange={() => setPickupMode('scheduled')}
                  className="h-4 w-4 accent-[var(--brand-700)]"
                />
                <span>Pilih jadwal</span>
              </label>
            </div>
          </fieldset>

          {pickupMode === 'scheduled' && (
            <div>
              <label htmlFor="remote-slot" className="mb-1 block text-[13px] font-medium text-ink">
                Jadwal ambil
              </label>
              <select
                id="remote-slot"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="h-11 w-full rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] px-3 text-[15px] text-ink"
              >
                <option value="">Pilih waktu</option>
                {slotGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.slots.map((slot) => (
                      <option key={slot.iso} value={slot.iso}>
                        {slot.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          <p className="text-[12px] text-ink-muted">
            Tidak ada refund setelah pesanan diproses dapur. Pesanan ditahan {holdMinutes} menit setelah siap.
          </p>

          <label className="flex items-start gap-2 text-[13px] text-ink">
            <Checkbox
              checked={agreed}
              onCheckedChange={(checked) => setAgreed(checked === true)}
              className="mt-0.5"
            />
            <span>Saya menyetujui kebijakan pesanan di atas.</span>
          </label>

          {turnstileSiteKey && <div ref={turnstileRef} className="min-h-[65px]" />}

          <Button
            type="submit"
            className="h-12 w-full rounded-[var(--radius-sm)] text-[15px] font-semibold"
            disabled={submitting || items.length === 0}
          >
            {submitting ? 'Memproses...' : 'Bayar sekarang'}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
