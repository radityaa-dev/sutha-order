import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit-db'
import { clientIp } from '@/lib/remote/ip'

export const dynamic = 'force-dynamic'

/**
 * Batalkan pesanan milik pelanggan, kedua mode (meja dan online).
 *
 * Otoritas status ada di RPC `cancel_customer_order`: hanya pesanan yang belum
 * diproses dapur (pending, menunggu_bayar_tunai, scheduled, accepted) yang bisa
 * dibatalkan, dan refund ditandai di sana. Route hanya menerjemahkan hasilnya
 * ke kode HTTP.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params

  const ip = clientIp(req.headers)
  const limit = await checkRateLimit({ key: 'cancel:' + ip, limit: 10, windowMs: 60_000 })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
      { status: 429 }
    )
  }

  let reason: string | null = null
  try {
    const body = await req.json()
    if (typeof body?.reason === 'string') reason = body.reason.slice(0, 200)
  } catch {
    /* badan kosong: alasan opsional */
  }

  const { data: result, error } = await adminClient.rpc('cancel_customer_order', {
    p_access_token: token,
    p_reason: reason,
  })

  if (error) {
    const message = (error.message || '').toLowerCase()
    if (message.includes('tidak ditemukan')) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan.' }, { status: 404 })
    }
    if (message.includes('sudah diproses')) {
      return NextResponse.json(
        { error: 'Pesanan sudah diproses dapur dan tidak bisa dibatalkan.' },
        { status: 400 }
      )
    }
    console.error('[cancel-order]', error.message)
    // Pesan domain dari RAISE bersifat satu baris; error driver (DETAIL/CONTEXT)
    // multi-baris dan tidak boleh diteruskan ke klien.
    const domainMessage =
      error.message && !/[\r\n]/.test(error.message) && error.message.length <= 200
        ? error.message
        : null
    return NextResponse.json(
      { error: domainMessage || 'Pesanan tidak dapat dibatalkan. Hubungi kasir.' },
      { status: 400 }
    )
  }

  return NextResponse.json({ success: true, refund_pending: (result as any)?.refund_pending === true })
}
