'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { maskPhone } from '@/lib/remote/phone'
import { jakartaDateKey, jakartaStartOfDay, jakartaEndOfDay } from '@/lib/time'

export const PAGE_SIZE = 50
const EXPORT_LIMIT = 10_000

export interface HistoryFilters {
  from?: string
  to?: string
  status?: string
  method?: string
  channel?: string
  cashierId?: string
  q?: string
}

export interface HistoryRow {
  id: string
  order_code: string
  short_number: number
  created_at: string
  channel: string | null
  table_name: string | null
  customer_name: string | null
  items_summary: string
  total: number
  payment_method: string | null
  payment_status: string
  order_status: string
  cashier_name: string | null
}

export interface HistoryResult {
  rows: HistoryRow[]
  page: number
  pageSize: number
  total: number
  summary: { count: number; total: number } | null
}

const ORDER_SELECT = `
  id, order_code, short_number, created_at, channel, customer_name,
  total, payment_status, order_status, created_by,
  tables(name),
  order_items(menu_name, qty),
  payments(method, status)
`

function summarizeItems(items: { menu_name: string; qty: number }[] | null | undefined): string {
  if (!items || items.length === 0) return '—'
  const text = items
    .map((i) => `${i.qty}× ${i.menu_name}`)
    .join(', ')
  return text.length > 80 ? `${text.slice(0, 77)}…` : text
}

/** Filter rentang tanggal (YYYY-MM-DD, WIB) menjadi instan UTC. */
function rangeBounds(filters: HistoryFilters) {
  const fromKey = filters.from || '1970-01-01'
  const toKey = filters.to || jakartaDateKey(new Date())
  return {
    from: jakartaStartOfDay(fromKey).toISOString(),
    to: jakartaEndOfDay(toKey).toISOString(),
  }
}

/** Kasir hanya melihat order yang ia buat; peran lain sesuai matriks. */
function scopedQuery(filters: HistoryFilters, role: string, userId: string) {
  const { from, to } = rangeBounds(filters)

  let query = adminClient
    .from('orders')
    .select(ORDER_SELECT, { count: 'exact' })
    .gte('created_at', from)
    .lt('created_at', to)

  if (role === 'kasir') query = query.eq('created_by', userId)
  if (filters.status) query = query.eq('order_status', filters.status)
  if (filters.channel) query = query.eq('channel', filters.channel)
  if (filters.cashierId) query = query.eq('created_by', filters.cashierId)
  if (filters.q) {
    const term = filters.q.replace(/[%,]/g, ' ').trim()
    if (term) query = query.or(`order_code.ilike.%${term}%,customer_name.ilike.%${term}%`)
  }

  return { query, from, to }
}

/** Ambil id order yang punya pembayaran dengan metode tertentu. */
async function orderIdsByMethod(method: string, from: string, to: string): Promise<string[]> {
  const { data, error } = await adminClient
    .from('payments')
    .select('order_id')
    .eq('method', method)
    .eq('status', 'paid')
    .gte('paid_at', from)
    .lt('paid_at', to)
  if (error) throw error
  return Array.from(new Set((data ?? []).map((p: any) => p.order_id)))
}

/** Riwayat penjualan dengan filter, paginasi offset, dan ringkasan opsional. */
export async function getSalesHistory(
  filters: HistoryFilters,
  page = 1,
  withSummary = true
): Promise<HistoryResult> {
  const user = await requireFeature('salesHistory', 'view')
  const safePage = Math.max(1, Math.floor(page))
  const offset = (safePage - 1) * PAGE_SIZE

  const { query, from, to } = scopedQuery(filters, user.role, user.id)
  let finalQuery = query.order('created_at', { ascending: false })

  if (filters.method) {
    const ids = await orderIdsByMethod(filters.method, from, to)
    if (ids.length === 0) {
      return { rows: [], page: safePage, pageSize: PAGE_SIZE, total: 0, summary: withSummary ? { count: 0, total: 0 } : null }
    }
    finalQuery = finalQuery.in('id', ids)
  }

  // Kasir melihat nomor WA? Order kasir tidak menyimpan nomor; tidak ada yang bocor.
  const { data, error, count } = await finalQuery.range(offset, offset + PAGE_SIZE - 1)
  if (error) throw error

  const rows: HistoryRow[] = (data ?? []).map((row: any) => {
    const paid = (row.payments ?? []).find((p: any) => p.status === 'paid') ?? row.payments?.[0]
    const isAdmin = user.role === 'admin'
    return {
      id: row.id,
      order_code: row.order_code,
      short_number: row.short_number,
      created_at: row.created_at,
      channel: row.channel ?? null,
      table_name: row.tables?.name ?? null,
      customer_name: isAdmin || user.role === 'stakeholder'
        ? row.customer_name
        : maskPhone(row.customer_name ?? ''),
      items_summary: summarizeItems(row.order_items),
      total: Number(row.total ?? 0),
      payment_method: paid?.method ?? null,
      payment_status: row.payment_status,
      order_status: row.order_status,
      cashier_name: null,
    }
  })

  // Ringkasan dihitung dari query yang sama, tanpa memuat barisnya.
  let summary: HistoryResult['summary'] = null
  if (withSummary && count && count > 0) {
    const totalsQuery = adminClient
      .from('orders')
      .select('total', { count: 'exact' })
    const { query: base } = scopedQuery(filters, user.role, user.id)
    // Ulangi filter metode bila ada agar ringkasan konsisten.
    let scoped = base
    if (filters.method) {
      const ids = await orderIdsByMethod(filters.method, from, to)
      if (ids.length === 0) return { rows, page: safePage, pageSize: PAGE_SIZE, total: count, summary: { count: 0, total: 0 } }
      scoped = scoped.in('id', ids)
    }
    const { data: allTotals, error: totalError } = await scoped.select('total')
    if (!totalError) {
      const sum = (allTotals ?? []).reduce((acc: number, o: any) => acc + Number(o.total ?? 0), 0)
      summary = { count: count, total: sum }
    }
  }

  return { rows, page: safePage, pageSize: PAGE_SIZE, total: count ?? 0, summary }
}

