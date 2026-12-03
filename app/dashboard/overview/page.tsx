import { guardPage } from '@/lib/guard-page'
import { NeedsAttentionPanel } from './needs-attention'
import { OverviewShortcuts } from './shortcuts'
import { TopMenuSummary } from './top-menu-summary'

/**
 * Beranda admin: apa yang menunggu keputusan, ringkasan Top 5 menu terlaris,
 * dan pintasan ke pekerjaan harian. Angka lengkap ada di Riwayat Penjualan.
 */
export default async function OverviewPage() {
  await guardPage('approval', 'full')

  return (
    <div className="space-y-4 p-4 md:p-6">
      <p className="max-w-[60ch] text-[14px] leading-relaxed text-ink-muted">
        Hal yang menunggu keputusan Anda, dan menu yang paling laku hari ini.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <NeedsAttentionPanel />
        </div>
        <div className="col-span-1 space-y-4 lg:col-span-5">
          <TopMenuSummary />
          <OverviewShortcuts />
        </div>
      </div>
    </div>
  )
}
