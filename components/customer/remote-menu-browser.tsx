'use client'

import { MenuBrowser } from './menu-browser'
import { useRemoteCartStore } from '../../lib/store'

/**
 * Pembungkus klien: memilih keranjang pesan online.
 * Server component tidak bisa mengirim hook lewat props, jadi pemilihan
 * store dilakukan di sini.
 */
export function RemoteMenuBrowser({ menus }: { menus: any[] }) {
  return <MenuBrowser menus={menus} store={useRemoteCartStore} />
}
