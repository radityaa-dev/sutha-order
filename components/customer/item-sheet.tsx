'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Minus, Plus } from 'lucide-react'
import { Button } from '../ui/button'
import { Textarea } from '../ui/textarea'
import { formatRupiah } from '../../lib/format'
import { cn } from '../../lib/utils'
import type { CartItem } from '../../lib/store'
import type { CustomerMenu } from '../../lib/customer/menu-data'

/**
 * Layar 2 wireframe: Detail Menu.
 * Foto besar, pilihan add-on per grup (wajib ditandai), catatan, dan stepper
 * jumlah. Satu tombol aksi utama di bawah: Tambah ke Keranjang / Simpan.
 * Komponen dipasang hanya saat dibuka; tutup lewat `onClose`.
 */

interface DetailSheetProps {
  menu: CustomerMenu
  /** Nilai lama saat mengedit baris keranjang. */
  editing?: CartItem | null
  disabled?: boolean
  onClose: () => void
  onAdd?: (value: Omit<CartItem, 'lineId'>) => void
  onSave?: (patch: Omit<CartItem, 'lineId'>, lineId: string) => void
}

interface GroupState {
  id: string
  name: string
  selection_type: 'single' | 'multiple'
  is_required: boolean
  min_select: number
  max_select: number | null
  options: { id: string; name: string; price_delta: number }[]
}

