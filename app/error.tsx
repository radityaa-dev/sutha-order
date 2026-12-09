'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { AlertTriangle } from 'lucide-react'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-[var(--danger-soft)]">
        <AlertTriangle className="h-7 w-7 text-[var(--danger)]" strokeWidth={1.75} aria-hidden />
      </span>

      <h1 className="type-display text-[26px] leading-tight text-ink">Terjadi kesalahan</h1>

      <p className="max-w-[38ch] text-[15px] leading-relaxed text-ink-muted">
        Kami mengalami kendala teknis. Silakan coba lagi; bila masih terjadi, hubungi staf kami.
      </p>

      {/* Digest hanya muncul saat produksi; berguna saat melapor ke pengelola. */}
      {error.digest && (
        <p className="text-[12px] text-ink-faint">
          Kode kesalahan: <span className="font-mono text-ink-muted">{error.digest}</span>
        </p>
      )}

      <Button size="lg" className="mt-2 text-[15px] font-semibold" onClick={() => reset()}>
        Coba lagi
      </Button>
    </div>
  )
}
