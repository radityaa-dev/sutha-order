import { adminClient } from '../../../lib/supabase/admin'
import OrderStatusClient from '../../../components/customer/order-status-client'
import { notFound } from 'next/navigation'

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token: accessToken } = await params

  const { data: initialOrder } = await adminClient
    .from('orders')
    .select(`
      order_code,
      short_number,
      total,
      order_status,
      payment_status,
      payment_mode,
      serving_method,
      accepted_at,
      ready_at,
      created_at,
      order_items (id, menu_name, price, qty, notes, modifiers),
      tables (name, token)
    `)
    .eq('access_token', accessToken)
    .single()

  if (!initialOrder) notFound()

  // Token meja diteruskan terpisah agar tombol "Kembali ke menu" bisa membuka
  // /m/[table_token]. Nilai ini hanya untuk navigasi, bukan untuk akses data.
  const tableToken = (initialOrder as any).tables?.token ?? null

  return (
    <OrderStatusClient
      accessToken={accessToken}
      tableToken={tableToken}
      initialOrder={initialOrder as any}
    />
  )
}
