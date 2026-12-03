'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { periodRange, type PeriodKey } from '@/lib/time'

export interface TopMenuRow {
  category: string
  items: { name: string; qty: number; rank: number }[]
}

export interface TopMenuResult {
  period: PeriodKey
  label: string
  from: string
  to: string
  categories: TopMenuRow[]
}

interface RpcRow {
  category_name: string
  menu_name: string
  qty: number | string
  rank: number | string
}

function groupRows(rows: RpcRow[]): TopMenuRow[] {
  const byCategory = new Map<string, { name: string; qty: number; rank: number }[]>()
  for (const row of rows) {
    const list = byCategory.get(row.category_name) ?? []
    list.push({ name: row.menu_name, qty: Number(row.qty), rank: Number(row.rank) })
    byCategory.set(row.category_name, list)
  }
  return Array.from(byCategory, ([category, items]) => ({
    category,
    items: items.sort((a, b) => a.rank - b.rank),
  })).sort((a, b) => a.category.localeCompare(b.category, 'id'))
}

/** Peringkat menu per kategori dari RPC top_items_by_category. */
export async function getTopMenu(
  period: PeriodKey,
  custom?: { from: string; to: string }
): Promise<TopMenuResult> {
  await requireFeature('topMenu', 'view')

  const range = periodRange(period, new Date(), custom)

  const { data, error } = await adminClient.rpc('top_items_by_category', {
    p_from: range.from.toISOString(),
    p_to: range.to.toISOString(),
    p_limit: 5,
  })
  if (error) throw new Error(error.message)

  return {
    period,
    label: range.label,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    categories: groupRows((data ?? []) as RpcRow[]),
  }
}
