import { adminClient } from '../../../lib/supabase/admin'
import OrderStatusClient from '../../../components/customer/order-status-client'
import { notFound } from 'next/navigation'

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ baru?: string }>
}) {
  const { token: accessToken } = await params
  const justPlaced = (await searchParams).baru === '1'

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
      channel,
      scheduled_for,
      release_at,
      pickup_code,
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
  // Pesanan online tidak punya meja: "Kembali ke menu" menuju /pesan.
  const remoteHref = (initialOrder as any).tables ? null : '/pesan'

  return (
    <OrderStatusClient
      accessToken={accessToken}
      tableToken={tableToken}
      remoteHref={remoteHref}
      initialOrder={initialOrder as any}
      justPlaced={justPlaced}
    />
  )
}
