'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MonitorIcon, LogOut, ClockIcon } from 'lucide-react'
import { Button } from '../ui/button'
import { pageTitleFor } from '../../lib/permissions'
import { cn } from '../../lib/utils'
import { useHandleLogout } from './sidebar'

interface ShiftInfo {
  id: string
  status: string
  opened_at: string
}

export function AdminTopbar() {
  const pathname = usePathname()
  const handleLogout = useHandleLogout()
  const [shift, setShift] = useState<ShiftInfo | null>(null)
  const [user, setUser] = useState<{ full_name?: string; role?: string; email?: string } | null>(null)
  const [shiftLoaded, setShiftLoaded] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  // Satu permintaan ringan; sidebar memakai endpoint yang sama (di-cache browser
  // untuk permintaan bersamaan sehingga tidak menambah round-trip).
  useEffect(() => {
    let active = true
    fetch('/api/admin/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return
        setUser({ full_name: d.full_name, role: d.role, email: d.email })
        if (d.has_shift) setShift({ id: 'active', status: 'open', opened_at: '' })
        setShiftLoaded(true)
      })
      .catch(() => { if (active) setShiftLoaded(true) })
    return () => { active = false }
  }, [])

  // Bayangan tipis saat konten lewat di bawah bilah kaca.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 2)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const title = pageTitleFor(pathname)
  const today = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
  // Kasir saja yang punya shift & tombol Buka POS. Admin memantau lewat Monitor Kasir.
  const isKasir = user?.role === 'kasir'
  const hasShift = !!shift

  return (
    <header
      className={cn(
        'glass-bar sticky top-0 z-40 hidden h-16 min-w-0 items-center justify-between gap-2 border-b border-[var(--line)] px-3 md:gap-4 md:px-6 lg:flex',
        scrolled && 'shadow-[0_2px_12px_rgba(42,22,8,0.06)]'
      )}
    >
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold text-ink">{title}</h1>
        <p className="truncate text-xs text-ink-muted">{today}</p>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-1.5 md:gap-3">
        {/* Indikator shift + CTA: hanya untuk kasir (admin memakai Monitor Kasir) */}
        {isKasir && (
          <>
            <div
              className={cn(
                'flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[12px] font-medium',
                hasShift
                  ? 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]'
                  : 'border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]'
              )}
            >
              <ClockIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              {shiftLoaded ? (hasShift ? 'Shift aktif' : 'Belum buka shift') : 'Memuat…'}
            </div>

            <Link href="/dashboard/pos">
              <Button className="h-11 rounded-[var(--radius-sm)] px-3 text-[13px] font-semibold">
                <MonitorIcon className="mr-1.5 h-4 w-4" strokeWidth={1.75} />
                Buka kasir
              </Button>
            </Link>
          </>
        )}

        {/* User chip */}
        <div className="flex items-center gap-2">
          <div className="hidden max-w-[160px] items-center gap-2 rounded-[14px] border border-white/70 bg-white/55 px-2.5 py-1.5 shadow-[0_6px_18px_rgba(58,29,13,0.06)] xl:flex">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[linear-gradient(180deg,#96521A_0%,var(--brand-700)_100%)] text-[11px] font-semibold text-white">
              {(user?.full_name || user?.email || 'U')[0].toUpperCase()}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-medium text-ink">{user?.full_name || 'Pengguna'}</p>
              <p className="truncate text-[10px] text-ink-faint capitalize">{user?.role || '-'}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 rounded-[var(--radius-sm)] text-ink hover:bg-[var(--surface-sunken)]"
            aria-label="Logout"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  )
}
