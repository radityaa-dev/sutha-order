'use server'

import { adminClient } from '@/lib/supabase/admin'
import { fail } from '@/lib/fail'
import { requireFeature } from '@/lib/auth'

/** Log aktivitas sistem (audit). */
export async function getAuditLogs() {
  await requireFeature('auditLog', 'view')
  const { data, error } = await adminClient
    .from('activity_logs')
    .select(`
      *,
      user_profiles (full_name, role)
    `)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) fail(error)
  return data
}

/** Log void pesanan beserta pemohon dan penyetuju. */
export async function getVoidLogs() {
  await requireFeature('auditLog', 'view')
  const { data, error } = await adminClient
    .from('void_logs')
    .select(`
      *,
      orders (order_code, total),
      requester:user_profiles!requested_by (full_name),
      approver:user_profiles!approved_by (full_name)
    `)
    .order('created_at', { ascending: false })

  if (error) fail(error)
  return data
}
