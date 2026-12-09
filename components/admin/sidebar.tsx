'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createClient } from '../../lib/supabase/client'
import { useNavStore } from '../../lib/nav-store'
import { Button } from '../ui/button'
import { Sheet, SheetContent } from '../ui/sheet'
import { cn } from '../../lib/utils'
import { navForRole, pageTitleFor } from '../../lib/permissions'
import type { Role } from '../../lib/auth'
import {
  LayoutDashboard, MonitorIcon, ClockIcon, ShoppingBagIcon, TableIcon,
  CookingPot, UtensilsIcon, FolderIcon, MenuIcon, Package,
  UsersIcon, FileText, LogOut, MenuIcon as MenuOpen, SettingsIcon,
  GaugeIcon,
  type LucideIcon,
} from 'lucide-react'

// Ikon per kunci `icon` dari lib/permissions.ts NAV_GROUPS.
const ICONS: Record<string, LucideIcon> = {
  home: LayoutDashboard,
  pos: MonitorIcon,
  clock: ClockIcon,
  monitor: GaugeIcon,
  history: ClockIcon,
  orders: ShoppingBagIcon,
  tables: TableIcon,
  kitchen: CookingPot,
  menu: UtensilsIcon,
  category: FolderIcon,
  modifier: MenuIcon,
  bundle: Package,
  users: UsersIcon,
  settings: SettingsIcon,
  log: FileText,
}

/** Ikon cadangan bila entri menu belum punya kunci ikon. */
const FALLBACK_ICON = MenuIcon

function useRole() {
  const [role, setRole] = useState<string>('admin')

  // Satu permintaan ringan; identitas sudah diverifikasi di server.
  useEffect(() => {
    let active = true
    fetch('/api/admin/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (active && d?.role) setRole(d.role) })
      .catch(() => {})
    return () => { active = false }
  }, [])

  return role as Role
}

export function useHandleLogout() {
  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.assign('/')
  }
  return handleLogout
}

/** Isi navigasi; dipakai di desktop <aside> dan di drawer mobile (sheet). */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  const role = useRole()

  function isActive(href: string): boolean {
    if (href === '/admin') return pathname === '/admin'
    return pathname === href || pathname.startsWith(href + '/')
  }

  return (
    <nav className="sutha-scroll flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {navForRole(role).map((group) => {
        return (
          <div key={group.title}>
            <p className="sutha-label px-2 pb-2">{group.title}</p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = (item.icon && ICONS[item.icon]) || FALLBACK_ICON
                const active = isActive(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    onClick={onNavigate}
                    className={cn(
                      'flex items-center gap-2.5 rounded-[var(--radius-lg)] px-3 py-2 text-sm font-medium',
                      'transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.99]',
                      active
                        ? 'sutha-pill-active'
                        : 'text-ink/80 hover:bg-white/70 hover:text-ink'
                    )}
                  >
                    <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-[var(--brand-700)]')} />
                    <span className="flex-1 truncate">{item.name}</span>
                    {item.badge && (
                      <span className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                        active ? 'bg-white/20 text-white' : 'bg-[var(--brand-100)] text-[var(--brand-700)]'
                      )}>
                        {item.badge}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

/** Sidebar desktop (lg ke atas). */
export function AdminSidebar() {
  return (
    // Wrapper w-full mencegah div kaca menyusut ke lebar konten
    // (penyebab "celah" 17px di kanan sidebar), border --line agar terlihat.
    <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64">
      <div className="glass-bar flex h-full w-full flex-col border-r border-[var(--line)]">
        {/* Brand */}
        <div className="flex items-center gap-3 px-4 h-16 border-b border-[var(--line)]">
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-[var(--radius-lg)] border border-white/70 bg-white/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/sutha-logo.png" alt="Sutha Corner" className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">Sutha Corner</p>
            <p className="truncate text-[11px] text-ink-faint">Admin Panel</p>
          </div>
        </div>

        <SidebarNav />

        {/* Logout */}
        <div className="border-t border-[var(--line)] p-3">
          <LogoutButton />
        </div>
      </div>
    </aside>
  )
}

export function LogoutButton({ className }: { className?: string }) {
  const handleLogout = useHandleLogout()
  return (
    <Button
      variant="ghost"
      className={cn('h-11 w-full justify-start rounded-[var(--radius-sm)] text-ink hover:bg-white/70', className)}
      onClick={handleLogout}
    >
      <LogOut className="h-4 w-4 mr-2.5 text-[var(--brand-700)]" />
      Logout
    </Button>
  )
}

/** Bar mobile + drawer navigasi (di bawah lg). Satu bar 56px: hamburger,
 *  judul halaman, logout. Topbar desktop disembunyikan di sini. */
export function MobileNav() {
  const pathname = usePathname()
  const { open, setOpen } = useNavStore()
  const handleLogout = useHandleLogout()
  const title = pageTitleFor(pathname)

  return (
    <>
      <div className="glass-bar lg:hidden fixed top-0 left-0 right-0 z-50 flex h-14 items-center gap-1 border-b border-[var(--line)] px-2">
        <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => setOpen(true)} aria-label="Buka menu">
          <MenuOpen className="h-5 w-5" />
        </Button>
        <p className="min-w-0 flex-1 truncate text-center font-semibold text-ink">{title}</p>
        <button
          type="button"
          onClick={handleLogout}
          aria-label="Logout"
          className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] text-ink transition-colors hover:bg-[var(--surface-sunken)]"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <div className="flex h-full flex-col">
            {/* Brand — pr-14 agar tidak bertabrakan dengan tombol tutup sheet */}
            <div className="flex items-center gap-3 px-4 h-16 border-b border-[var(--line)] pr-14">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-[var(--radius-lg)] border border-white/70 bg-white/60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/sutha-logo.png" alt="Sutha Corner" className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">Sutha Corner</p>
                <p className="truncate text-[11px] text-ink-faint">Admin Panel</p>
              </div>
            </div>

            <SidebarNav onNavigate={() => setOpen(false)} />

            <div className="border-t border-[var(--line)] p-3">
              <LogoutButton />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
