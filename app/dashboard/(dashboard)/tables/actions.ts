'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'

// Meja: admin=full, kasir=view. Query & aksi tulis butuh 'full' (admin).
async function requireTableUser() {
  return requireFeature('floorPlan', 'view')
}

async function requireTableWrite() {
  return requireFeature('floorPlan', 'full')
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

  // Filter orders: hanya yang belum completed/cancelled/expired
  return tables.map((t: any) => ({
    ...t,
    active_orders: (t.orders || []).filter((o: any) =>
      !['completed', 'cancelled', 'expired'].includes(o.order_status)
    ),
    status: computeTableStatus(t)
  }))
}

function computeTableStatus(table: any): 'kosong' | 'terisi' | 'dipesan' {
  // Gunakan table.orders (data mentah dari Supabase) atau table.active_orders (sudah difilter)
  const orders = table.active_orders ?? (table.orders || [])
  if (orders.length === 0) return 'kosong'
  // Jika ada order dengan payment_status pending (open bill pending approval) -> dipesan
  if (orders.some((o: any) => o.payment_status === 'pending' && o.payment_mode === 'open_bill')) {
    return 'dipesan'
  }
  return 'terisi'
}

export async function getAvailableTables(excludeId?: string) {
  await requireTableUser()

  let query = adminClient
    .from('tables')
    .select('id, name, area, capacity, status')
    .eq('is_active', true)
    .eq('status', 'kosong')

  if (excludeId) {
    query = query.neq('id', excludeId)
  }

  const { data, error } = await query
  if (error) throw error
  return data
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
