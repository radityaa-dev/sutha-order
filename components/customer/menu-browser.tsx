'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import { Search, X, Utensils } from 'lucide-react'
import { formatRupiah } from '../../lib/format'
import { AddButton } from './add-button'
import type { CustomerMenu } from '../../lib/customer/menu-data'
import { cn } from '../../lib/utils'

/** Alias tipe menu pelanggan — satu bentuk untuk kedua mode. */
export type MenuItem = CustomerMenu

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
      {/* Hero: dua foto suasana kafe berdempet. Satu set untuk kedua mode
          (meja & online) karena keduanya memakai menu yang sama. Foto utama
          diberi priority: elemen pertama yang terlihat, LCP halaman ini. */}
      <div className="relative -mx-4 w-[calc(100%+2rem)]">
        <div className="relative aspect-[16/9] overflow-hidden">
          <Image
            src="/images/fotogrup2.jpeg"
            alt="Hidangan Sutha Corner"
            fill
            priority
            sizes="(max-width: 480px) 100vw, 480px"
            className="object-cover"
          />
        </div>
        <div className="relative aspect-[21/9] overflow-hidden">
          <Image
            src="/images/fotogrup.jpeg"
            alt="Suasana Sutha Corner"
            fill
            sizes="(max-width: 480px) 100vw, 480px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0)_40%,rgb(0_0_0/0.55)_100%)]" />
          <p className="absolute bottom-2.5 left-4 text-[15px] font-semibold text-white drop-shadow-[0_1px_6px_rgb(0_0_0/0.45)]">
            Sutha Corner
          </p>
        </div>
      </div>

      <div className="glass-bar sticky top-[60px] z-[6] -mx-4 px-4 pb-2 pt-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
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
            className="glass h-11 w-full rounded-2xl pl-10 pr-10 text-[15px] text-ink outline-none placeholder:text-ink-faint focus-visible:border-[var(--brand-300)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-ink-muted"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </div>

        {categories.length > 1 && (
          <div className="mt-2 -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Chip active={!category} onClick={() => setCategory('')}>
              Semua
            </Chip>
            {categories.map((c) => (
              <Chip
                key={c}
                active={category === c}
                onClick={() => setCategory(category === c ? '' : c)}
                testId="category-chip"
              >
                {c}
              </Chip>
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
            className="glass h-11 rounded-2xl px-4 text-[14px] font-semibold text-ink"
          >
            Tampilkan semua menu
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-7">
          {grouped.map(([catName, items]) => (
            <section key={catName}>
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 className="type-display text-[18px] text-ink">{catName}</h2>
                <span className="type-money text-[12px] text-ink-faint">{items.length} menu</span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3">
                {items.map((menu) => (
                  <article
                    key={menu.id}
                    data-testid="menu-card"
                    data-available={menu.is_available ? 'true' : 'false'}
                    className={cn(
                      'glass-card overflow-hidden rounded-[18px]',
                      !menu.is_available && 'opacity-70'
                    )}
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
                          <span className="glass absolute left-3 top-3 rounded-xl px-2.5 py-1 text-[12px] font-semibold text-[var(--danger)]">
                            Habis
                          </span>
                        )}
                      </div>
                    ) : null}

                    <div className={cn('p-4', menu.image_url ? 'pt-3' : 'pt-4')}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {menu.categories?.name && (
                            <p className="text-[11px] font-semibold tracking-wide text-ink-faint">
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
                          <span className="shrink-0 rounded-xl bg-white/70 px-2.5 py-1 text-[12px] font-semibold text-[var(--danger)]">
                            Habis
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-ink-faint">Mulai dari</p>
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

function Chip({
  active,
  onClick,
  children,
  testId,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  testId?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={cn(
        'h-11 shrink-0 rounded-2xl px-4 text-[14px] font-semibold',
        'transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97]',
        active
          ? 'bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_58%,#7C3F0E_100%)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_6px_14px_-6px_rgb(110_58_12/0.5)]'
          : 'glass text-ink hover:text-ink'
      )}
    >
      {children}
    </button>
  )
}
