import { redirect } from 'next/navigation'

/**
 * Halaman lama. Pengelolaan meja kini satu tempat di /dashboard/tables
 * (daftar, tagihan, QR, dan CRUD). Redirect permanen, sekali lompat.
 */
export default function AdminTablesPage() {
  redirect('/dashboard/tables')
}
