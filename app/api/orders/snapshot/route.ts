import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { checkRateLimit } from '@/lib/rate-limit-db'
import { clientIp } from '@/lib/remote/ip'

export const dynamic = 'force-dynamic'

const TOKEN_RE = /^[a-f0-9]{32,128}$/i
const MAX_TOKENS = 20

/**
 * Ambil status beberapa pesanan sekaligus untuk halaman "Pesanan Saya".
 *
 * Halaman pelanggan menyimpan daftar access_token di perangkat; tidak ada akun.
 * Route ini hanya mengembalikan data yang memang sudah terlihat oleh pemegang
 * token: nomor pendek, status, mode, total, waktu. Nama, nomor HP, dan isi
 * pesanan tidak pernah dikirim.
 *
 * Token yang tidak dikenali dilewati, bukan menjadi error: satu entri rusak di
 * localStorage tidak boleh mematikan seluruh daftar.
 */
export async function POST(req: NextRequest) {
  const limit = await checkRateLimit({
    key: `orders:snapshot:${clientIp(req.headers)}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }, { status: 429 })
  }

  let tokens: string[] = []
  try {
    const body = await req.json()
    if (Array.isArray(body?.tokens)) {
      tokens = body.tokens
        .filter((t: unknown): t is string => typeof t === 'string' && TOKEN_RE.test(t))
        .slice(0, MAX_TOKENS)
    }
  } catch {
    return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 })
  }

  if (tokens.length === 0) return NextResponse.json({ orders: [] })

  const { data, error } = await adminClient.rpc('public_orders_snapshot', {
    p_tokens: tokens,
  })

  if (error) {
    console.error('[orders-snapshot]', error.message)
    return NextResponse.json({ error: 'Gagal memuat pesanan.' }, { status: 500 })
  }

  const rows = Array.isArray(data) ? data : []
  return NextResponse.json({
    orders: rows.map((r: any) => ({
      accessToken: r.access_token,
      orderCode: r.order_code,
      shortNumber: r.short_number ?? null,
      status: r.order_status,
      paymentStatus: r.payment_status,
      paymentMode: r.payment_mode,
      channel: r.channel,
      total: Number(r.total ?? 0),
      createdAt: r.created_at,
      readyAt: r.ready_at ?? null,
      pickupCode: r.pickup_code ?? null,
      scheduledFor: r.scheduled_for ?? null,
    })),
  })
}
