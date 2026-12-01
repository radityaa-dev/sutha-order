import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { roleHome } from '@/lib/permissions'

export default async function DashboardRootPage() {
  try {
    const user = await getSessionUser()
    redirect(roleHome(user.role))
  } catch {
    redirect('/login')
  }
}
