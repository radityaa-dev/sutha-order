export const LOAD_MINUTES_PER_ORDER = 2
export const MAX_ESTIMATE_MINUTES = 90

export function estimateMinutes(prepMinutes: number, activeOrders: number): number {
  const prep = Math.max(0, prepMinutes)
  const load = LOAD_MINUTES_PER_ORDER * Math.max(0, activeOrders)
  return Math.min(MAX_ESTIMATE_MINUTES, prep + load)
}
