export interface RemoteSettings {
  enabled: boolean
  hours: unknown
  maxActive: number
  holdMinutes: number
  estimateMinutes: number
  degraded: boolean
}

const DEFAULTS = {
  enabled: true,
  hours: null,
  maxActive: 20,
  holdMinutes: 30,
  estimateMinutes: 15,
}

export function resolveRemoteSettings(
  row: Record<string, unknown> | null,
  errorCode?: string
): RemoteSettings {
  if (errorCode === '42703' || !row) {
    return { ...DEFAULTS, degraded: true }
  }

  const booleanField = (value: unknown, fallback: boolean) =>
    typeof value === 'boolean' ? value : fallback
  const intField = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? Math.round(value)
      : fallback

  return {
    enabled: booleanField(row.online_ordering_enabled, DEFAULTS.enabled),
    hours: row.opening_hours ?? DEFAULTS.hours,
    maxActive: intField(row.max_active_online_orders, DEFAULTS.maxActive),
    holdMinutes: intField(row.pickup_hold_minutes, DEFAULTS.holdMinutes),
    estimateMinutes: intField(row.prep_estimate_minutes, DEFAULTS.estimateMinutes),
    degraded: false,
  }
}
