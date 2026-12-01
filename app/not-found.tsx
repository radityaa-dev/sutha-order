import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { SearchX } from 'lucide-react'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-surface-sunken">
        <SearchX className="h-7 w-7 text-ink-muted" strokeWidth={1.75} aria-hidden />
      </span>

      <p className="type-hero type-money text-[44px] leading-none text-ink">404</p>

      <h1 className="type-display text-[22px] leading-tight text-ink">Halaman tidak ditemukan</h1>

      <p className="max-w-[38ch] text-[15px] leading-relaxed text-ink-muted">
        Alamat ini tidak tersedia. Periksa kembali tautannya, atau kembali ke beranda.
      </p>

      {/* Tautan adalah jangkar asli; Button hanya memasok gayanya lewat
          buttonVariants, supaya tidak ada <button> yang membungkus <a>. */}
      <Button
        render={<Link href="/" />}
        size="lg"
        className="mt-2 text-[15px] font-semibold"
      >
        Kembali ke beranda
      </Button>
    </div>
  )
}
