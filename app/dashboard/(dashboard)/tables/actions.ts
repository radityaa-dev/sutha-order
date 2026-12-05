'use server'

import { revalidatePath } from 'next/cache'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { orderStatusLabel } from '@/lib/labels'

// Meja: admin=full, kasir=view. Query & aksi tulis butuh 'full' (admin).
async function requireTableUser() {
  return requireFeature('floorPlan', 'view')
}

async function requireTableWrite() {
  return requireFeature('floorPlan', 'full')
}

/** Satu definisi "pesanan masih menempati meja", dipakai semua query di sini. */
const INACTIVE_STATUSES = ['completed', 'cancelled', 'expired', 'tidak_diambil']

function isActiveOrder(o: any): boolean {
  return !INACTIVE_STATUSES.includes(o.order_status) && o.payment_status !== 'expired'
}

export async function getTablesWithOrders() {
  await requireTableUser()

  const { data: tables, error } = await adminClient
    .from('tables')
    .select(`
      *,
      orders!table_id (
        id,
        order_code,
        short_number,
        customer_name,
        total,
        order_status,
        payment_status,
        payment_mode,
        open_bill_status,
        serving_method,
        accepted_at,
        created_at
      )
    `)
    .eq('is_active', true)
    .order('area')
    .order('name')

  if (error) throw error

  // Filter orders: hanya yang masih menempati meja
  return tables.map((t: any) => ({
    ...t,
    active_orders: (t.orders || []).filter(isActiveOrder),
    status: computeTableStatus(t),
  }))
}

function computeTableStatus(table: any): 'kosong' | 'terisi' | 'dipesan' {
  // Gunakan table.orders (data mentah dari Supabase) atau table.active_orders (sudah difilter)
  const orders = table.active_orders ?? (table.orders || []).filter(isActiveOrder)
  if (orders.length === 0) return 'kosong'
  // Jika ada order dengan payment_status pending (open bill pending approval) -> dipesan
  if (orders.some((o: any) => o.payment_status === 'pending' && o.payment_mode === 'open_bill')) {
    return 'dipesan'
  }
  return 'terisi'
}

export async function getAvailableTables(excludeId?: string) {
  await requireTableUser()

  // Ketersediaan dihitung dari pesanan aktif, bukan kolom tables.status:
  // kolom itu hanya diperbarui saat pindah meja sehingga bisa basi.
  const { data, error } = await adminClient
    .from('tables')
    .select('id, name, area, capacity, orders!table_id(order_status, payment_status)')
    .eq('is_active', true)

  if (error) throw error

  return (data ?? [])
    .filter((t: any) => t.id !== excludeId)
    .filter((t: any) => !(t.orders || []).some(isActiveOrder))
    .map(({ orders, ...t }: any) => ({ ...t, status: 'kosong' }))
}

/**
 * Kosongkan meja: batalkan semua tagihan yang belum masuk dapur, lalu
 * tandai meja kosong. Pesanan yang sudah dibayar atau sedang diproses
 * ditolak — pembatalan uang masuk harus lewat Void di Kasir POS (PIN+log),
 * dan makanan yang sedang dimasak tidak boleh hilang diam-diam.
 */
export async function clearTableAction(tableId: string) {
  const user = await requireTableWrite()

  const { data: orders, error } = await adminClient
    .from('orders')
    .select('id, order_code, short_number, order_status, payment_status, access_token')
    .eq('table_id', tableId)
    .not('order_status', 'in', '(completed,cancelled,expired,tidak_diambil)')
    .neq('payment_status', 'expired')

  if (error) throw error

  const active = orders ?? []
  // `accepted` selalu berarti pembayaran sudah masuk dan pesanan sudah di dapur.
  const blocked = active.filter(
    (o: any) =>
      o.payment_status === 'paid' ||
      ['paid', 'accepted', 'preparing', 'ready'].includes(o.order_status)
  )
  if (blocked.length > 0) {
    const list = blocked
      .map((o: any) => `#${String(o.short_number ?? 0).padStart(3, '0')} (${orderStatusLabel(o.order_status)})`)
      .join(', ')
    throw new Error(
      `Pesanan ${list} sudah dibayar atau sedang diproses dapur. Selesaikan atau void lewat Kasir POS dulu.`
    )
  }

  for (const order of active) {
    // RPC yang sama dengan pembatalan pelanggan: menangani refund_pending + log.
    // Hanya pesanan belum lunas yang bisa dibatalkan; sisanya sudah diblokir di atas.
    const { error: cancelError } = await adminClient.rpc('cancel_customer_order', {
      p_access_token: order.access_token,
      p_reason: 'Meja dikosongkan admin',
    })
    if (cancelError) throw new Error(cancelError.message)
  }

  const { error: tableError } = await adminClient
    .from('tables')
    .update({ status: 'kosong' })
    .eq('id', tableId)
  if (tableError) throw tableError

  await adminClient.rpc('log_activity', {
    p_user_id: user.id,
    p_action: 'clear_table',
    p_entity: 'table',
    p_entity_id: tableId,
    p_details: { cleared_orders: active.map((o: any) => o.order_code) },
  })

  revalidatePath('/dashboard/tables')
  return { cleared: active.length }
}

export async function moveOrderTableAction(orderId: string, newTableId: string) {
  const user = await requireTableWrite()

  const { data, error } = await adminClient.rpc('move_order_table', {
    p_order_id: orderId,
    p_new_table_id: newTableId,
    p_created_by: user.id
  })

  if (error) throw new Error(error.message)
  return data
}
