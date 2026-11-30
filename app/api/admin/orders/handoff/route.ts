import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { withAuthErrors } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit-db'
import { clientIp } from '@/lib/remote/ip'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  return withAuthErrors(async () => {
    const user = await requireFeature('pos', 'full')

    const limit = await checkRateLimit({
      key: `handoff:${clientIp(req.headers)}:${user.id}`,
      limit: 30,
      windowMs: 60_000,
    })
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Terlalu banyak permintaan' }, { status: 429 })
    }

    const body = await req.json().catch(() => null)
    const rawOrderId = typeof body?.orderId === 'string' ? body.orderId : ''
    const code = typeof body?.pickupCode === 'string' ? body.pickupCode.trim() : ''
    if (!/^\d{4}$/.test(code)) {
      return NextResponse.json({ error: 'Kode ambil harus 4 digit' }, { status: 400 })
    }
    // Validasi bentuk UUID sebelum dipakai sebagai kunci: tanpa ini penyerang
    // bisa memutar nilai sembarang dan mendapat jatah percobaan baru terus.
    if (!UUID_RE.test(rawOrderId)) {
      return NextResponse.json({ error: 'Order tidak valid' }, { status: 400 })
    }
    const orderId = rawOrderId.toLowerCase()

    // Kode 4 digit bisa ditebak: setiap percobaan (berhasil atau salah)
    // memakai satu jatah per order. consume_rate_limit menaikkan hitungan di
    // dalam satu transaksi dengan advisory lock, jadi percobaan paralel tetap
    // terhitung dan tidak bisa melewati batas.
    const guesses = await checkRateLimit({
      key: `handoff-attempt:${orderId}`,
      limit: 5,
      windowMs: 60_000,
    })
    if (!guesses.allowed) {
      return NextResponse.json({ error: 'Terlalu banyak percobaan kode ambil' }, { status: 429 })
    }

    const { data, error } = await adminClient.rpc('handoff_remote_order', {
      p_order_id: orderId,
      p_pickup_code: code,
      p_actor: user.id,
    })

    if (error) {
      const message = error.message || ''
      if (message.includes('tidak ditemukan')) {
        return NextResponse.json({ error: 'Order tidak ditemukan' }, { status: 404 })
      }
      if (message.includes('Kode ambil salah')) {
        return NextResponse.json({ error: 'Kode ambil salah' }, { status: 400 })
      }
      if (message.includes('tidak siap diambil')) {
        return NextResponse.json({ error: 'Order tidak siap diambil' }, { status: 400 })
      }
      return NextResponse.json({ error: 'Gagal menyerahkan pesanan' }, { status: 400 })
    }

    return NextResponse.json({ success: true, order_code: (data as any)?.order_code ?? null })
  })
}
