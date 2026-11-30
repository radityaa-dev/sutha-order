import { maskPhone } from '../remote/phone.ts'

export interface TargetOrder {
  channel?: string | null
  scheduled_for?: string | null
  accepted_at?: string | null
  created_at?: string | null
}

const HOLD_MS = 30 * 60_000

export function targetTime(order: TargetOrder): string | null {
  if (order.channel === 'remote' && order.scheduled_for) {
    const target = new Date(order.scheduled_for)
    return Number.isNaN(target.getTime()) ? null : target.toISOString()
  }
  if (order.accepted_at) {
    const accepted = new Date(order.accepted_at)
    if (Number.isNaN(accepted.getTime())) return null
    return new Date(accepted.getTime() + HOLD_MS).toISOString()
  }
  return null
}

export function sortByTargetTime<T extends TargetOrder>(orders: T[]): T[] {
  return [...orders].sort((a, b) => {
    const ta = targetTime(a)
    const tb = targetTime(b)
    if (!ta && !tb) {
      const ca = a.created_at ? new Date(a.created_at).getTime() : 0
      const cb = b.created_at ? new Date(b.created_at).getTime() : 0
      return ca - cb
    }
    if (!ta) return 1
    if (!tb) return -1
    return new Date(ta).getTime() - new Date(tb).getTime()
  })
}

export function redactPhone<T extends { customer_phone?: string | null }>(
  order: T,
  isAdmin: boolean
): T {
  if (isAdmin || typeof order.customer_phone !== 'string') return order
  return { ...order, customer_phone: maskPhone(order.customer_phone) }
}
