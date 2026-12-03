'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import { Search, X, Utensils } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import { AddButton } from './add-button'
import { cn } from '../../lib/utils'

export interface MenuItem {
  id: string
  name: string
  description?: string | null
  price: number
  image_url?: string | null
  is_available: boolean
  categories?: { name?: string } | null
  modifier_groups?: any[]
}

/**
 * Daftar menu pelanggan: pencarian, chip kategori, dan kartu.
 *
 * Elemen utama tiap kartu adalah foto. Kartu menampilkan kategori kecil, nama,
 * harga "mulai dari", status ketersediaan, dan tombol tambah. Tombol tambah
 * dinonaktifkan saat toko tutup (`disabled`) tanpa menyembunyikan menu.
 */
export function MenuBrowser({
  menus,
  disabled = false,
  disabledHint = 'Toko sedang tutup',
}: {
  menus: MenuItem[]
  disabled?: boolean
  disabledHint?: string
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('')

  const categories = useMemo(
    () => Array.from(new Set(menus.map((m) => m.categories?.name).filter(Boolean))) as string[],
    [menus]
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return menus.filter((m) => {
      const inCategory = !category || m.categories?.name === category
      const matchQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        (m.description ?? '').toLowerCase().includes(q)
      return inCategory && matchQuery
    })
  }, [menus, category, query])

  const grouped = useMemo(() => {
    const map = new Map<string, MenuItem[]>()
    for (const m of visible) {
      const key = m.categories?.name ?? 'Lainnya'
      const list = map.get(key) ?? []
      list.push(m)
      map.set(key, list)
    }
    return Array.from(map.entries())
  }, [visible])

  return (
    <div>
      <div className="sticky top-[60px] z-[6] -mx-4 bg-background/95 px-4 pb-2 pt-2 backdrop-blur">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
            strokeWidth={1.75}
            aria-hidden
          />
          <input
            type="search"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari menu"
            aria-label="Cari menu"
            data-testid="menu-search"
            className="h-11 w-full rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface)] pl-9 pr-9 text-[15px] text-ink outline-none placeholder:text-ink-faint focus-visible:border-[var(--brand-500)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[var(--radius-sm)] text-ink-muted"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </div>

        {categories.length > 1 && (
          <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setCategory('')}
              aria-pressed={!category}
              className={cn(
                'h-11 shrink-0 rounded-[var(--radius-sm)] px-3.5 text-[14px] font-medium transition-colors',
                !category ? 'bg-[var(--brand-700)] text-white' : 'bg-[var(--surface-sunken)] text-ink'
              )}
            >
              Semua
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(category === c ? '' : c)}
                aria-pressed={category === c}
                data-testid="category-chip"
                className={cn(
                  'h-11 shrink-0 rounded-[var(--radius-sm)] px-3.5 text-[14px] font-medium transition-colors',
                  category === c ? 'bg-[var(--brand-700)] text-white' : 'bg-[var(--surface-sunken)] text-ink'
                )}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-3 px-6 text-center">
          <Utensils className="h-6 w-6 text-ink-faint" strokeWidth={1.75} aria-hidden />
          <p className="type-title text-[16px] text-ink">Tidak ada menu yang cocok</p>
          <p className="max-w-[34ch] text-[13px] leading-relaxed text-ink-muted">
            Coba kata lain, atau pilih Semua untuk melihat seluruh menu.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setCategory('')
            }}
            className="h-11 rounded-[var(--radius-sm)] border border-[var(--line)] px-4 text-[14px] font-medium text-ink"
          >
            Tampilkan semua menu
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-7">
          {grouped.map(([catName, items]) => (
            <section key={catName}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="type-display text-[18px] text-ink">{catName}</h2>
                <span className="type-money text-[12px] text-ink-faint">{items.length} menu</span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3">
                {items.map((menu) => (
                  <article
                    key={menu.id}
                    data-testid="menu-card"
                    data-available={menu.is_available ? 'true' : 'false'}
                    className={cn('surface overflow-hidden', !menu.is_available && 'opacity-70')}
                  >
                    {menu.image_url ? (
                      <div className="relative aspect-[16/10] w-full bg-[var(--surface-sunken)]">
                        <Image
                          src={menu.image_url}
                          alt={menu.name}
                          fill
                          sizes="(max-width: 480px) 100vw, 480px"
                          className="object-cover"
                        />
                        {!menu.is_available && (
                          <span className="absolute left-3 top-3 rounded-[var(--radius-sm)] bg-[var(--danger-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--danger)]">
                            Habis
                          </span>
                        )}
                      </div>
                    ) : null}

                    <div className={cn('p-4', menu.image_url ? 'pt-3' : 'pt-4')}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {menu.categories?.name && (
                            <p className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">
                              {menu.categories.name}
                            </p>
                          )}
                          <h3 className="type-title mt-0.5 text-[17px] leading-snug text-ink">
                            {menu.name}
                          </h3>
                          {menu.description && (
                            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-muted">
                              {menu.description}
                            </p>
                          )}
                        </div>
                        {!menu.image_url && !menu.is_available && (
                          <span className="shrink-0 rounded-[var(--radius-sm)] bg-[var(--danger-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--danger)]">
                            Habis
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[12px] text-ink-faint">Mulai dari</p>
                          <p className="type-display type-money text-[19px] font-semibold text-ink">
                            {formatRupiah(menu.price)}
                          </p>
                        </div>
                        <AddButton menu={menu} disabled={disabled} disabledHint={disabledHint} />
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
