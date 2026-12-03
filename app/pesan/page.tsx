import { headers } from 'next/headers'
import { getRemoteMenuState } from '../../lib/remote/menu-data'
import { RemoteMenuBrowser } from '../../components/customer/remote-menu-browser'
import { RemoteCartButton } from '../../components/customer/remote-cart-button'
import { CheckoutFlow } from '../../components/customer/checkout-flow'
import { CustomerTabBar } from '../../components/customer/customer-tabbar'
import { CustomerCartProvider } from '../../lib/cart-context'
import { getTaxRate, indexMenus } from '../../lib/customer/menu-data'
import { modeConfig, ONLINE_CART_KEY } from '../../lib/customer/mode-config'
import { checkRateLimit } from '../../lib/rate-limit-db'
import { clientIp } from '../../lib/remote/ip'

export const dynamic = 'force-dynamic'

const HOURS_ORDER = ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu']
const PAGE_LIMIT = 30
const GLOBAL_LIMIT = 600

function hoursRows(hours: unknown): { day: string; range: string }[] {
  if (!hours || typeof hours !== 'object' || Array.isArray(hours)) return []
  const record = hours as Record<string, unknown>
  return HOURS_ORDER.filter((day) => day in record).map((day) => {
    const rule = record[day] as Record<string, unknown> | null
    const open = typeof rule?.open === 'string' ? rule.open : '—'
    const close = typeof rule?.close === 'string' ? rule.close : '—'
    return { day, range: `${open}–${close}` }
  })
}

export default async function PesanPage() {
  const config = modeConfig('online')
  const requestHeaders = await headers()
  const ip = clientIp(requestHeaders)

  // Dua kunci: per-klien dan global. Kunci global tetap membatasi walau
  // penyerang memutar nilai header, karena header apa pun bisa dipalsukan.
  const [perClient, global] = await Promise.all([
    checkRateLimit({ key: `pesan:${ip}`, limit: PAGE_LIMIT, windowMs: 60_000 }),
    checkRateLimit({ key: 'pesan:all', limit: GLOBAL_LIMIT, windowMs: 60_000 }),
  ])

  if (!perClient.allowed) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[480px] items-center justify-center px-6 text-center">
        <p className="text-[15px] text-ink-muted">Terlalu banyak permintaan. Coba lagi sebentar.</p>
      </div>
    )
  }

  // Counter global hanya membatasi kerja database, bukan akses pelanggan.
  // Jika jatah habis, tampilkan shell statis tanpa menu — satu penyerang
  // tidak boleh mengunci semua pelanggan dari halaman ini.
  if (!global.allowed) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background">
        <header className="border-b border-[var(--line)] px-4 pb-2.5 pt-3">
          <h1 className="type-title text-[19px] text-ink">Pesan Online</h1>
          <p className="text-[12px] text-ink-muted">Ambil di Sutha Corner</p>
        </header>
        <main className="flex-1 px-4 pt-6">
          <p className="text-[15px] text-ink-muted">
            Menu sedang sibuk. Muat ulang halaman sebentar lagi.
          </p>
        </main>
        <CustomerTabBar active="menu" menuHref="/pesan" />
      </div>
    )
  }

  const [state, taxRate] = await Promise.all([getRemoteMenuState(), getTaxRate()])
  // Indeks menu untuk membuka ulang detail saat mengedit baris keranjang.
  const menusById = indexMenus(state.menus as any)
  const rows = hoursRows(state.hours)
  const badgeLabel = state.open ? 'Buka' : 'Tutup'

  return (
    <CustomerCartProvider mode={config.mode} cartKey={config.cartKey}>
    <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background pb-24">
      <header className="sticky top-0 z-10 border-b border-[var(--line)] bg-background/95 px-4 pb-2.5 pt-3 backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="type-title truncate text-[19px] text-ink">Pesan Online</h1>
            <p className="text-[12px] text-ink-muted">Ambil di Sutha Corner</p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={
                'rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-semibold ' +
                (state.open
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--surface-sunken)] text-ink-muted')
              }
            >
              {badgeLabel}
            </span>
            {state.open && <RemoteCartButton />}
          </div>
        </div>
      </header>

      {!state.enabled && (
        <section className="mx-4 mt-4 rounded-[var(--radius-lg)] border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-4 py-3">
          <p className="text-[15px] font-semibold text-[var(--warning)]">Pemesanan online nonaktif</p>
          <p className="mt-0.5 text-[13px] text-[var(--warning)]/85">
            Pemesanan online sedang dinonaktifkan. Silakan pesan di kasir.
          </p>
        </section>
      )}

      {state.enabled && !state.open && (
        <section className="mx-4 mt-4 rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <p className="text-[15px] font-semibold text-ink">Kami sedang tutup</p>
          <p className="mt-0.5 text-[13px] text-ink-muted">Lihat jam buka di bawah.</p>
        </section>
      )}

      {/* Tutup atau nonaktif: jangan tampilkan AddButton yang tetap bisa
          menambah keranjang walau sheet pembayaran disembunyikan. */}
      {state.open ? (
        <div className="flex-1 px-4 pb-2 pt-3">
          <RemoteMenuBrowser menus={state.menus as any[]} />
        </div>
      ) : (
        <div className="flex-1 px-4 pb-2 pt-3">
          <section className="rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--surface)] p-4">
            <h2 className="type-title text-[15px] text-ink">Jam buka</h2>
            {rows.length > 0 ? (
              <dl className="mt-3 space-y-1 text-[13px]">
                {rows.map((row) => (
                  <div key={row.day} className="flex justify-between gap-3">
                    <dt className="capitalize text-ink-muted">{row.day}</dt>
                    <dd className="type-money text-ink">{row.range}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-[13px] text-ink-muted">
                Jam buka belum diatur. Silakan kembali nanti.
              </p>
            )}
          </section>
        </div>
      )}

      {state.open && (
        <CheckoutFlow
          config={config}
          menusById={menusById}
          taxRate={taxRate}
          remote={{
            minutes: state.minutes,
            activeOrders: state.activeOrders,
            holdMinutes: state.holdMinutes,
            hours: state.hours,
            turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
          }}
        />
      )}

      <CustomerTabBar active="menu" menuHref="/pesan" />
    </div>
    </CustomerCartProvider>
  )
}
