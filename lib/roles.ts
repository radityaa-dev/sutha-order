/**
 * Tipe peran, berdiri sendiri tanpa dependensi Next/Supabase.
 * Dipakai lib/permissions.ts, middleware, dan tes supaya tidak ada impor melingkar.
 */
export type Role = 'admin' | 'kasir' | 'dapur' | 'stakeholder'

export const ROLES: Role[] = ['admin', 'kasir', 'dapur', 'stakeholder']

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as string[]).includes(value)
}
