import { create } from 'zustand'

/** Status buka/tutup sheet keranjang, dibagi antara CartButton dan CartSheet. */
interface CartUiState {
  open: boolean
  setOpen: (open: boolean) => void
}

export const useCartUi = create<CartUiState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))