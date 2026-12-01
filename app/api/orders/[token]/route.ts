import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from "@/lib/supabase/admin"
import { checkRateLimit } from "@/lib/rate-limit-db"
import { clientIp } from "@/lib/remote/ip"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token: accessToken } = await params

  // Halaman status memanggil ini tiap 5 detik (12/menit). Batas 120/menit
  // memberi ruang untuk banyak tab tanpa membuka pintu scraping.
  const rl = await checkRateLimit({ key: `orders:get:${clientIp(req.headers)}`, limit: 120, windowMs: 60_000 })
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Terlalu banyak permintaan' }, { status: 429 })
  }

  // Fetch only public data
  const { data: order, error } = await adminClient
    .from('orders')
    .select(`
      order_code,
      short_number,
      total,
      order_status,
      payment_status,
      payment_mode,
      open_bill_status,
      serving_method,
      channel,
      scheduled_for,
      release_at,
      pickup_code,
      accepted_at,
      ready_at,
      created_at,
      order_items (id, menu_name, price, qty, notes, modifiers),
      tables (name)
    `)
    .eq('access_token', accessToken)
    .single()

  if (error || !order) {
    return NextResponse.json({ error: 'Pesanan tidak ditemukan' }, { status: 404 })
  }

  return NextResponse.json(order)
}
