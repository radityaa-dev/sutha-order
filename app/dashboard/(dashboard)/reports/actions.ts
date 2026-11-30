'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireRole, requireFeature } from '@/lib/auth'
import { startOfDay, endOfDay, startOfMonth, endOfMonth, format } from 'date-fns'

async function requireReportUser() {
  return requireRole('admin', 'stakeholder')
}

export async function getSalesReport(
  range: 'daily' | 'monthly',
  date: string,
  channel?: 'table_qr' | 'remote' | 'pos'
) {
  await requireReportUser()

  const targetDate = new Date(date)
  let start: string, end: string

  if (range === 'daily') {
    start = startOfDay(targetDate).toISOString()
    end = endOfDay(targetDate).toISOString()
  } else {
    start = startOfMonth(targetDate).toISOString()
    end = endOfMonth(targetDate).toISOString()
  }

  // 1. Ambil semua order lunas dalam range (tidak void)
  let ordersQuery = adminClient
    .from('orders')
    .select(`
      id,
      total,
      payment_status,
      order_status,
      created_at,
      channel,
      payments (
        amount,
        method
      )
    `)
    .eq('payment_status', 'paid')
    .neq('order_status', 'cancelled')
    .gte('created_at', start)
    .lte('created_at', end)

  if (channel) ordersQuery = ordersQuery.eq('channel', channel)

  let { data: orders, error: ordersError } = await ordersQuery
  let channelCounts: Record<string, number> | null = null

  if (ordersError?.code === '42703') {
    // Migration 021 belum diterapkan: kolom channel belum ada.
    // Jangan pernah menyajikan data lintas-channel seolah-olah terfilter.
    if (channel) {
      throw new Error('Filter channel belum tersedia sampai migration 021 diterapkan.')
    }
    let legacy = adminClient
      .from('orders')
      .select(`
        id,
        total,
        payment_status,
        order_status,
        created_at,
        payments (
          amount,
          method
        )
      `)
      .eq('payment_status', 'paid')
      .neq('order_status', 'cancelled')
      .gte('created_at', start)
      .lte('created_at', end)
    const retry = await legacy
    orders = retry.data as typeof orders
    ordersError = retry.error
  }

  if (ordersError) throw ordersError

  const paidOrders = orders ?? []

  // Hitungan per channel mengabaikan filter channel (untuk chip breakdown).
  // Tiga hitungan terpisah, bukan menarik semua baris.
  if (!channelCounts) {
    const counts: Record<string, number> = { table_qr: 0, remote: 0, pos: 0 }
    const channels = ['table_qr', 'remote', 'pos'] as const
    const results = await Promise.all(
      channels.map((value) =>
        adminClient
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('payment_status', 'paid')
          .neq('order_status', 'cancelled')
          .eq('channel', value)
          .gte('created_at', start)
          .lte('created_at', end)
      )
    )
    if (results.every((result) => !result.error)) {
      channels.forEach((value, index) => {
        counts[value] = results[index].count ?? 0
      })
      channelCounts = counts
    }
  }

  // 2. Ambil pengeluaran dalam range
  const { data: expenses, error: expensesError } = await adminClient
    .from('expenses')
    .select('amount')
    .gte('expense_date', start.split('T')[0])
    .lte('expense_date', end.split('T')[0])

  if (expensesError) throw expensesError

  // 3. Hitung ringkasan
  const totalSales = paidOrders.reduce((sum, o) => sum + o.total, 0)
  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount), 0)

  const paymentMethods: Record<string, number> = {}
  paidOrders.forEach(o => {
    (o.payments || []).forEach((p: any) => {
      const method = p.method || 'unknown'
      paymentMethods[method] = (paymentMethods[method] || 0) + p.amount
    })
  })

  // 4. Statistik Menu (Top 10)
  let menuQuery = adminClient
    .from('order_items')
    .select(`
      menu_name,
      price,
      qty,
      orders!inner (
        payment_status,
        order_status,
        created_at,
        channel
      )
    `)
    .eq('orders.payment_status', 'paid')
    .neq('orders.order_status', 'cancelled')
    .gte('orders.created_at', start)
    .lte('orders.created_at', end)

  if (channel) menuQuery = menuQuery.eq('orders.channel', channel)

  let { data: menuStats, error: menuError } = await menuQuery

  if (menuError?.code === '42703') {
    const legacyMenu = await adminClient
      .from('order_items')
      .select(`
        menu_name,
        price,
        qty,
        orders!inner (
          payment_status,
          order_status,
          created_at
        )
      `)
      .eq('orders.payment_status', 'paid')
      .neq('orders.order_status', 'cancelled')
      .gte('orders.created_at', start)
      .lte('orders.created_at', end)
    menuStats = legacyMenu.data as typeof menuStats
    menuError = legacyMenu.error
  }

  if (menuError) throw menuError

  const menuRanking: Record<string, { name: string, qty: number, total: number }> = {}
  ;(menuStats ?? []).forEach((item: any) => {
    const key = item.menu_name
    if (!menuRanking[key]) menuRanking[key] = { name: key, qty: 0, total: 0 }
    menuRanking[key].qty += item.qty
    menuRanking[key].total += item.price * item.qty
  })

  const sortedMenus = Object.values(menuRanking).sort((a, b) => b.qty - a.qty)

  return {
    summary: {
      totalSales,
      totalExpenses,
      netProfit: totalSales - totalExpenses,
      orderCount: paidOrders.length,
    },
    paymentMethods,
    channelCounts,
    topMenus: sortedMenus.slice(0, 10),
    bottomMenus: sortedMenus.slice(-10).reverse(),
    orders: paidOrders.map(o => ({
      id: o.id,
      created_at: o.created_at,
      total: o.total,
      methods: (o.payments || []).map((p: any) => p.method).join(', ')
    }))
  }
}

export async function getAuditLogs() {
  // Log audit = fitur finance: admin penuh, stakeholder lihat saja.
  await requireFeature('finance', 'view')
  const { data, error } = await adminClient
    .from('activity_logs')
    .select(`
      *,
      user_profiles (full_name, role)
    `)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw error
  return data
}

export async function getVoidLogs() {
  await requireFeature('finance', 'view')
  const { data, error } = await adminClient
    .from('void_logs')
    .select(`
      *,
      orders (order_code, total),
      requester:user_profiles!requested_by (full_name),
      approver:user_profiles!approved_by (full_name)
    `)
    .order('created_at', { ascending: false })

  if (error) throw error
  return data
}
