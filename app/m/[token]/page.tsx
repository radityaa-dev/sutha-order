import { getTableByToken, getPublishedMenus, getActiveOrdersForTable } from './actions'
import { CartButton } from '../../../components/customer/cart-button'
import { MenuBrowser } from '../../../components/customer/menu-browser'
import { ActiveOrderBanner } from '../../../components/customer/active-order-banner'
import { CustomerTabBar } from '../../../components/customer/customer-tabbar'
import { TableOrderClient } from './table-order-client'
import { CustomerCartProvider } from '../../../lib/cart-context'
import { getTaxRate, indexMenus } from '../../../lib/customer/menu-data'
import { modeConfig } from '../../../lib/customer/mode-config'

export const dynamic = 'force-dynamic'

export default async function CustomerMenuPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const table = await getTableByToken(token)

  if (!table) {
    return (
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="type-title text-[18px] text-ink">QR tidak dikenali</h1>
        <p className="max-w-[32ch] text-[13px] leading-relaxed text-ink-muted">
          Meja ini tidak aktif atau kode QR sudah diganti. Panggil staf untuk memesan.
        </p>
      </div>
    )
  }

  const config = modeConfig('table', { tableToken: token, tableName: table.name })

  const [menus, activeOrders, taxRate] = await Promise.all([
    getPublishedMenus(),
    getActiveOrdersForTable(table.id),
    getTaxRate(),
  ])
  const menusById = indexMenus(menus as any)

  return (
    <CustomerCartProvider mode={config.mode} cartKey={config.cartKey}>
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-background pb-24">
        <header className="sticky top-0 z-10 border-b border-[var(--line)] bg-background/95 px-4 pb-2.5 pt-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="type-title truncate text-[19px] text-ink">Sutha Corner</h1>
              <p className="text-[12px] text-ink-muted">{table.name}</p>
            </div>
            <CartButton />
          </div>

          {activeOrders.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {activeOrders.map((o) => (
                <ActiveOrderBanner key={o.orderCode} order={o} />
              ))}
            </div>
          )}
        </header>

        <div className="flex-1 px-4 pb-2 pt-3">
          <MenuBrowser menus={menus as any} />
        </div>

        <TableOrderClient
          config={config}
          token={token}
          menusById={menusById}
          taxRate={taxRate}
        />
        <CustomerTabBar active="menu" tableToken={token} />
      </div>
    </CustomerCartProvider>
  )
}
