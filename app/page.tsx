import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { roleHome } from '@/lib/permissions'

export default async function Home() {
  try {
    const user = await getSessionUser()
    // Kirim langsung ke beranda sesuai peran, bukan lewat /admin yang bukan hak semua peran.
    redirect(roleHome(user.role))
  } catch {
    redirect('/login')
  }
}
