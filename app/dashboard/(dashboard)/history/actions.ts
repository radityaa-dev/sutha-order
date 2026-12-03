'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { maskPhone } from '@/lib/remote/phone'
import { jakartaDateKey, jakartaStartOfDay, jakartaEndOfDay } from '@/lib/time'
import type { HistoryFilters, HistoryResult, HistoryRow, HistoryDetail } from '@/lib/history'

/**
 * "use server" hanya boleh mengekspor fungsi async — tipe dan konstanta ada di
 * lib/history.ts. PAGE_SIZE/EXPORT_LIMIT lokal: bukan ekspor.
 */
const PAGE_SIZE = 50
const EXPORT_LIMIT = 10_000

const ORDER_SELECT = `
  id, order_code, short_number, created_at, channel, customer_name,
  total, payment_status, order_status, created_by,
  tables(name),
  order_items(menu_name, qty),
  payments(method, status)
`

function summarizeItems(items: { menu_name: string; qty: number }[] | null | undefined): string {
  if (!items || items.length === 0) return '—'
  const text = items.map((i) => `${i.qty}× ${i.menu_name}`).join(', ')
  return text.length > 80 ? `${text.slice(0, 77)}…` : text
}

/** Rentang tanggal (YYYY-MM-DD, WIB) menjadi instan UTC. */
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

/** Id order yang punya pembayaran lunas dengan metode tertentu. */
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

/** Riwayat penjualan: filter, paginasi offset, ringkasan opsional. */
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

  let methodIds: string[] | null = null
  if (filters.method) {
    methodIds = await orderIdsByMethod(filters.method, from, to)
    if (methodIds.length === 0) {
      return {
        rows: [],
        page: safePage,
        pageSize: PAGE_SIZE,
        total: 0,
        summary: withSummary ? { count: 0, total: 0 } : null,
      }
    }
    finalQuery = finalQuery.in('id', methodIds)
  }

  const { data, error, count } = await finalQuery.range(offset, offset + PAGE_SIZE - 1)
  if (error) throw error

  const isAdmin = user.role === 'admin'
  const rows: HistoryRow[] = (data ?? []).map((row: any) => {
    const paid = (row.payments ?? []).find((p: any) => p.status === 'paid') ?? row.payments?.[0]
    return {
      id: row.id,
      order_code: row.order_code,
      short_number: row.short_number,
      created_at: row.created_at,
      channel: row.channel ?? null,
      table_name: row.tables?.name ?? null,
      // Nomor WA pelanggan hanya untuk admin; selain itu disamarkan.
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

  let summary: HistoryResult['summary'] = null
  if (withSummary) {
    // Ringkasan dari query yang sama tanpa mengambil seluruh baris ke klien.
    const { query: base } = scopedQuery(filters, user.role, user.id)
    let scoped = base
    if (methodIds) scoped = scoped.in('id', methodIds)
    const { data: totals, error: totalError } = await scoped.select('total')
    if (!totalError) {
      const sum = (totals ?? []).reduce((acc: number, o: any) => acc + Number(o.total ?? 0), 0)
      summary = { count: count ?? 0, total: sum }
    }
  }

  return { rows, page: safePage, pageSize: PAGE_SIZE, total: count ?? 0, summary }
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
      customer_phone: isAdmin
        ? (order as any).customer_phone
        : maskPhone((order as any).customer_phone ?? ''),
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

/** Ekspor CSV hasil filter. Admin saja (level full). */
export async function exportSalesHistoryCsv(filters: HistoryFilters): Promise<string> {
  await requireFeature('salesHistory', 'full')

  const { query, from, to } = scopedQuery(filters, 'admin', '')
  let finalQuery = query.order('created_at', { ascending: false }).limit(EXPORT_LIMIT)

  if (filters.method) {
    const ids = await orderIdsByMethod(filters.method, from, to)
    if (ids.length === 0) {
      return 'nomor,tanggal_wib,channel,meja,nama,ringkasan_item,total,metode,status,kasir\n'
    }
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