export function DetailSheet({
  menu,
  editing = null,
  disabled = false,
  onClose,
  onAdd,
  onSave,
}: DetailSheetProps) {
  const [qty, setQty] = useState(editing?.qty ?? 1)
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [selections, setSelections] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {}
    if (editing) {
      for (const mod of editing.modifiers) {
        initial[mod.group_name] = [...(initial[mod.group_name] ?? []), mod.option_name]
      }
    }
    return initial
  })
  const [errorGroup, setErrorGroup] = useState<string | null>(null)

  const groups: GroupState[] = (menu.modifier_groups ?? []).map((g: any) => ({
    id: g.id,
    name: g.name,
    selection_type: g.selection_type,
    is_required: !!g.is_required,
    min_select: g.min_select ?? (g.is_required ? 1 : 0),
    max_select: g.max_select ?? null,
    options: g.options ?? [],
  }))

  const missingRequired = groups.filter(
    (g) => g.is_required && (selections[g.id]?.length ?? 0) < Math.max(1, g.min_select)
  )

  const basePrice = menu.price
  const addonPrice = groups.reduce((sum, g) => {
    const chosen = selections[g.id] ?? []
    return (
      sum +
      chosen.reduce((s, optionId) => {
        const opt = g.options.find((o) => o.id === optionId)
        return s + (opt?.price_delta ?? 0)
      }, 0)
    )
  }, 0)
  const unitPrice = basePrice + addonPrice

  function close() {
    onClose?.()
  }

  function handleSelect(group: GroupState, optionId: string) {
    setErrorGroup(null)
    setSelections((prev) => {
      const current = prev[group.id] ?? []
      if (group.selection_type === 'single') {
        return { ...prev, [group.id]: [optionId] }
      }
      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) }
      }
      if (group.max_select !== null && current.length >= group.max_select) {
        toast.error(`Pilih maksimal ${group.max_select} untuk ${group.name}.`)
        return prev
      }
      return { ...prev, [group.id]: [...current, optionId] }
    })
  }

  function handleSubmit() {
    if (disabled) return
    if (missingRequired.length > 0) {
      setErrorGroup(missingRequired[0].id)
      toast.error(`Mohon pilih ${missingRequired[0].name} terlebih dahulu.`)
      return
    }

    const modifiers = groups.flatMap((g) =>
      (selections[g.id] ?? []).map((optionId) => {
        const opt = g.options.find((o) => o.id === optionId)!
        return {
          group_name: g.name,
          option_name: opt.name,
          price_delta: opt.price_delta,
          option_id: opt.id,
        }
      })
    )

    const patch: Omit<CartItem, 'lineId'> = {
      id: menu.id,
      name: menu.name,
      price: unitPrice,
      qty,
      notes: notes.trim(),
      modifiers,
      base_price: basePrice,
    }

    if (editing && onSave) {
      onSave(patch, editing.lineId)
      toast.success('Perubahan disimpan')
    } else if (onAdd) {
      onAdd(patch)
      toast.success(`${menu.name} masuk keranjang`)
    }
    close()
  }

  const isEdit = !!editing

  return (
    <div
      className="stage fixed inset-0 z-50 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={menu.name}
    >
      {/* Tombol kembali selalu terlihat di atas foto */}
      <button
        type="button"
        onClick={close}
        aria-label="Kembali"
        className="glass absolute left-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full text-ink transition-transform duration-150 ease-out active:scale-95"
      >
        <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden />
      </button>

      <div className="flex-1 overflow-y-auto">
        {menu.image_url ? (
          <div className="relative h-72 w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={menu.image_url} className="h-full w-full object-cover" alt={menu.name} />
            {/* Pudar ke latar supaya tepi foto menyatu dengan panggung */}
            <div
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-24"
              style={{ background: 'linear-gradient(to top, #f7f4ef, transparent)' }}
            />
          </div>
        ) : (
          <div className="h-40 w-full" />
        )}

        <div className={cn('space-y-5 px-4 pb-6', menu.image_url ? '-mt-6 relative' : 'pt-4')}>
          <div>
            {menu.categories?.name && (
              <p className="text-[11px] font-semibold tracking-wide text-ink-faint">
                {menu.categories.name}
              </p>
            )}
            <h2 className="type-title mt-0.5 text-[22px] leading-snug text-ink">{menu.name}</h2>
            {menu.description && (
              <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{menu.description}</p>
            )}
            <p className="type-display type-money mt-2 text-[22px] text-ink">
              {formatRupiah(basePrice)}
            </p>
          </div>

          {groups.map((group) => {
            const hasError = errorGroup === group.id
            return (
              <section key={group.id}>
                <p className="text-[14px] font-semibold text-ink">
                  {group.name}
                  {group.is_required && (
                    <span className="ml-1.5 rounded-md bg-[var(--brand-100)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--brand-700)]">
                      Wajib
                    </span>
                  )}
                </p>
                <div className="mt-2 space-y-2">
                  {group.options.map((opt) => {
                    const checked = (selections[group.id] ?? []).includes(opt.id)
                    return (
                      <label
                        key={opt.id}
                        className={cn(
                          'flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 transition-[background-color,border-color,box-shadow] duration-150',
                          checked
                            ? 'border-[var(--brand-300)] bg-[var(--brand-100)]/90 shadow-[inset_0_1px_0_rgb(255_255_255/0.6)]'
                            : 'glass-card',
                          hasError && !checked && 'border-[var(--danger)]'
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input
                            type={group.selection_type === 'single' ? 'radio' : 'checkbox'}
                            name={`group-${group.id}`}
                            checked={checked}
                            onChange={() => handleSelect(group, opt.id)}
                            className="h-4 w-4 shrink-0 accent-[var(--brand-700)]"
                          />
                          <span className="truncate text-[15px] text-ink">{opt.name}</span>
                        </span>
                        {opt.price_delta > 0 && (
                          <span className="type-money shrink-0 text-[14px] text-ink-muted">
                            +{formatRupiah(opt.price_delta)}
                          </span>
                        )}
                      </label>
                    )
                  })}
                </div>
              </section>
            )
          })}

          <section>
            <label htmlFor="detail-notes" className="text-[14px] font-semibold text-ink">
              Catatan
            </label>
            <Textarea
              id="detail-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 200))}
              maxLength={200}
              rows={2}
              placeholder="Contoh: tanpa es, pedas"
              className="mt-1.5 rounded-2xl border-white/70 bg-white/60 text-[15px] shadow-[0_6px_18px_rgba(58,29,13,0.06)] focus-visible:border-[var(--brand-300)]"
            />
          </section>
        </div>
      </div>

      <div className="glass-bar shrink-0 border-t p-4">
        <div className="flex items-center gap-3">
          <div className="glass flex items-center gap-1 rounded-full">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              disabled={qty <= 1}
              aria-label="Kurangi jumlah"
              className="flex h-12 w-12 items-center justify-center rounded-full text-ink transition-transform active:scale-90 disabled:opacity-40"
            >
              <Minus className="h-4 w-4" strokeWidth={2} />
            </button>
            <span className="type-money w-7 text-center text-[16px] font-semibold text-ink">{qty}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(99, q + 1))}
              aria-label="Tambah jumlah"
              className="flex h-12 w-12 items-center justify-center rounded-full text-ink transition-transform active:scale-90"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
          <Button
            className="h-12 min-w-0 flex-1 rounded-full text-[15px] font-semibold"
            onClick={handleSubmit}
            disabled={disabled}
          >
            {disabled
              ? 'Toko sedang tutup'
              : `${isEdit ? 'Simpan Perubahan' : 'Tambah ke Keranjang'} · ${formatRupiah(unitPrice * qty)}`}
          </Button>
        </div>
      </div>
    </div>
  )
}
