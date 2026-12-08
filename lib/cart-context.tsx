'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { create } from 'zustand'
import { useCartStoreFor } from './store'
import type { CustomerMode } from './customer/mode-config'

type CartStoreHook = ReturnType<typeof useCartStoreFor>

interface CartUiState {
  open: boolean
  setOpen: (open: boolean) => void
}

function createUiStore() {
  return create<CartUiState>((set) => ({
    open: false,
    setOpen: (open) => set({ open }),
  }))
}

type UiStoreHook = ReturnType<typeof createUiStore>

interface CustomerCartContextValue {
  mode: CustomerMode
  cartKey: string
  // Nama diawali `use` supaya React Compiler mengenalinya sebagai hook dan
  // tidak memoisasi pemanggilannya secara kondisional (crash "Should have a queue").
  useStore: CartStoreHook
  useUi: UiStoreHook
}

const CustomerCartContext = createContext<CustomerCartContextValue | null>(null)

/**
 * Menyediakan keranjang yang tepat untuk satu layar pelanggan.
 *
 * Setiap layar (satu meja, atau pesanan online) mendapat store dan state sheet
 * sendiri, dipilih dari kunci yang datang bersama `mode`. Dengan cara ini
 * komponen di dalamnya tidak perlu tahu mode mana yang sedang aktif.
 */
export function CustomerCartProvider({
  mode,
  cartKey,
  children,
}: {
  mode: CustomerMode
  cartKey: string
  children: ReactNode
}) {
  const value = useMemo<CustomerCartContextValue>(() => {
    return {
      mode,
      cartKey,
      useStore: useCartStoreFor(cartKey),
      // State buka/tutup sheet tidak perlu bertahan antar halaman.
      useUi: createUiStore(),
    }
    // cartKey sudah menentukan store; mode hanya untuk pembacaan.
  }, [cartKey, mode])

  return <CustomerCartContext.Provider value={value}>{children}</CustomerCartContext.Provider>
}

export function useCustomerCart(): CustomerCartContextValue {
  const ctx = useContext(CustomerCartContext)
  if (!ctx) {
    throw new Error('useCustomerCart harus dipakai di dalam CustomerCartProvider')
  }
  return ctx
}

/** Isi keranjang saja, untuk komponen yang tidak membuka sheet. */
export function useCustomerCartItems() {
  const { useStore } = useCustomerCart()
  return useStore((s) => s.items)
}
