'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { UtensilsCrossed, ReceiptText } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * Navigasi bawah untuk pelanggan: Menu dan Pesanan Saya.
 * `tableToken` dipakai untuk tautan Menu; `accessToken` untuk Pesanan Saya.
 */
export function CustomerTabBar({
  active,
  tableToken,
  accessToken,
  menuHref,
}: {
  active: 'menu' | 'history'
  tableToken?: string | null
  accessToken?: string
  menuHref?: string
}) {
  const pathname = usePathname()

  // Tanpa token meja, arahkan ke halaman pesan online — bukan '/m/' yang tidak ada.
  const resolvedMenuHref = menuHref ?? (tableToken ? `/m/${tableToken}` : '/pesan')
  const historyHref = accessToken ? `/order/${accessToken}` : '/'

  const tabs = [
    {
      key: 'menu',
      label: 'Menu',
      href: resolvedMenuHref,
      icon: UtensilsCrossed,
    },
    {
      key: 'history',
      label: 'Pesanan saya',
      href: historyHref,
      icon: ReceiptText,
      disabled: !accessToken,
    },
  ]

  return (
    <nav className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-[456px]">
      <div className="flex gap-1 rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--surface)] p-1 shadow-[var(--shadow-2)]">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = pathname === tab.href
          const cls = cn(
            'flex h-12 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[14px] font-medium transition-colors',
            isActive
              ? 'bg-[var(--brand-700)] text-white'
              : 'text-ink hover:bg-[var(--surface-sunken)]',
            tab.disabled && 'pointer-events-none opacity-40'
          )

          if (tab.disabled) {
            return <span key={tab.key} className={cls}>{tab.label}</span>
          }

          return (
            <Link key={tab.key} href={tab.href} prefetch={false} className={cls}>
              <Icon className="h-4 w-4" strokeWidth={1.75} />
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}