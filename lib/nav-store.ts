import { create } from 'zustand'

/** Status drawer navigasi mobile — satu bar sumber, dipakai sidebar & topbar. */
export const useNavStore = create<{ open: boolean; setOpen: (v: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))
