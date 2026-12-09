'use server'

import { adminClient } from '@/lib/supabase/admin'
import { requireFeature } from '@/lib/auth'
import { resolveRemoteSettings, type RemoteSettings } from '@/lib/remote/settings'
import { remoteSettingsInputSchema } from '@/lib/remote/settings-schema'

const COLUMNS =
  'online_ordering_enabled, opening_hours, max_active_online_orders, pickup_hold_minutes, prep_estimate_minutes, tax_percentage'

export async function getRemoteSettingsForAdmin(): Promise<RemoteSettings> {
  await requireFeature('catalog', 'full')
  const { data, error } = await adminClient
    .from('store_settings')
    .select(COLUMNS)
    .eq('id', 1)
    .maybeSingle()

  return resolveRemoteSettings(
    data as Record<string, unknown> | null,
    error?.code
  )
}

export async function saveRemoteSettings(input: unknown) {
  const user = await requireFeature('catalog', 'full')
  const parsed = remoteSettingsInputSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false as const, error: 'Pengaturan tidak valid. Periksa kembali nilai yang dimasukkan.' }
  }

  const { error, data } = await adminClient.rpc('update_store_settings', {
    p_settings: parsed.data,
    p_actor: user.id,
  })

  if (error) {
    if (error.code === '42703' || error.message.includes('function update_store_settings')) {
      return { success: false as const, error: 'Migration 021 belum diterapkan.' }
    }
    return { success: false as const, error: error.message }
  }

  return { success: true as const, settings: data }
}
