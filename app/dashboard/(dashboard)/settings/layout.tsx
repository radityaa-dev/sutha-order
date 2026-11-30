import { guardPage } from '@/lib/guard-page'

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await guardPage('catalog', 'full')
  return <>{children}</>
}
