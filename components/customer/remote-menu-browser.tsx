'use client'

import { MenuBrowser } from './menu-browser'
import type { CustomerMenu } from '../../lib/customer/menu-data'

/** Daftar menu pesan online. Keranjangnya datang dari CartProvider di halaman. */
export function RemoteMenuBrowser({ menus, disabled, disabledHint }: {
  menus: CustomerMenu[]
  disabled?: boolean
  disabledHint?: string
}) {
  return <MenuBrowser menus={menus} disabled={disabled} disabledHint={disabledHint} />
}
