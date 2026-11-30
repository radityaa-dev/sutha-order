import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { withAuthErrors } from '@/lib/api-auth'
import { can } from '@/lib/permissions'
import { maskPhone } from '@/lib/remote/phone'
import { redactPhone } from '@/lib/admin/order-time'

const CHANNELS = ['table_qr', 'remote', 'pos'] as const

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

    let query = adminClient
      .from('orders')
      .select('*, order_items(*), tables(name)')
      .order('created_at', { ascending: false })

    if (status === 'paid') query = query.eq('payment_status', 'paid')
    if (channel) query = query.eq('channel', channel)
    if (q) {
      const numeric = Number(q)
      const orParts = [`short_number.eq.${numeric}`, `pickup_code.eq.${q}`]
      query = query.or(orParts.join(','))
    }

    let { data, error } = await query
    let legacyMode = false
    if (error?.code === '42703') {
      // Migration 021 belum diterapkan: kolom channel/pickup_code/phone belum ada.
      legacyMode = true
      let legacy = adminClient
        .from('orders')
        .select('*, order_items(*), tables(name)')
        .order('created_at', { ascending: false })
      if (status === 'paid') legacy = legacy.eq('payment_status', 'paid')
      const retry = await legacy
      data = retry.data
      error = retry.error
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    let rows = (data ?? []) as any[]
    if (channel && legacyMode) rows = []

    if (q) {
      const needle = q.toLowerCase()
      rows = rows.filter((row: any) => {
        const short = String(row.short_number ?? '').includes(needle)
        const code = typeof row.pickup_code === 'string' ? row.pickup_code.includes(needle) : false
        const phone = typeof row.customer_phone === 'string' && /^\d{4}$/.test(needle)
          ? row.customer_phone.endsWith(needle)
          : false
        return short || code || phone
      })
    }

    const isAdmin = can(user.role, 'approval', 'full')
    if (!isAdmin) {
      rows = rows.map((row) => redactPhone(row, false))
    }

    return NextResponse.json(rows)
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
      .select('id, order_status, accepted_at')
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

    const updates: any = { order_status: nextStatus }
    if (nextStatus === 'preparing' && !order.accepted_at) {
      updates.accepted_at = new Date().toISOString()
    }
    if (nextStatus === 'ready') {
      updates.ready_at = new Date().toISOString()
    }
    if (nextStatus === 'completed') {
      updates.completed_at = new Date().toISOString()
    }

    const { error } = await adminClient
      .from('orders')
      .update(updates)
      .eq('id', orderId)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  })
}
