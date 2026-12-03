'use client'

import { MenuBrowser, type MenuItem } from './menu-browser'

/** Daftar menu pesan online. Keranjangnya datang dari CartProvider di halaman. */
export function RemoteMenuBrowser({ menus, disabled, disabledHint }: {
  menus: MenuItem[]
  disabled?: boolean
  disabledHint?: string
}) {
  return <MenuBrowser menus={menus} disabled={disabled} disabledHint={disabledHint} />
}
