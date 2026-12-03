/**
 * Tipe peran, berdiri sendiri tanpa dependensi Next/Supabase.
 * Dipakai lib/permissions.ts, middleware, dan tes supaya tidak ada impor melingkar.
 *
 * Peran "stakeholder" sudah dihapus: aplikasi kini hanya untuk staf operasional.
 * Akun lama dengan role itu tidak lagi bisa masuk (lihat lib/auth.ts).
 */
export type Role = 'admin' | 'kasir' | 'dapur'

export const ROLES: Role[] = ['admin', 'kasir', 'dapur']

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as string[]).includes(value)
}
