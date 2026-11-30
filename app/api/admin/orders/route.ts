import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { withAuthErrors } from '@/lib/api-auth'
import { can } from '@/lib/permissions'
import { maskPhone } from '@/lib/remote/phone'

const CHANNELS = ['table_qr', 'remote', 'pos'] as const

/**
 * Urutan maju dapur. Dipakai hanya saat hasil mutasi kosong: kalau status
 * sudah mencapai target atau lebih jauh, transisi kita memang berhasil
 * (mungkin didahului aktor lain), bukan konflik.
 */
const KITCHEN_PROGRESS = ['paid', 'accepted', 'preparing', 'ready', 'completed']

function reachedStatus(actual: string, expected: string): boolean {
  const a = KITCHEN_PROGRESS.indexOf(actual)
  const e = KITCHEN_PROGRESS.indexOf(expected)
  if (a === -1 || e === -1) return actual === expected
  return a >= e
}

// Supabase inference needs concrete select literals; the string constants below
// are composed into the same literal shape at each call site.
/** Proyeksi eksplisit: jangan pernah serialisasi select('*') ke staff. */
function project(row: any, isAdmin: boolean, isKasir: boolean) {
  const projected: any = {
    id: row.id,
    order_code: row.order_code,
    short_number: row.short_number,
    customer_name: row.customer_name,
    notes: row.notes,
    total: row.total,
    tax_amount: row.tax_amount,
    discount_amount: row.discount_amount,
    order_status: row.order_status,
    payment_status: row.payment_status,
    payment_mode: row.payment_mode,
    open_bill_status: row.open_bill_status,
    serving_method: row.serving_method,
    accepted_at: row.accepted_at,
    ready_at: row.ready_at,
    completed_at: row.completed_at,
    created_at: row.created_at,
    order_items: row.order_items ?? [],
    tables: row.tables ?? null,
  }
  if (row.channel !== undefined) projected.channel = row.channel
  if (row.scheduled_for !== undefined) projected.scheduled_for = row.scheduled_for
  if (row.release_at !== undefined) projected.release_at = row.release_at

  // Kode ambil hanya dipakai kasir saat menyerahkan pesanan siap.
  if (isKasir && row.channel === 'remote' && row.order_status === 'ready') {
    projected.pickup_code = row.pickup_code ?? null
  }
  if (row.customer_phone !== undefined) {
    projected.customer_phone = isAdmin
      ? row.customer_phone
      : row.customer_phone ? maskPhone(row.customer_phone) : null
  }
  return projected
}

