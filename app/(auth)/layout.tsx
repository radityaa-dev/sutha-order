import { LoginShowcasePanel } from '../../components/admin/login-showcase-panel'

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="stage relative flex min-h-screen overflow-hidden">
      {/* Panel merek: foto menu full-bleed */}
      <aside className="relative hidden w-[52%] shrink-0 overflow-hidden bg-[#2A1608] lg:block">
        <div className="absolute inset-0">
          <LoginShowcasePanel />
        </div>
        {/* Gelapkan tepi kanan agar menyatu dengan panel formulir */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(to right, rgba(42,22,8,0.10) 0%, rgba(42,22,8,0) 40%, rgba(42,22,8,0.18) 100%)',
          }}
        />
        {/* Bar merek kaca di atas foto */}
        <div className="absolute left-6 top-6 z-10 flex items-center gap-3 rounded-2xl border border-white/15 bg-black/20 px-3.5 py-2.5 backdrop-blur-md">
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-white/25">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/sutha-logo.png" alt="" className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-white">Sutha Corner</p>
            <p className="truncate text-[11px] text-white/65">Sistem pesanan meja</p>
          </div>
        </div>
      </aside>

      {/* Panel formulir */}
      <main className="relative flex min-w-0 flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[400px]">
          {/* Kartu kaca untuk formulir — identitas di atas judul */}
          <div className="rounded-[20px] border border-white/60 bg-white/60 p-6 shadow-[0_18px_50px_rgba(58,29,13,0.10)] backdrop-blur-xl sm:p-7">
            <div className="mb-6 flex items-center gap-3 border-b border-[var(--line)]/70 pb-5">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-white/70 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/sutha-logo.png" alt="" className="h-full w-full object-cover" />
              </div>
              <div>
                <p className="type-display text-[19px] leading-tight text-ink">Sutha Corner</p>
                <p className="text-[11px] text-ink-faint">Sistem pesanan meja berbasis QR</p>
              </div>
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
