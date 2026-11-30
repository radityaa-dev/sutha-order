import { isIP } from 'node:net'

/**
 * IP klien dari header yang diisi platform, bukan dari entri paling kiri
 * `x-forwarded-for` (entri itu bisa ditulis klien).
 *
 * Urutan kepercayaan:
 * 1. `x-real-ip` — diisi proxy/Vercel, menimpa nilai kiriman klien.
 * 2. `x-vercel-forwarded-for` — hanya ada di Vercel; hop terakhir paling dipercaya.
 * 3. Entri paling KANAN `x-forwarded-for` — hop proxy terdekat.
 *
 * Setiap nilai divalidasi sebagai alamat IP. Tanpa validasi, penyerang bisa
 * mengirim header sembarang: kunci rate limit menjadi tak terbatas dan
 * setiap permintaan mendapat jatah baru.
 */
export interface HeaderReader {
  get(name: string): string | null
}

const MAX_IP_LENGTH = 45

function asIp(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed || trimmed.length > MAX_IP_LENGTH) return null
  return isIP(trimmed) ? trimmed : null
}

export function clientIp(headers: HeaderReader): string {
  const realIp = asIp(headers.get('x-real-ip'))
  if (realIp) return realIp

  const vercelChain = headers.get('x-vercel-forwarded-for')
  if (vercelChain) {
    const hops = vercelChain.split(',')
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = asIp(hops[i])
      if (hop) return hop
    }
  }

  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const hops = forwarded.split(',')
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = asIp(hops[i])
      if (hop) return hop
    }
  }

  return 'anonymous'
}
