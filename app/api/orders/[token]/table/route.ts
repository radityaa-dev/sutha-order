import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/supabase/admin'

/**
 * Ambil token meja untuk tombol "Kembali ke menu" pada halaman status.
 * Hanya mengembalikan token meja milik order yang bersangkutan —
 * tidak mengembalikan data order lain, alamat, atau kontak pelanggan.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token: accessToken } = await params

  const { data: order } = await adminClient
    .from('orders')
    .select('tables (token)')
    .eq('access_token', accessToken)
    .maybeSingle()

  const tableToken = (order as any)?.tables?.token ?? null
  if (!tableToken) {
    return NextResponse.json({ error: 'Meja tidak ditemukan' }, { status: 404 })
  }

  return NextResponse.json({ tableToken })
}