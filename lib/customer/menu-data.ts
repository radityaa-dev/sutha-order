import { adminClient } from '../supabase/admin'

/**
 * Satu pembacaan menu untuk kedua mode pelanggan.
 *
 * Mode meja dan mode online memakai menu yang sama; yang berbeda hanya
 * konteks pemesanannya. Dengan satu fungsi, kartu menu di kedua layar tidak
 * bisa berbeda diam-diam saat salah satu diperbaiki.
 */
export interface CustomerMenu {
  id: string
  name: string
  description: string | null
  price: number
  image_url: string | null
  is_available: boolean
  categories: { name: string } | null
  modifier_groups: any[]
}

const MENU_SELECT = `
  id, name, description, price, image_url, is_available,
  categories(name),
  menu_modifier_groups(
    sort_order,
    modifier_groups(
      id, name, selection_type, is_required, min_select, max_select, sort_order,
      modifier_options(id, name, price_delta, is_available, sort_order)
    )
  )
`

export async function getCustomerMenus(): Promise<CustomerMenu[]> {
  const { data, error } = await adminClient
    .from('menus')
    .select(MENU_SELECT)
    .eq('is_active', true)
    .order('name')

  if (error) {
    console.error('[customer-menu] gagal membaca menu:', error.message)
    return []
  }

  return (data as any[]).map((menu) => ({
    id: menu.id,
    name: menu.name,
    description: menu.description,
    price: Number(menu.price),
    image_url: menu.image_url,
    is_available: menu.is_available === true,
    categories: menu.categories ? { name: menu.categories.name } : null,
    modifier_groups: (menu.menu_modifier_groups ?? [])
      .sort((a: any, b: any) => a.sort_order - b.sort_order)
      .map((mg: any) => ({
        ...mg.modifier_groups,
        options: (mg.modifier_groups.modifier_options ?? [])
          .filter((o: any) => o.is_available)
          .sort((a: any, b: any) => a.sort_order - b.sort_order),
      })),
  }))
}

/** Indeks menu per id, untuk membuka ulang detail saat mengedit keranjang. */
export function indexMenus(menus: CustomerMenu[]): Record<string, CustomerMenu> {
  const map: Record<string, CustomerMenu> = {}
  for (const m of menus) map[m.id] = m
  return map
}

/** Tarif pajak aktif. Nol berarti checkout tidak menampilkan baris pajak. */
export async function getTaxRate(): Promise<number> {
  const { data, error } = await adminClient
    .from('store_settings')
    .select('tax_percentage')
    .eq('id', 1)
    .maybeSingle()

  if (error) return 0
  const rate = Number((data as any)?.tax_percentage ?? 0)
  return Number.isFinite(rate) && rate > 0 ? rate : 0
}
