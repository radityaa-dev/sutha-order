'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../ui/button'
import { Drawer, DrawerContent, DrawerTrigger } from '../ui/drawer'
import { RadioGroup, RadioGroupItem } from '../ui/radio-group'
import { Checkbox } from '../ui/checkbox'
import { Label } from '../ui/label'
import { Textarea } from '../ui/textarea'
import { formatRupiah } from '../../lib/format'
import { Plus, Minus, ArrowLeft, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '../../lib/utils'
import type { CartItem } from '../../lib/store'

export interface ItemSheetValue {
  qty: number
  notes: string
  selections: Record<string, string[]>
}

/**
 * Detail satu menu: layar penuh, foto besar, grup add-on dari data, catatan,
 * stepper jumlah, dan satu tombol aksi.
 *
 * Dipakai untuk menambah item baru maupun mengubah baris keranjang yang sudah
 * ada (`editing`). Saat mengubah, tombolnya menjadi "Simpan Perubahan".
 */
export function ItemSheet({
  menu,
  children,
  editing,
  onAdd,
  onSave,
  disabled = false,
  disabledHint = 'Toko sedang tutup',
}: {
  menu: any
  children: React.ReactElement
  /** Baris keranjang yang sedang diubah; kosong berarti tambah baru. */
  editing?: CartItem | null
  onAdd?: (value: Omit<CartItem, 'lineId'>) => void
  onSave?: (patch: Omit<CartItem, 'lineId'>, lineId: string) => void
  disabled?: boolean
  disabledHint?: string
}) {
  const [open, setOpen] = useState(false)
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState('')
  const [selections, setSelections] = useState<Record<string, string[]>>({})
  const [errors, setErrors] = useState<Record<string, boolean>>({})
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const groups: any[] = menu.modifier_groups ?? []

  // Saat mengubah baris, isi formulir dari nilai yang tersimpan.
  useEffect(() => {
    if (!open) return
    if (editing) {
      setQty(editing.qty)
      setNotes(editing.notes)
      const next: Record<string, string[]> = {}
      for (const g of groups) {
        const ids = editing.modifiers
          .filter((m) => m.group_name === g.name)
          .map((m) => m.option_id)
          .filter(Boolean)
        if (ids.length > 0) next[g.id] = ids
      }
      setSelections(next)
    } else {
      setQty(1)
      setNotes('')
      setSelections({})
    }
    setErrors({})
  }, [open, editing, groups])

  const basePrice = menu.price
  const addonPrice = useMemo(() => {
    let total = 0
    for (const g of groups) {
      for (const optId of selections[g.id] ?? []) {
        const opt = g.options?.find((o: any) => o.id === optId)
        if (opt) total += opt.price_delta
      }
    }
    return total
  }, [groups, selections])

  const total = (basePrice + addonPrice) * qty

  const missingRequired = useMemo(
    () =>
      groups.filter((g) => {
        if (!g.is_required) return false
        const selected = selections[g.id] || []
        return selected.length < (g.min_select || 1)
      }),
    [groups, selections]
  )

  function handleSelect(groupId: string, optionId: string, type: string) {
    setErrors((prev) => ({ ...prev, [groupId]: false }))
    setSelections((prev) => {
      const current = prev[groupId] || []
      const group = groups.find((g) => g.id === groupId)

      if (type === 'single') return { ...prev, [groupId]: [optionId] }

      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) }
      }
      if (group?.max_select && current.length >= group.max_select) {
        toast.error(`Maksimal ${group.max_select} pilihan`)
        return prev
      }
      return { ...prev, [groupId]: [...current, optionId] }
    })
  }

  function handleSubmit() {
    if (disabled) return

    if (missingRequired.length > 0) {
      const firstMissing = missingRequired[0]
      setErrors((prev) => ({ ...prev, [firstMissing.id]: true }))
      const el = groupRefs.current[firstMissing.id]
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.querySelector('input')?.focus({ preventScroll: true })
      toast.error(`Pilih 1 opsi: ${firstMissing.name}`)
      return
    }

    const selectedOptions = groups.flatMap((g) =>
      (selections[g.id] ?? []).map((id) => {
        const opt = g.options.find((o: any) => o.id === id)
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
      price: basePrice + addonPrice,
      qty,
      notes,
      modifiers: selectedOptions,
      base_price: basePrice,
    }

    if (editing && onSave) {
      onSave(patch, editing.lineId)
      toast.success('Perubahan disimpan')
    } else if (onAdd) {
      onAdd(patch)
      toast.success('Ditambahkan ke keranjang')
    }
    setOpen(false)
  }

  const isEdit = !!editing

  return (
    <Drawer modal open={open} onOpenChange={setOpen}>
      <DrawerTrigger render={children} />
      <DrawerContent
        data-testid="item-sheet"
        className="flex h-[96vh] flex-col rounded-t-[var(--radius-lg)] p-0"
      >
        {/* Tombol kembali selalu terlihat di atas foto. */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Kembali"
          className="absolute left-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)]/95 text-ink backdrop-blur"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        </button>

        <div className="flex-1 overflow-y-auto">
          {menu.image_url && (
            <div className="relative h-64 w-full bg-[var(--surface-sunken)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={menu.image_url} className="h-full w-full object-cover" alt={menu.name} />
            </div>
          )}

          <div className="space-y-4 p-4">
            <div>
              <h2 className="type-title text-[21px] leading-snug text-ink">{menu.name}</h2>
              {menu.description && (
                <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{menu.description}</p>
              )}
              <p className="type-display type-money mt-2 text-[22px] text-ink">
                {formatRupiah(basePrice)}
              </p>
            </div>

            {groups.map((g) => {
              const hasError = errors[g.id]
              const isSingle = g.selection_type === 'single'
              const limitLabel = isSingle
                ? g.is_required
                  ? 'Wajib · pilih 1'
                  : 'Opsional · pilih 1'
                : g.is_required
                  ? `Wajib · pilih ${g.min_select || 1}`
                  : `Opsional · maks ${g.max_select || 'bebas'}`

              return (
                <div
                  key={g.id}
                  ref={(el) => {
                    groupRefs.current[g.id] = el
                  }}
                  id={`group-${g.id}`}
                  data-testid="addon-group"
                  data-group-name={g.name}
                  data-required={g.is_required ? 'true' : 'false'}
                  className={cn(
                    'rounded-[var(--radius-sm)] border p-3 transition-colors',
                    hasError ? 'border-[var(--danger)] bg-[var(--danger-soft)]' : 'border-[var(--line)]'
                  )}
                >
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <p className="text-[15px] font-semibold text-ink">
                      {g.name}
                      {g.is_required && <span className="ml-1 text-[var(--danger)]">*</span>}
                    </p>
                    <span className="shrink-0 text-[12px] text-ink-faint">{limitLabel}</span>
                  </div>

                  {hasError && (
                    <p
                      className="mb-2 flex items-center gap-1 text-[13px] font-semibold text-[var(--danger)]"
                      role="alert"
                    >
                      <AlertCircle className="h-4 w-4" strokeWidth={2} aria-hidden />
                      Pilih 1 opsi
                    </p>
                  )}

                  {isSingle ? (
                    <RadioGroup
                      aria-invalid={hasError}
                      value={selections[g.id]?.[0]}
                      onValueChange={(val) => handleSelect(g.id, val, 'single')}
                    >
                      {g.options.map((opt: any) => (
                        <div key={opt.id} className="flex min-h-[44px] items-center gap-3">
                          <RadioGroupItem value={opt.id} id={opt.id} />
                          <Label
                            htmlFor={opt.id}
                            className="flex flex-1 cursor-pointer items-center justify-between text-[15px] text-ink"
                          >
                            {opt.name}
                            {opt.price_delta > 0 && (
                              <span className="type-money text-[13px] text-ink-faint">
                                + {formatRupiah(opt.price_delta)}
                              </span>
                            )}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                  ) : (
                    <div className="space-y-1" aria-invalid={hasError}>
                      {g.options.map((opt: any) => (
                        <div key={opt.id} className="flex min-h-[44px] items-center gap-3">
                          <Checkbox
                            checked={selections[g.id]?.includes(opt.id)}
                            onCheckedChange={() => handleSelect(g.id, opt.id, 'multiple')}
                            id={opt.id}
                          />
                          <Label
                            htmlFor={opt.id}
                            className="flex flex-1 cursor-pointer items-center justify-between text-[15px] text-ink"
                          >
                            {opt.name}
                            {opt.price_delta > 0 && (
                              <span className="type-money text-[13px] text-ink-faint">
                                + {formatRupiah(opt.price_delta)}
                              </span>
                            )}
                          </Label>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}

            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label>Catatan</Label>
                <span className="type-money text-[12px] text-ink-faint">{notes.length}/200</span>
              </div>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, 200))}
                placeholder="Contoh: tanpa bawang"
                maxLength={200}
                rows={2}
                className="text-[15px]"
              />
            </div>
          </div>
        </div>

        <div className="shrink-0 space-y-3 border-t border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] text-ink-muted">Jumlah</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setQty(Math.max(1, qty - 1))}
                aria-label="Kurangi jumlah"
                disabled={qty <= 1}
              >
                <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </Button>
              <span className="type-money w-9 text-center text-[17px] font-semibold text-ink">{qty}</span>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setQty(qty + 1)}
                aria-label="Tambah jumlah"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              </Button>
            </div>
          </div>

          <Button
            className="w-full text-[15px] font-semibold"
            size="lg"
            onClick={handleSubmit}
            disabled={disabled}
            data-testid={isEdit ? 'save-change' : 'add-to-cart'}
          >
            {disabled ? disabledHint : isEdit ? 'Simpan Perubahan' : `Tambah ke Keranjang · ${formatRupiah(total)}`}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
