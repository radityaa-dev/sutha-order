'use client'

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export interface CartModifier {
  group_name: string
  option_name: string
  price_delta: number
  option_id: string
}

export interface CartItem {
  lineId: string
  id: string
  name: string
  price: number // Final price per unit (base + modifiers)
  base_price: number
  qty: number
  notes: string
  modifiers: CartModifier[]
}

interface CartStore {
  items: CartItem[]
  addItem: (item: Omit<CartItem, 'lineId'>) => void
  removeItem: (lineId: string) => void
  updateQty: (lineId: string, delta: number) => void
  setLine: (patch: Omit<CartItem, 'lineId'>, lineId: string) => void
  clearCart: () => void
}

function generateLineId(item: Omit<CartItem, 'lineId'>) {
  const modsKey = item.modifiers
    .map((m) => `${m.group_name}:${m.option_name}`)
    .sort()
    .join('|')
  return `${item.id}-${modsKey}-${item.notes}`
}

/**
 * Satu baris dianggap sah hanya bila bentuknya lengkap. Data dari versi
 * aplikasi sebelumnya (atau yang rusak) dibuang, bukan membuat aplikasi error.
 */
function isCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== 'object') return false
  const i = value as Record<string, unknown>
  return (
    typeof i.lineId === 'string' &&
    typeof i.id === 'string' &&
    typeof i.name === 'string' &&
    typeof i.price === 'number' &&
    Number.isFinite(i.price) &&
    typeof i.base_price === 'number' &&
    Number.isFinite(i.base_price) &&
    typeof i.qty === 'number' &&
    Number.isInteger(i.qty) &&
    i.qty > 0 &&
    typeof i.notes === 'string' &&
    Array.isArray(i.modifiers)
  )
}

export function sanitizeItems(items: unknown): CartItem[] {
  if (!Array.isArray(items)) return []
  return items.filter(isCartItem)
}

/**
 * Keranjang yang dikunci per konteks.
 *
 * Kunci localStorage ditentukan pemanggil: satu kunci per token meja, dan satu
 * kunci untuk pesanan online. Dengan begitu keranjang meja 1, meja 2, dan
 * pesanan online tidak pernah saling mengisi.
 */
export function createCartStore(key: string) {
  return create<CartStore>()(
    persist(
      (set) => ({
        items: [],
        addItem: (item) =>
          set((state) => {
            const items = sanitizeItems(state.items)
            const lineId = generateLineId(item)
            const existing = items.find((i) => i.lineId === lineId)
            if (existing) {
              return {
                items: items.map((i) =>
                  i.lineId === lineId ? { ...i, qty: i.qty + item.qty } : i
                ),
              }
            }
            return { items: [...items, { ...item, lineId }] }
          }),
        removeItem: (lineId) =>
          set((state) => ({
            items: sanitizeItems(state.items).filter((i) => i.lineId !== lineId),
          })),
        updateQty: (lineId, delta) =>
          set((state) => ({
            items: sanitizeItems(state.items)
              .map((i) => (i.lineId === lineId ? { ...i, qty: Math.max(0, i.qty + delta) } : i))
              .filter((i) => i.qty > 0),
          })),
        setLine: (next, lineId) =>
          set((state) => {
            const items = sanitizeItems(state.items)
            // Bila perubahan menghasilkan kombinasi yang sama dengan baris lain,
            // gabungkan jumlahnya alih-alih meninggalkan dua baris identik.
            const newLineId = generateLineId(next)
            const others = items.filter((i) => i.lineId !== lineId)
            const mergeTarget = others.find((i) => i.lineId === newLineId)
            if (mergeTarget) {
              return {
                items: others.map((i) =>
                  i.lineId === newLineId ? { ...i, qty: i.qty + next.qty } : i
                ),
              }
            }
            return {
              items: items.map((i) =>
                i.lineId === lineId ? { ...next, lineId: newLineId } : i
              ),
            }
          }),
        clearCart: () => set({ items: [] }),
      }),
      {
        name: key,
        storage: createJSONStorage(() => localStorage),
        // Bentuk simpanan yang tidak dikenali di-reset tanpa melempar error.
        merge: (persisted, current) => {
          const raw = persisted as { items?: unknown } | undefined
          return { ...current, items: sanitizeItems(raw?.items) } as CartStore
        },
      }
    )
  )
}

type CartStoreHook = ReturnType<typeof createCartStore>

const registry = new Map<string, CartStoreHook>()

/**
 * Ambil store untuk satu kunci; dibuat sekali lalu dipakai ulang.
 * Komponen memakai hook ini alih-alih store global, sehingga satu aplikasi
 * bisa menampilkan beberapa keranjang berbeda tanpa saling bocor.
 */
export function useCartStoreFor(key: string): CartStoreHook {
  const existing = registry.get(key)
  if (existing) return existing
  const created = createCartStore(key)
  registry.set(key, created)
  return created
}
