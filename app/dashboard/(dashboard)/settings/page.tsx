'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import { getRemoteSettingsForAdmin, saveRemoteSettings } from './actions'

const DAYS = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'] as const
type Day = (typeof DAYS)[number]

const DEFAULT_HOURS: Record<Day, { open: string; close: string }> = {
  senin: { open: '08:00', close: '21:00' },
  selasa: { open: '08:00', close: '21:00' },
  rabu: { open: '08:00', close: '21:00' },
  kamis: { open: '08:00', close: '21:00' },
  jumat: { open: '08:00', close: '21:00' },
  sabtu: { open: '08:00', close: '21:00' },
  minggu: { open: '09:00', close: '18:00' },
}

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [degraded, setDegraded] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const [hours, setHours] = useState(DEFAULT_HOURS)
  const [maxActive, setMaxActive] = useState(20)
  const [holdMinutes, setHoldMinutes] = useState(30)
  const [estimateMinutes, setEstimateMinutes] = useState(15)
  const [taxPercentage, setTaxPercentage] = useState(0)

  useEffect(() => {
    getRemoteSettingsForAdmin()
      .then((settings) => {
        setDegraded(settings.degraded)
        setEnabled(settings.enabled)
        setMaxActive(settings.maxActive)
        setHoldMinutes(settings.holdMinutes)
        setEstimateMinutes(settings.estimateMinutes)
        setTaxPercentage(settings.taxPercentage)
        if (settings.hours && typeof settings.hours === 'object') {
          setHours((current) => ({ ...current, ...(settings.hours as Record<Day, { open: string; close: string }>) }))
        }
      })
      .catch(() => toast.error('Gagal memuat pengaturan'))
      .finally(() => setLoading(false))
  }, [])

  async function handleSave() {
    setSaving(true)
    try {
      const result = await saveRemoteSettings({
        online_ordering_enabled: enabled,
        opening_hours: hours,
        max_active_online_orders: maxActive,
        pickup_hold_minutes: holdMinutes,
        prep_estimate_minutes: estimateMinutes,
        tax_percentage: taxPercentage,
      })
      if (result.success) toast.success('Pengaturan disimpan')
      else toast.error(result.error)
    } catch {
      toast.error('Gagal menyimpan pengaturan')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="p-6 text-[15px] text-ink-muted">Memuat pengaturan…</div>
  }

  return (
    <div className="max-w-[720px] space-y-6 p-4 md:p-6">
      <p className="text-[14px] text-ink-muted">
        Atur ketersediaan, jam buka, dan kapasitas pesanan ambil di counter.
      </p>

      {degraded && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-3 text-[14px] text-[var(--warning)]">
          Migration 021 belum diterapkan. Pengaturan tidak dapat disimpan sampai migration dijalankan.
        </div>
      )}

      <section className="glass-card rounded-[18px] p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[15px] font-semibold text-ink">Tutup sementara pesan online</p>
            <p className="text-[13px] text-ink-muted">Pelanggan melihat halaman tutup dan tidak bisa checkout.</p>
          </div>
          <Switch checked={!enabled} onCheckedChange={(checked) => setEnabled(!checked)} />
        </div>
      </section>

      <section className="glass-card rounded-[18px] p-4">
        <p className="text-[15px] font-semibold text-ink">Jam buka</p>
        <div className="mt-3 space-y-2">
          {DAYS.map((day) => (
            <div key={day} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-20 shrink-0 capitalize text-[14px] text-ink-muted">{day}</span>
              <div className="flex items-center gap-2">
                <Input
                  type="time"
                  value={hours[day].open}
                  onChange={(e) => setHours((h) => ({ ...h, [day]: { ...h[day], open: e.target.value } }))}
                  className="h-11 w-[7.5rem]"
                />
                <span className="text-[14px] text-ink-faint">–</span>
                <Input
                  type="time"
                  value={hours[day].close === '24:00' ? '23:59' : hours[day].close}
                  disabled={hours[day].close === '24:00'}
                  onChange={(e) => setHours((h) => ({ ...h, [day]: { ...h[day], close: e.target.value } }))}
                  className="h-11 w-[7.5rem]"
                />
              </div>
              {/* Checkbox UI + label: area sentuh 44px, bukan checkbox native 13px */}
              <label className="flex min-h-11 items-center gap-2 text-[12px] text-ink-muted">
                <Checkbox
                  checked={hours[day].close === '24:00'}
                  onCheckedChange={(checked) =>
                    setHours((h) => ({
                      ...h,
                      [day]: { ...h[day], close: checked ? '24:00' : '23:59' },
                    }))
                  }
                />
                tutup 24:00
              </label>
            </div>
          ))}
        </div>
      </section>

      <section className="glass-card grid gap-4 rounded-[18px] p-4 sm:grid-cols-3">
        <label className="text-[13px] text-ink-muted">
          Pajak & layanan (%)
          <Input
            type="number"
            min={0}
            max={20}
            step="0.1"
            value={taxPercentage}
            onChange={(e) => setTaxPercentage(Number(e.target.value))}
            className="mt-1 h-11"
          />
          <span className="mt-1 block text-[12px] text-ink-faint">0–20%. 0 berarti tidak dipungut.</span>
        </label>
        <label className="text-[13px] text-ink-muted">
          Kapasitas antrean
          <Input
            type="number"
            min={1}
            max={200}
            value={maxActive}
            onChange={(e) => setMaxActive(Number(e.target.value))}
            className="mt-1 h-11"
          />
        </label>
        <label className="text-[13px] text-ink-muted">
          Estimasi menit
          <Input
            type="number"
            min={1}
            max={240}
            value={estimateMinutes}
            onChange={(e) => setEstimateMinutes(Number(e.target.value))}
            className="mt-1 h-11"
          />
        </label>
        <label className="text-[13px] text-ink-muted">
          Batas tahan (menit)
          <Input
            type="number"
            min={1}
            max={240}
            value={holdMinutes}
            onChange={(e) => setHoldMinutes(Number(e.target.value))}
            className="mt-1 h-11"
          />
        </label>
      </section>

      <Button className="h-11 px-5" onClick={handleSave} disabled={saving || degraded}>
        {saving ? 'Menyimpan…' : 'Simpan pengaturan'}
      </Button>
    </div>
  )
}
