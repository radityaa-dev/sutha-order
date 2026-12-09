import { OrderHistoryList } from '../../components/customer/order-history-list'
import { CustomerTabBar } from '../../components/customer/customer-tabbar'

export const dynamic = 'force-dynamic'

/** Token meja dibuat md5/Base62 (alfanumerik); batasi bentuk agar URL tetap wajar. */
const TABLE_TOKEN_RE = /^[a-zA-Z0-9-]{1,64}$/

/**
 * Layar 9 wireframe: Riwayat / Status Pesanan.
 * Tanpa akun: daftar token disimpan di perangkat, status diambil dari server.
 * `?meja=<token>` dibawa dari tab bar agar tab Menu kembali ke meja asal,
 * bukan ke pesanan online.
 */
export default async function MyOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ meja?: string | string[] }>
}) {
  const { meja } = await searchParams
  // Hanya untuk navigasi, bukan otorisasi: token meja memang publik di QR.
  // Nilai array (mis. ?meja=a&meja=b) atau bentuk aneh dianggap tidak ada.
  const tableToken = typeof meja === 'string' && TABLE_TOKEN_RE.test(meja) ? meja : null

  return (
    <div className="stage mx-auto min-h-screen w-full max-w-[480px] px-4 pb-24 pt-5">
      <header className="pb-4">
        <h1 className="type-title text-[19px] text-ink">Pesanan Saya</h1>
        <p className="text-[13px] text-ink-muted">Pesanan dari perangkat ini dan status terbarunya.</p>
      </header>

      <div className="mt-4">
        <OrderHistoryList menuHref={tableToken ? `/m/${tableToken}` : '/pesan'} />
      </div>

      <CustomerTabBar active="history" tableToken={tableToken} />
    </div>
  )
}