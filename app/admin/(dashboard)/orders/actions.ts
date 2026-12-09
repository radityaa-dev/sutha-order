'use server'

import { adminClient } from '../../../../lib/supabase/admin'
import { requireFeature } from '../../../../lib/auth'
import { fail } from '@/lib/fail'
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
 * Pembayaran bermasalah: uang masuk tetapi tidak bisa diproses otomatis
 * (`refund_pending`: QRIS telat / order ditutup; `amount_mismatch`: nominal
 * tidak cocok). Hanya admin yang boleh memutuskan hasilnya.
 */
export interface ProblemPayment {
  id: string
  orderId: string | null
  orderCode: string | null
  shortNumber: number | null
  amount: number
  status: 'refund_pending' | 'amount_mismatch'
  paidAt: string | null
  reason: string | null
}

export async function getProblemPayments(): Promise<ProblemPayment[]> {
  await requireFeature('approval', 'full')

  const { data, error } = await adminClient
    .from('payments')
    .select('id, order_id, amount, status, paid_at, raw_payload, orders(order_code, short_number)')
    .in('status', ['refund_pending', 'amount_mismatch'])
    .order('paid_at', { ascending: false, nullsFirst: false })
    .limit(50)

  if (error) fail(error)

  return (data ?? []).map((p: any) => ({
    id: p.id,
    orderId: p.order_id ?? null,
    orderCode: p.orders?.order_code ?? null,
    shortNumber: p.orders?.short_number ?? null,
    amount: Number(p.amount ?? 0),
    status: p.status,
    paidAt: p.paid_at ?? null,
    reason: p.raw_payload?.refund_reason ?? null,
  }))
}

/**
 * Tandai pembayaran bermasalah selesai: 'refunded' (uang dikembalikan di luar
 * aplikasi) atau 'paid' (ternyata sah). Tercatat di activity_logs oleh RPC.
 */
export async function resolveProblemPayment(
  paymentId: string,
  outcome: 'refunded' | 'paid',
  note: string
): Promise<{ success: true } | { failed: string }> {
  let user
  try {
    user = await requireFeature('approval', 'full')
  } catch {
    return { failed: 'Hanya admin yang dapat menyelesaikan pembayaran bermasalah.' }
  }
  if (!note.trim()) return { failed: 'Catatan wajib diisi agar keputusan bisa diaudit.' }

  const { error } = await adminClient.rpc('mark_problem_payment_resolved', {
    p_payment_id: paymentId,
    p_outcome: outcome,
    p_note: note.trim(),
    p_actor: user.id,
  })

  if (error) {
    if (error.code === '42883' || error.message.includes('mark_problem_payment_resolved')) {
      return { failed: 'Migration 029 belum diterapkan.' }
    }
    return { failed: error.message }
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
