'use server'

import { adminClient } from '../../lib/supabase/admin'
import { isWithinHours } from '../../lib/remote/schedule'
import { resolveRemoteSettings } from '../../lib/remote/settings'

export interface RemoteMenuState {
  menus: Record<string, unknown>[]
  open: boolean
  enabled: boolean
  minutes: number
  activeOrders: number
  holdMinutes: number
  hours: unknown
}

const REMOTE_COLUMNS = 'online_ordering_enabled, opening_hours, max_active_online_orders, pickup_hold_minutes, prep_estimate_minutes'
const LEGACY_COLUMNS = 'tax_percentage, online_payment_timeout_minutes, reservation_grace_minutes'

async function loadSettings() {
  const full = await adminClient.from('store_settings').select(REMOTE_COLUMNS).eq('id', 1).maybeSingle()
  if (!full.error) {
    return { row: full.data as Record<string, unknown> | null, code: undefined as string | undefined }
  }
  if (full.error.code !== '42703') {
    console.error('[pesan] gagal membaca pengaturan toko:', full.error.message)
    return { row: null, code: undefined as string | undefined }
  }
  console.error('[pesan] migration 021 belum diterapkan')
  await adminClient.from('store_settings').select(LEGACY_COLUMNS).eq('id', 1).maybeSingle()
  return { row: null, code: '42703' as string | undefined }
}

async function countActiveOrders() {
  const { count, error } = await adminClient
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('channel', 'remote')
    .in('order_status', ['pending', 'paid', 'accepted', 'preparing', 'ready', 'scheduled'])
    .neq('payment_status', 'expired')

  if (error) {
    if (error.code !== '42703') console.error('[pesan] gagal menghitung antrean online:', error.message)
    return 0
  }
  return count ?? 0
}

export async function getPublishedRemoteMenus() {
  const { data, error } = await adminClient
    .from('menus')
    .select(`
      *,
      categories(name),
      menu_modifier_groups(
        sort_order,
        modifier_groups(
          *,
          modifier_options(*)
        )
      )
    `)
    .eq('is_available', true)
    .order('name')

  if (error) {
    console.error('Error fetching menus:', error)
    return [] as Record<string, unknown>[]
  }

  return data.map((menu: any) => ({
    ...menu,
    modifier_groups: menu.menu_modifier_groups
      .sort((a: any, b: any) => a.sort_order - b.sort_order)
      .map((mg: any) => ({
        ...mg.modifier_groups,
        options: mg.modifier_groups.modifier_options
          .filter((opt: any) => opt.is_available)
          .sort((a: any, b: any) => a.sort_order - b.sort_order)
      }))
  })) as Record<string, unknown>[]
}

export async function getRemoteMenuState(): Promise<RemoteMenuState> {
  const [loaded, activeOrders, menus] = await Promise.all([
    loadSettings(),
    countActiveOrders(),
    getPublishedRemoteMenus(),
  ])

  const settings = resolveRemoteSettings(loaded.row, loaded.code)

  return {
    menus,
    enabled: settings.enabled,
    open: settings.enabled && isWithinHours(new Date(), settings.hours),
    minutes: settings.estimateMinutes,
    activeOrders,
    holdMinutes: settings.holdMinutes,
    hours: settings.hours,
  }
}
