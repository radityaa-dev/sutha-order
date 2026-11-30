/**
 * IP klien dari header yang diisi platform, bukan dari entri paling kiri
 * `x-forwarded-for` (entri itu bisa ditulis klien).
 *
 * Urutan kepercayaan:
 * 1. `x-real-ip` — diisi proxy/Vercel, menimpa nilai kiriman klien.
 * 2. `x-vercel-forwarded-for` — hanya ada di Vercel; hop terakhir paling dipercaya.
 * 3. Entri paling KANAN `x-forwarded-for` — hop proxy terdekat.
 */
export interface HeaderReader {
  get(name: string): string | null
}

export function clientIp(headers: HeaderReader): string {
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  const vercelIp = headers.get('x-vercel-forwarded-for')?.trim()
  if (vercelIp) {
    const hop = vercelIp.split(',').pop()?.trim()
    if (hop) return hop
  }

  const forwarded = headers.get('x-forwarded-for') ?? ''
  const hops = forwarded
    .split(',')
    .map((hop: string) => hop.trim())
    .filter(Boolean)
  return hops.length > 0 ? hops[hops.length - 1] : 'anonymous'
}
