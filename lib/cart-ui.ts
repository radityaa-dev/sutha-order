import { create } from 'zustand'

/** Status buka/tutup sheet keranjang, dibagi antara CartButton dan CartSheet. */
interface CartUiState {
  open: boolean
  setOpen: (open: boolean) => void
}

export function createCartUiStore() {
  return create<CartUiState>((set) => ({
    open: false,
    setOpen: (open) => set({ open }),
  }))
}

/** Sheet keranjang untuk pesanan QR meja. */
export const useCartUi = createCartUiStore()

/** Sheet keranjang untuk pesan online. */
export const useRemoteCartUi = createCartUiStore()
