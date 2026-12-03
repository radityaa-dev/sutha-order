import { guardPage } from '@/lib/guard-page'

export default async function HistoryLayout({ children }: { children: React.ReactNode }) {
  await guardPage('salesHistory', 'view')
  return <>{children}</>
}
