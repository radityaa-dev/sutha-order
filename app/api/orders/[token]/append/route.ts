import { NextRequest, NextResponse } from 'next/server'

/**
 * Endpoint lama untuk menambah item ke open bill dari sisi customer.
 * Sudah tidak dipakai: open bill kini khusus kasir POS.
 */
export async function POST(
  _req: NextRequest,
  _ctx: { params: Promise<{ token: string }> }
) {
  return NextResponse.json(
    { error: 'Penambahan item hanya tersedia untuk pesanan kasir' },
    { status: 403 }
  )
}