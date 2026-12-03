import { guardPage } from '@/lib/guard-page'

export default async function TopMenuLayout({ children }: { children: React.ReactNode }) {
  await guardPage('topMenu', 'view')
  return <>{children}</>
}