export async function GET(req: NextRequest) {
  return withAuthErrors(async () => {
    // Daftar order: kasir=full, admin/dapur/stakeholder=view.
    const user = await requireFeature('orders', 'view')
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')
    const channel = searchParams.get('channel')
    const q = searchParams.get('q')?.trim() ?? ''

    if (channel && !CHANNELS.includes(channel as (typeof CHANNELS)[number])) {
      return NextResponse.json({ error: 'Channel tidak valid' }, { status: 400 })
    }

    // Explicit projection: no access_token, no raw phone, no pickup_code except
    // for the cashier/ready case in project(). Supabase typing needs a literal.
    let query = adminClient
      .from('orders')
      .select(`
        id, order_code, short_number, customer_name, notes, total, tax_amount,
        discount_amount, order_status, payment_status, payment_mode, open_bill_status,
        serving_method, accepted_at, ready_at, completed_at, created_at,
        order_items(id, menu_name, price, qty, notes, modifiers), tables(name),
        channel, customer_phone, pickup_code, scheduled_for, release_at
      `)
      .order('created_at', { ascending: false })
    if (status === 'paid') query = query.eq('payment_status', 'paid')
    if (channel) query = query.eq('channel', channel)

    let { data, error } = await query
    let rowsSource: any[] | null = data as any[] | null
    let legacyMode = false
    if (error?.code === '42703') {
      // Migration 021 belum diterapkan: kolom remote belum ada.
      legacyMode = true
      let legacy = adminClient
        .from('orders')
        .select(`
          id, order_code, short_number, customer_name, notes, total, tax_amount,
          discount_amount, order_status, payment_status, payment_mode, open_bill_status,
          serving_method, accepted_at, ready_at, completed_at, created_at,
          order_items(id, menu_name, price, qty, notes, modifiers), tables(name)
        `)
        .order('created_at', { ascending: false })
      if (status === 'paid') legacy = legacy.eq('payment_status', 'paid')
      const retry = await legacy
      rowsSource = retry.data as any[] | null
      error = retry.error
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Tanpa migration 021, filter channel tidak bisa dijamin akurat.
    if (channel && legacyMode) {
      return NextResponse.json(
        { error: 'Filter channel belum tersedia sampai migration 021 diterapkan.' },
        { status: 409 }
      )
    }

    let rows = (rowsSource ?? []) as any[]

    if (q) {
      const numeric = /^\d+$/.test(q) ? Number(q) : null
      const suffix = /^\d{4}$/.test(q) ? q : null
      rows = rows.filter((row: any) => {
        const short = numeric !== null && row.short_number === numeric
        const code = typeof row.pickup_code === 'string' && row.pickup_code === q
        const phone = suffix !== null && typeof row.customer_phone === 'string'
          ? row.customer_phone.endsWith(suffix)
          : false
        return short || code || phone
      })
    }

    const isAdmin = can(user.role, 'approval', 'full')
    const isKasir = can(user.role, 'pos', 'full')
    return NextResponse.json(rows.map((row) => project(row, isAdmin, isKasir)))
  })
}

export async function POST(req: NextRequest) {
  return withAuthErrors(async () => {
    // Ubah status dapur (Diproses -> Siap): dapur=full, lainnya view (ditolak).
    await requireFeature('kitchen', 'full')
    const { orderId, nextStatus } = await req.json()

    if (!orderId || !nextStatus) {
      return NextResponse.json({ error: 'Parameter tidak lengkap' }, { status: 400 })
    }

    const { data: order, error: fetchError } = await adminClient
      .from('orders')
      .select('id, order_status, accepted_at, payment_status')
      .eq('id', orderId)
      .single()

    if (fetchError || !order) {
      return NextResponse.json({ error: 'Order tidak ditemukan' }, { status: 404 })
    }

    const validTransitions: Record<string, string[]> = {
      paid: ['preparing'],
      accepted: ['preparing'],
      preparing: ['ready'],
      ready: ['completed'],
    }

    if (!validTransitions[order.order_status]?.includes(nextStatus)) {
      return NextResponse.json({ error: 'Transisi status tidak valid' }, { status: 400 })
    }
    if (nextStatus === 'preparing' && order.payment_status !== 'paid') {
      return NextResponse.json({ error: 'Pesanan belum lunas' }, { status: 400 })
    }

    const updates: any = { order_status: nextStatus }
    if (nextStatus === 'preparing' && !order.accepted_at) {
      updates.accepted_at = new Date().toISOString()
    }
    if (nextStatus === 'ready') updates.ready_at = new Date().toISOString()
    if (nextStatus === 'completed') updates.completed_at = new Date().toISOString()

    // Predikat optimistik: hanya baris yang masih di status lama yang berubah.
    let update = adminClient
      .from('orders')
      .update(updates)
      .eq('id', orderId)
      .eq('order_status', order.order_status)
    if (nextStatus === 'preparing') update = update.eq('payment_status', 'paid')
    const { data: changed, error } = await update.select('id')

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Baris yang kembali = transisi ini yang menang. Kalau kosong, bisa jadi
    // representasi mutasi tidak tersedia (bukan berarti gagal), jadi baca ulang
    // dan anggap berhasil bila status sudah mencapai target atau lebih jauh.
    if (!changed || changed.length === 0) {
      const { data: after, error: readError } = await adminClient
        .from('orders')
        .select('id, order_status')
        .eq('id', orderId)
        .single()

      if (readError) {
        return NextResponse.json({ error: 'Gagal memverifikasi status' }, { status: 500 })
      }
      if (!after || !reachedStatus(after.order_status, nextStatus)) {
        return NextResponse.json({ error: 'Status berubah oleh pengguna lain' }, { status: 409 })
      }
    }

    return NextResponse.json({ success: true })
  })
}
