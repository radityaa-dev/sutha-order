'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { UtensilsCrossed, ReceiptText } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Navigasi bawah untuk pelanggan: Menu dan Pesanan Saya.
 * `tableToken` dipakai untuk tautan Menu; Pesanan Saya selalu `/order`,
 * yang membaca daftar token dari perangkat (tanpa akun).
 */
export function CustomerTabBar({
  active,
  tableToken,
  menuHref,
}: {
  active: 'menu' | 'history'
  tableToken?: string | null
  menuHref?: string
}) {
  const pathname = usePathname()

  // Tanpa token meja, arahkan ke halaman pesan online — bukan '/m/' yang tidak ada.
  const resolvedMenuHref = menuHref ?? (tableToken ? `/m/${tableToken}` : '/pesan')

  const tabs = [
    { key: 'menu', label: 'Menu', href: resolvedMenuHref, icon: UtensilsCrossed },
    { key: 'history', label: 'Pesanan saya', href: '/order', icon: ReceiptText },
  ]

  return (
    <nav className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-[456px]">
      <div className="glass flex gap-1 rounded-[18px] p-1">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = pathname === tab.href
          return (
            <Link
              key={tab.key}
              href={tab.href}
              prefetch={false}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-12 flex-1 items-center justify-center gap-1.5 rounded-[14px] text-[14px] font-semibold',
                'transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.98]',
                isActive
                  ? 'bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_58%,#7C3F0E_100%)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_6px_14px_-6px_rgb(110_58_12/0.55)]'
                  : 'text-ink-muted hover:bg-white/70 hover:text-ink'
              )}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
