import { AdminSidebar, MobileNav } from './sidebar'
import { AdminTopbar } from './topbar'
import { IdleLogout } from './idle-logout'

/**
 * Shell tunggal untuk seluruh area staf.
 * Dipakai oleh /admin/* dan /dashboard/* agar sidebar + topbar selalu ada.
 * Tanpa ini, rute yang berada di luar route group kehilangan navigasi.
 *
 * Mobile (<lg): satu bar 56px (MobileNav). Desktop (lg ke atas):
 * sidebar tetap 256px + topbar sticky 64px — tanpa padding ganda.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="stage flex min-h-screen">
      <IdleLogout />
      <AdminSidebar />
      <MobileNav />
      <div className="flex min-h-screen w-full min-w-0 flex-1 flex-col pt-14 lg:pl-64 lg:pt-0">
        <AdminTopbar />
        <main className="min-w-0 flex-1 overflow-x-hidden">{children}</main>
      </div>
    </div>
  )
}
