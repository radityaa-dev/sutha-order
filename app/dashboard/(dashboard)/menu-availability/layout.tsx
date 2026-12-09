import { guardPage } from '@/lib/guard-page'
import { AppShell } from '../../../../components/admin/app-shell'

export default async function MenuAvailabilityLayout({ children }: { children: React.ReactNode }) {
  // Kasir & dapur boleh menandai menu habis (menuAvailability/full);
  // admin juga. Halaman katalog penuh tetap admin-only.
  await guardPage('menuAvailability', 'view')
  return <AppShell>{children}</AppShell>
}
