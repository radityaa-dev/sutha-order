'use server'

import { revalidatePath } from 'next/cache'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { orderStatusLabel } from '@/lib/labels'
import { fail } from '@/lib/fail'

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

function failureMessage(error: { message?: string; code?: string }): string {
  const msg = error.message ?? ''
  // Kesalahan koneksi/kewenangan tidak ditampilkan mentah ke admin.
  if (error.code === '42501' || /permission denied/i.test(msg)) {
    return 'Tidak punya izin mengubah meja ini.'
  }
  if (error.code === 'PGRST202' || /Could not find the function/i.test(msg)) {
    return 'Fungsi pembatalan pesanan belum tersedia di database. Jalankan migrasi terbaru.'
  }
  return msg && msg.length <= 200 ? msg : 'Gagal mengosongkan meja.'
}

export type TablesResult = { tables: any[] } | { failed: string }

export async function getTablesWithOrders(): Promise<TablesResult> {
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

  if (error) return { failed: failureMessage(error) }

  // Filter orders: hanya yang masih menempati meja
  return {
    tables: tables.map((t: any) => ({
      ...t,
      active_orders: (t.orders || []).filter(isActiveOrder),
      status: computeTableStatus(t),
    })),
  }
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

export type AvailableTablesResult =
  | { tables: { id: string; name: string; area: string; capacity: number; status: 'kosong' }[] }
  | { failed: string }

export async function getAvailableTables(excludeId?: string): Promise<AvailableTablesResult> {
  await requireTableUser()

  // Ketersediaan dihitung dari pesanan aktif, bukan kolom tables.status:
  // kolom itu hanya diperbarui saat pindah meja sehingga bisa basi.
  const { data, error } = await adminClient
    .from('tables')
    .select('id, name, area, capacity, orders!table_id(order_status, payment_status)')
    .eq('is_active', true)

  if (error) return { failed: failureMessage(error) }

  const tables = (data ?? [])
    .filter((t: any) => t.id !== excludeId)
    .filter((t: any) => !(t.orders || []).some(isActiveOrder))
    .map(({ orders, ...t }: any) => ({ ...t, status: 'kosong' as const }))

  return { tables }
}

export type ClearTableResult =
  | {
      needsConfirm: true
      paid: { shortNumber: number | null; total: number; status: string }[]
    }
  | { clear: true; cleared: number; settled: number }
  | { failed: string }

/**
 * Kosongkan meja.
 *
 * - Pesanan belum dibayar (termasuk open bill) dibatalkan lewat RPC
 *   `cancel_customer_order` — refund dan log tetap tercatat.
 * - Pesanan yang sudah dibayar dianggap selesai dilayani dan ditutup sebagai
 *   `completed` (tanpa refund), tetapi hanya bila pemanggil mengirim
 *   `settleServed: true`. Tanpa itu, aksi berhenti dan mengembalikan daftar
 *   pesanan tersebut agar admin melihat nominalnya dulu.
 * - Refund uang masuk tetap lewat Void di Kasir POS (PIN + log).
 */
export async function clearTableAction(
  tableId: string,
  options: { settleServed?: boolean } = {}
): Promise<ClearTableResult> {
  const user = await requireTableWrite()

  const { data: orders, error } = await adminClient
    .from('orders')
    .select('id, order_code, short_number, order_status, payment_status, total, access_token')
    .eq('table_id', tableId)
    .not('order_status', 'in', '(completed,cancelled,expired,tidak_diambil)')
    .neq('payment_status', 'expired')

  if (error) return { failed: failureMessage(error) }

  const active = orders ?? []
  // Satu-satunya pembeda yang aman: uangnya sudah masuk atau belum.
  const unpaid = active.filter((o: any) => o.payment_status !== 'paid')
  const paid = active.filter((o: any) => o.payment_status === 'paid')

  if (paid.length > 0 && !options.settleServed) {
    return {
      needsConfirm: true as const,
      paid: paid.map((o: any) => ({
        shortNumber: o.short_number,
        total: Number(o.total ?? 0),
        status: orderStatusLabel(o.order_status),
      })),
    }
  }

  for (const order of unpaid) {
    const { error: cancelError } = await adminClient.rpc('cancel_customer_order', {
      p_access_token: order.access_token,
      p_reason: 'Meja dikosongkan admin',
    })
    if (cancelError) return { failed: failureMessage(cancelError) }
  }

  if (paid.length > 0) {
    const { error: closeError } = await adminClient
      .from('orders')
      .update({ order_status: 'completed', completed_at: new Date().toISOString() })
      .in('id', paid.map((o: any) => o.id))
      .eq('payment_status', 'paid')
    if (closeError) return { failed: failureMessage(closeError) }
  }

  const { error: tableError } = await adminClient
    .from('tables')
    .update({ status: 'kosong' })
    .eq('id', tableId)
  if (tableError) return { failed: failureMessage(tableError) }

  await adminClient.rpc('log_activity', {
    p_user_id: user.id,
    p_action: 'clear_table',
    p_entity: 'table',
    p_entity_id: tableId,
    p_details: {
      cancelled: unpaid.map((o: any) => o.order_code),
      completed: paid.map((o: any) => o.order_code),
    },
  })

  revalidatePath('/dashboard/tables')
  return { clear: true as const, cleared: unpaid.length, settled: paid.length }
}

export type MoveTableResult = { moved: true } | { failed: string }

export async function moveOrderTableAction(
  orderId: string,
  newTableId: string
): Promise<MoveTableResult> {
  const user = await requireTableWrite()

  const { error } = await adminClient.rpc('move_order_table', {
    p_order_id: orderId,
    p_new_table_id: newTableId,
    p_created_by: user.id
  })

  if (error) return { failed: failureMessage(error) }
  revalidatePath('/dashboard/tables')
  return { moved: true }
}
