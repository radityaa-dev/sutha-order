/** Tipe bersama untuk Riwayat Penjualan. Dipisah dari file "use server". */

export interface HistoryFilters {
  from?: string
  to?: string
  status?: string
  method?: string
  channel?: string
  cashierId?: string
  q?: string
}

export interface HistoryRow {
  id: string
  order_code: string
  short_number: number
  created_at: string
  channel: string | null
  table_name: string | null
  customer_name: string | null
  items_summary: string
  total: number
  payment_method: string | null
  payment_status: string
  order_status: string
  cashier_name: string | null
}

export interface HistoryResult {
  rows: HistoryRow[]
  page: number
  pageSize: number
  total: number
  summary: { count: number; total: number } | null
}

export interface HistoryDetail {
  order: {
    id: string
    order_code: string
    short_number: number
    created_at: string
    channel: string | null
    table_name: string | null
    customer_name: string | null
    customer_phone: string | null
    notes: string | null
    total: number
    discount_amount: number
    tax_amount: number
    payment_status: string
    order_status: string
    payment_mode: string
    created_by: string | null
  }
  items: {
    id: string
    menu_name: string
    category_name: string | null
    qty: number
    price: number
    notes: string | null
    modifiers: { group_name: string; option_name: string; price_delta: number }[]
  }[]
  payments: {
    id: string
    method: string | null
    amount: number
    status: string | null
    shift_id: string | null
    paid_at: string | null
  }[]
  voids: {
    id: string
    reason: string
    status: string
    created_at: string
    requester: string | null
    approver: string | null
  }[]
}
