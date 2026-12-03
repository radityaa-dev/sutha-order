import { OrderHistoryList } from '../../components/customer/order-history-list'
import { CustomerTabBar } from '../../components/customer/customer-tabbar'

export const dynamic = 'force-dynamic'

/**
 * Layar 9 wireframe: Riwayat / Status Pesanan.
 * Tanpa akun: daftar token disimpan di perangkat, status diambil dari server.
 */
export default function MyOrdersPage() {
  return (
    <div className="stage mx-auto min-h-screen w-full max-w-[480px] px-4 pb-24 pt-5">
      <header className="pb-4">
        <h1 className="type-title text-[19px] text-ink">Pesanan Saya</h1>
        <p className="text-[13px] text-ink-muted">Pesanan dari perangkat ini dan status terbarunya.</p>
      </header>

      <div className="mt-4">
        <OrderHistoryList menuHref="/pesan" />
      </div>

      <CustomerTabBar active="history" menuHref="/pesan" />
    </div>
  )
}