export interface HistoryDetail {
  order: {
    id: string
    order_code: string
    short_number: number
    created_at: string
    channel: string | null
    table_name: string | null
    customer_name: string | null
    customer_phone: string | null
    notes: string | null
    total: number
    discount_amount: number
    tax_amount: number
    payment_status: string
    order_status: string
    payment_mode: string
    created_by: string | null
  }
  items: {
    id: string
    menu_name: string
    category_name: string | null
    qty: number
    price: number
    notes: string | null
    modifiers: { group_name: string; option_name: string; price_delta: number }[]
  }[]
  payments: { id: string; method: string | null; amount: number; status: string | null; shift_id: string | null; paid_at: string | null }[]
  voids: { id: string; reason: string; status: string; created_at: string; requester: string | null; approver: string | null }[]
}

/** Detail satu order untuk panel samping, dengan batas akses yang sama. */
export async function getSalesDetail(orderId: string): Promise<HistoryDetail> {
  const user = await requireFeature('salesHistory', 'view')

  let orderQuery = adminClient
    .from('orders')
    .select(`
      id, order_code, short_number, created_at, channel, customer_name, customer_phone,
      notes, total, discount_amount, tax_amount, payment_status, order_status,
      payment_mode, created_by, tables(name)
    `)
    .eq('id', orderId)
  if (user.role === 'kasir') orderQuery = orderQuery.eq('created_by', user.id)

  const { data: order, error } = await orderQuery.maybeSingle()
  if (error) throw error
  if (!order) throw new Error('Pesanan tidak ditemukan')

  const [{ data: items }, { data: payments }, { data: voids }] = await Promise.all([
    adminClient
      .from('order_items')
      .select('id, menu_name, category_name, qty, price, notes, modifiers')
      .eq('order_id', orderId)
      .order('id'),
    adminClient
      .from('payments')
      .select('id, method, amount, status, shift_id, paid_at')
      .eq('order_id', orderId)
      .order('paid_at'),
    adminClient
      .from('void_logs')
      .select('id, reason, status, created_at, requester:user_profiles!requested_by(full_name), approver:user_profiles!approved_by(full_name)')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
  ])

  const isAdmin = user.role === 'admin'

  return {
    order: {
      ...(order as any),
      table_name: (order as any).tables?.name ?? null,
      customer_phone: isAdmin ? (order as any).customer_phone : maskPhone((order as any).customer_phone ?? ''),
    },
    items: (items ?? []) as any,
    payments: (payments ?? []) as any,
    voids: (voids ?? []).map((v: any) => ({
      id: v.id,
      reason: v.reason,
      status: v.status,
      created_at: v.created_at,
      requester: v.requester?.full_name ?? null,
      approver: v.approver?.full_name ?? null,
    })),
  }
}

/** Ekspor CSV hasil filter. Admin saja. */
export async function exportSalesHistoryCsv(filters: HistoryFilters): Promise<string> {
  await requireFeature('salesHistory', 'full')

  const { query } = scopedQuery(filters, 'admin', '')
  let finalQuery = query.order('created_at', { ascending: false }).limit(EXPORT_LIMIT)
  if (filters.method) {
    const { from, to } = rangeBounds(filters)
    const ids = await orderIdsByMethod(filters.method, from, to)
    if (ids.length === 0) return 'nomor,tanggal_wib,channel,meja,nama,ringkasan_item,total,metode,status,kasir\n'
    finalQuery = finalQuery.in('id', ids)
  }

  const { data, error } = await finalQuery
  if (error) throw error

  const header = 'nomor,tanggal_wib,channel,meja,nama,ringkasan_item,total,metode,status,kasir'
  const lines = (data ?? []).map((row: any) => {
    const paid = (row.payments ?? []).find((p: any) => p.status === 'paid') ?? row.payments?.[0]
    const cells = [
      row.order_code,
      jakartaDateKey(row.created_at),
      row.channel ?? '',
      row.tables?.name ?? '',
      row.customer_name ?? '',
      summarizeItems(row.order_items),
      String(row.total ?? 0),
      paid?.method ?? '',
      row.order_status,
      row.created_by ?? '',
    ]
    return cells.map(csvCell).join(',')
  })

  return [header, ...lines].join('\n')
}

function csvCell(value: string): string {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
