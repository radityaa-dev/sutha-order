import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { withAuthErrors } from '@/lib/api-auth'
import { checkRateLimit } from '@/lib/rate-limit-db'
import { clientIp } from '@/lib/remote/ip'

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
    const orderId = typeof body?.orderId === 'string' ? body.orderId : ''
    const code = typeof body?.pickupCode === 'string' ? body.pickupCode.trim() : ''
    if (!/^\d{4}$/.test(code)) {
      return NextResponse.json({ error: 'Kode ambil harus 4 digit' }, { status: 400 })
    }

    // Kode 4 digit bisa ditebak: batasi percobaan gagal per order,
    // memakai penyimpanan bersama yang sama dengan rate limit publik.
    const guesses = await checkRateLimit({
      key: `handoff-fail:${orderId}`,
      limit: 5,
      windowMs: 60_000,
    })
    if (!guesses.allowed) {
      return NextResponse.json({ error: 'Terlalu banyak percobaan kode ambil' }, { status: 429 })
    }
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
      return NextResponse.json({ error: 'Order tidak valid' }, { status: 400 })
    }

    const { data, error } = await adminClient.rpc('handoff_remote_order', {
      p_order_id: orderId,
      p_pickup_code: code,
      p_actor: user.id,
    })

    if (error) {
      const message = error.message || ''
      if (message.includes('Kode ambil salah')) {
        await checkRateLimit({ key: `handoff-fail:${orderId}`, limit: 5, windowMs: 60_000 })
      }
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
