import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { remoteOrderSchema } from '@/lib/order-schema'
import { clientIp } from '@/lib/remote/ip'
import { checkRateLimit } from '@/lib/rate-limit-db'
import { verifyTurnstile } from '@/lib/turnstile'
import { normalizePhone } from '@/lib/remote/phone'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const callerIp = clientIp(req.headers)

    // Batas 5 pesanan/menit per IP. Fail-open: batas otoritatif ada di RPC.
    const limit = await checkRateLimit({ key: 'remote:' + callerIp, limit: 5, windowMs: 60_000 })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
        { status: 429 }
      )
    }

    const body = await req.json()
    const parsed = remoteOrderSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 })
    }

    const { name, phone, notes, items, pickupMode, scheduledFor, turnstileToken } = parsed.data

    const turnstile = await verifyTurnstile(turnstileToken, callerIp)
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: 'Verifikasi keamanan gagal. Muat ulang halaman.' },
        { status: 403 }
      )
    }

    // Mapping: client kirim optionIds (UUID[]), server validasi & hitung harga di RPC.
    const formattedItems = items.map(i => ({
      menu_id: i.menuId,
      qty: i.qty,
      notes: i.notes || '',
      option_ids: i.optionIds || [],
    }))

    const { data: orderResult, error: rpcError } = await adminClient.rpc('create_remote_order', {
      p_customer_name: name,
      p_customer_phone: normalizePhone(phone),
      p_notes: notes || '',
      p_items: formattedItems,
      p_pickup_mode: pickupMode,
      // Jam buka & lead time divalidasi otoritatif di RPC; route tidak membaca settings.
      p_scheduled_for: scheduledFor ?? null,
      p_client_key: clientIp,
    })

    if (rpcError) {
      const message = (rpcError.message || '').toLowerCase()
      if (message.includes('toko tutup') || message.includes('nonaktif')) {
        return NextResponse.json(
          { error: 'Toko sedang tutup. Silakan pesan pada jam operasional.' },
          { status: 403 }
        )
      }
      if (message.includes('terlalu banyak')) {
        return NextResponse.json(
          { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
          { status: 429 }
        )
      }
      if (message.includes('kapasitas')) {
        return NextResponse.json(
          { error: 'Kapasitas pesanan penuh. Coba lagi beberapa saat.' },
          { status: 409 }
        )
      }
      if (message.includes('jadwal') || message.includes('slot')) {
        return NextResponse.json(
          { error: 'Jadwal pengambilan tidak tersedia. Pilih waktu lain.' },
          { status: 400 }
        )
      }
      console.error('[remote-order]', rpcError.message)
      return NextResponse.json(
        { error: 'Pesanan tidak dapat dibuat. Periksa kembali data Anda.' },
        { status: 400 }
      )
    }

    // { order_code, access_token, short_number, total, tax_amount, pickup_code, estimated_minutes }
    return NextResponse.json(orderResult)
  } catch (err) {
    console.error('[remote-order] unexpected failure', err)
    return NextResponse.json({ error: 'Terjadi kesalahan sistem' }, { status: 500 })
  }
}
