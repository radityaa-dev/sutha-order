'use server'

import { adminClient } from '../../../../lib/supabase/admin'
import { requireFeature } from '../../../../lib/auth'
import { revalidatePath } from 'next/cache'
import { canTransition, CANCELLABLE_PAID, CANCEL_REASON_MIN } from '../../../../lib/orders/transitions'

/**
 * Ubah status pesanan dari daftar order admin.
 * Pagar: `orders/full` (kasir) — bukan admin-only, karena kasir memang
 * berwenang atas daftar order sesuai matriks di lib/permissions.ts.
 */
export async function updateOrderStatus(orderId: string, currentStatus: string, nextStatus: string) {
  const user = await requireFeature('orders', 'full')

  if (!canTransition(currentStatus, nextStatus)) {
    throw new Error('Transisi status tidak valid')
  }

  // Pembatalan pesanan berbayar wajib lewat jalur Void (PIN + log + refund).
  if (nextStatus === 'cancelled' && CANCELLABLE_PAID.includes(currentStatus)) {
    throw new Error(
      'Pesanan sudah dibayar. Gunakan Void di Kasir POS agar refund dan log tercatat.'
    )
  }

  const { data: order, error: readError } = await adminClient
    .from('orders')
    .select('id, order_status, accepted_at, payment_status')
    .eq('id', orderId)
    .single()

  if (readError || !order) throw new Error('Order tidak ditemukan')
  if (order.order_status !== currentStatus) throw new Error('Status sudah diubah oleh pengguna lain')

  if (nextStatus === 'preparing' && order.payment_status !== 'paid') {
    throw new Error('Pesanan belum lunas')
  }

  const updates: Record<string, unknown> = { order_status: nextStatus }
  if (nextStatus === 'preparing' && !order.accepted_at) {
    updates.accepted_at = new Date().toISOString()
  }
  if (nextStatus === 'ready') updates.ready_at = new Date().toISOString()
  if (nextStatus === 'completed') updates.completed_at = new Date().toISOString()

  let update = adminClient
    .from('orders')
    .update(updates)
    .eq('id', orderId)
    .eq('order_status', currentStatus)
  if (nextStatus === 'preparing') update = update.eq('payment_status', 'paid')

  const { data: changed, error } = await update.select('id')
  if (error) throw new Error('Kesalahan server: ' + error.message)
  if (!changed || changed.length === 0) {
    throw new Error('Status tidak dapat dikonfirmasi. Muat ulang daftar pesanan.')
  }

  if (nextStatus === 'cancelled') {
    await adminClient.rpc('log_activity', {
      p_user_id: user.id,
      p_action: 'order_cancelled',
      p_entity: 'order',
      p_entity_id: orderId,
      p_details: { from: currentStatus, by: user.role },
    })
  }

  revalidatePath('/admin/orders')
  return { success: true }
}

/**
 * Batalkan pesanan belum dibayar dari daftar order admin.
 * Alasan wajib agar jejak audit bisa ditelusuri.
 */
export async function cancelUnpaidOrder(orderId: string, currentStatus: string, reason: string) {
  const user = await requireFeature('orders', 'full')

  if (reason.trim().length < CANCEL_REASON_MIN) {
    throw new Error('Alasan pembatalan wajib diisi')
  }
  if (!canTransition(currentStatus, 'cancelled')) {
    throw new Error('Pesanan ini tidak bisa dibatalkan dari sini')
  }
  if (CANCELLABLE_PAID.includes(currentStatus)) {
    throw new Error('Pesanan sudah dibayar. Gunakan Void di Kasir POS.')
  }

  const { data: changed, error } = await adminClient
    .from('orders')
    .update({ order_status: 'cancelled' })
    .eq('id', orderId)
    .eq('order_status', currentStatus)
    .select('id')

  if (error) throw new Error('Kesalahan server: ' + error.message)
  if (!changed || changed.length === 0) {
    throw new Error('Status tidak dapat dikonfirmasi. Muat ulang daftar pesanan.')
  }

  await adminClient.rpc('log_activity', {
    p_user_id: user.id,
    p_action: 'order_cancelled',
    p_entity: 'order',
    p_entity_id: orderId,
    p_details: { reason, from: currentStatus, by: user.role },
  })

  revalidatePath('/admin/orders')
  return { success: true }
}
