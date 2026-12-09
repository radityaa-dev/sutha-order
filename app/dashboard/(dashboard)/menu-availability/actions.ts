'use server'

import { adminClient } from '@/lib/supabase/admin'
import { fail } from '@/lib/fail'
import { requireFeature } from '@/lib/auth'

export interface AvailabilityRow {
  id: string
  name: string
  is_available: boolean
  categories: { name: string } | null
}

/**
 * Daftar ringkas ketersediaan menu untuk kasir/dapur.
 *
 * Kasir & dapur perlu menandai menu habis tanpa akses penuh ke katalog
 * (fitur `menuAvailability` di lib/permissions.ts). Hanya kolom yang
 * dibutuhkan layar ini yang diambil.
 */
export async function getMenuAvailabilityRows(): Promise<AvailabilityRow[]> {
  await requireFeature('menuAvailability', 'view')
  const { data, error } = await adminClient
    .from('menus')
    .select('id, name, is_available, categories(name)')
    .eq('is_active', true)
    .order('name')

  if (error) fail(error)
  return (data ?? []).map((m: any) => ({
    id: m.id,
    name: m.name,
    is_available: m.is_available,
    categories: Array.isArray(m.categories) ? (m.categories[0] ?? null) : (m.categories ?? null),
  })) as AvailabilityRow[]
}
