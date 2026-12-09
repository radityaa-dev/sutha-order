'use client'

import { useEffect, useState } from 'react'
import { Switch } from '@/components/ui/switch'
import { toast } from 'sonner'
import { Loader2, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { toggleMenuAvailability } from '../../../admin/(dashboard)/menus/actions'
import { getMenuAvailabilityRows, type AvailabilityRow } from './actions'

/**
 * Penanda menu habis untuk kasir & dapur.
 *
 * Satu tugas saja: toggle Tersedia. Buat/kubah menu tetap di /admin/menus
 * (katalog penuh, admin saja). Halaman ini bisa dibuka kasir & dapur —
 * saat stok habis, merekalah yang tahu duluan.
 */
export default function MenuAvailabilityPage() {
  const [rows, setRows] = useState<AvailabilityRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    getMenuAvailabilityRows()
      .then(setRows)
      .catch((e) => toast.error(e.message || 'Gagal memuat menu'))
      .finally(() => setLoading(false))
  }, [])

  async function toggle(row: AvailabilityRow) {
    setBusyId(row.id)
    try {
      await toggleMenuAvailability(row.id, !row.is_available)
      setRows((r) => r.map((m) => (m.id === row.id ? { ...m, is_available: !row.is_available } : m)))
      toast.success(`${row.name} ditandai ${!row.is_available ? 'tersedia' : 'habis'}`)
    } catch (e: any) {
      toast.error(e.message || 'Gagal memperbarui')
    } finally {
      setBusyId(null)
    }
  }

  const filtered = rows.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div className="mx-auto w-full max-w-[560px] space-y-4 p-4 md:p-6">
      <header>
        <h1 className="type-title text-[19px] text-ink">Ketersediaan Menu</h1>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Tandai menu habis agar pelanggan tidak memesannya. Perubahan langsung terlihat di menu pelanggan.
        </p>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari menu…"
          className="h-11 pl-10"
        />
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center gap-2 text-[14px] text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat…
        </div>
      ) : (
        <ul className="overflow-hidden rounded-[18px] border border-[var(--line)]">
          {filtered.map((row) => (
            <li
              key={row.id}
              className="flex items-center gap-3 border-b border-[var(--line)] bg-white/55 px-4 py-2 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">{row.name}</p>
                <p className="text-[12px] text-ink-muted">{row.categories?.name ?? 'Tanpa kategori'}</p>
              </div>
              <span className={'text-[12px] font-semibold ' + (row.is_available ? 'text-[var(--success)]' : 'text-[var(--danger)]')}>
                {row.is_available ? 'Tersedia' : 'Habis'}
              </span>
              <Switch
                checked={row.is_available}
                onCheckedChange={() => toggle(row)}
                disabled={busyId === row.id}
                aria-label={`Tandai ${row.name}`}
              />
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-[14px] text-ink-muted">Tidak ada menu yang cocok.</li>
          )}
        </ul>
      )}
    </div>
  )
}
