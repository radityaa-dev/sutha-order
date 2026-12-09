import { adminClient } from '../supabase/admin'

/**
 * Jendela balapan createInvoice → insert(payments). Selama ini, payment yang
 * belum terlihat dianggap "belum tersedia" (retryable), bukan "bukan milik
 * kita". Cukup longgar: Xendit retry dengan jeda menit, bukan detik.
 */
const SYNC_RACE_WINDOW_MS = 2 * 60 * 1000

export async function syncPayment(invoice: any) {
  // Validasi amount
  const { data: payment, error: paymentError } = await adminClient
    .from('payments')
    .select('id, order_id, amount, method, status')
    .eq('transaction_id', invoice.id)
    .maybeSingle()

  if (paymentError) {
    console.error('[SYNC] Error fetching payment:', paymentError)
    throw paymentError
  }

  if (!payment) {
    // Invoice yang tidak dikenal bisa berarti dua hal, dan keduanya harus
    // dibedakan agar uang pelanggan tidak hilang diam-diam:
    //  a) Bukan buatan aplikasi ini (mis. tombol "Test and save" di dashboard
    //     Xendit) → tidak akan pernah cocok; 404 agar Xendit berhenti retry.
    //  b) Jendela balapan: invoice sudah dibuat di Xendit tetapi baris
    //     `payments` belum ter-insert (createInvoice → insert). Callback yang
    //     datang di jendela ini harus dianggap retryable (500), bukan final.
    // Jendela (b) hidup hanya beberapa detik setelah invoice dibuat; invoice
    // yang lebih tua dari itu pasti bukan milik kita yang tertunda.
    const createdAt = Date.parse(invoice?.created ?? '')
    const ageMs = Number.isFinite(createdAt) ? Date.now() - createdAt : Infinity
    if (ageMs < SYNC_RACE_WINDOW_MS) {
      console.error('[SYNC] Payment belum tercatat (kemungkinan balapan insert):', invoice.id)
      throw new Error('Payment record not visible yet')
    }
    console.error('[SYNC] Payment not found for invoice:', invoice.id)
    return 'not_found'
  }

  // Validasi amount
  const paidAmount = Math.round(Number(invoice.amount))
  if (paidAmount !== payment.amount) {
    console.error('[SYNC] Amount mismatch:', {
      invoiceId: invoice.id,
      paidAmount,
      expectedAmount: payment.amount,
    })
    return 'amount_mismatch'
  }

  const { data, error } = await adminClient.rpc('apply_payment_status', {
    p_invoice_id: invoice.id,
    p_status: invoice.status.toLowerCase(),
    p_amount: paidAmount,
    p_method: invoice.payment_method || 'xendit',
    p_paid_at: invoice.paid_at || new Date().toISOString(),
    p_payload: invoice
  })

  if (error) {
    console.error('[SYNC] RPC Error:', error)
    throw error
  }

  return data
}
