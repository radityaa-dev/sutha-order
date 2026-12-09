import { ROLES as ROLE_LIST, type Role } from './roles.ts'

export type { Role }

/** Level akses sebuah fitur. 'none' = tidak boleh melihat maupun memanggil. */
export type AccessLevel = 'full' | 'view' | 'none'

export const ROLES: Role[] = ROLE_LIST

/**
 * Satu sumber kebenaran hak akses.
 * Matriks: admin / kasir / dapur.
 * 'full' = boleh mengubah, 'view' = hanya melihat, 'none' = ditolak.
 */
export const PERMISSIONS = {
  // Kasir POS, terima pembayaran, struk, open bill, pindah meja,
  // ajukan diskon/void, buka-tutup shift sendiri, serahkan pesanan.
  pos: { admin: 'none', kasir: 'full', dapur: 'none' },
  // Setujui diskon/void (PIN), refund, order bermasalah.
  approval: { admin: 'full', kasir: 'none', dapur: 'none' },
  // Riwayat shift semua kasir dan selisih kas.
  shiftHistory: { admin: 'full', kasir: 'none', dapur: 'none' },
  // Layar dapur/bar dan ubah status Diproses -> Siap.
  kitchen: { admin: 'view', kasir: 'view', dapur: 'full' },
  // Daftar order masuk. Admin & kasir boleh mengubah status di sini;
  // dapur hanya memantau (status diubah di layar dapurnya).
  orders: { admin: 'full', kasir: 'full', dapur: 'view' },
  // Meja: daftar, status, QR, pindah tagihan.
  floorPlan: { admin: 'full', kasir: 'view', dapur: 'none' },
  // Menu, kategori, add-on, bundle, QR meja, pengaturan, pengguna dan PIN.
  catalog: { admin: 'full', kasir: 'none', dapur: 'none' },
  // Toggle ketersediaan menu (pengecualian: kasir & dapur boleh).
  menuAvailability: { admin: 'full', kasir: 'full', dapur: 'full' },
  // Riwayat penjualan. Kasir hanya transaksi buatannya — disaring di server.
  salesHistory: { admin: 'full', kasir: 'view', dapur: 'none' },
  // Peringkat menu per kategori.
  topMenu: { admin: 'view', kasir: 'none', dapur: 'none' },
  // Log aktivitas dan log void.
  auditLog: { admin: 'full', kasir: 'none', dapur: 'none' },
} as const satisfies Record<string, Record<Role, AccessLevel>>

export type Feature = keyof typeof PERMISSIONS

const RANK: Record<AccessLevel, number> = { none: 0, view: 1, full: 2 }

/** true jika role punya minimal level yang diminta untuk fitur. */
export function can(role: Role, feature: Feature, level: 'view' | 'full' = 'view'): boolean {
  const granted = PERMISSIONS[feature][role]
  return RANK[granted] >= RANK[level]
}

export function accessLevel(role: Role, feature: Feature): AccessLevel {
  return PERMISSIONS[feature][role]
}

/** Halaman tujuan pertama setelah login. */
export function roleHome(role: Role): string {
  switch (role) {
    case 'kasir':
      return '/dashboard/pos'
    case 'dapur':
      return '/dashboard/kitchen'
    default:
      return '/dashboard/overview'
  }
}

export interface NavEntry {
  feature: Feature
  name: string
  href: string
  /** Level minimum untuk menampilkan menu. */
  level: 'view' | 'full'
  badge?: string
  /** Kunci ikon; dipetakan ke komponen di sidebar supaya lib ini bebas React. */
  icon?: string
}

export interface NavGroup {
  title: string
  items: NavEntry[]
}

/** Judul halaman untuk topbar/bar mobile. Kunci = prefix rute terpanjang. */
export const PAGE_TITLES: Record<string, string> = {
  '/dashboard/overview': 'Beranda',
  '/dashboard/history': 'Riwayat Penjualan',
  '/dashboard/top-menu': 'Menu Terlaris',
  '/dashboard/monitor': 'Monitor Kasir',
  '/dashboard/shifts/history': 'Riwayat Shift',
  '/dashboard/pos': 'Kasir POS',
  '/dashboard/shifts': 'Shift Saya',
  '/admin/orders': 'Order Masuk',
  '/dashboard/tables': 'Meja',
  '/dashboard/menu-availability': 'Ketersediaan Menu',
  '/dashboard/kitchen': 'Dapur & Bar',
  '/admin/menus': 'Menu',
  '/admin/categories': 'Kategori',
  '/admin/modifiers': 'Add-on',
  '/dashboard/bundles': 'Paket Bundle',
  '/dashboard/users': 'Staf',
  '/dashboard/logs': 'Log Audit',
  '/dashboard/settings': 'Pengaturan Pesan Online',
}

/** Cocokkan prefix terpanjang agar /dashboard/shifts/history tidak jatuh ke /dashboard/shifts. */
export function pageTitleFor(pathname: string): string {
  let best = ''
  for (const key of Object.keys(PAGE_TITLES)) {
    const hit = pathname === key || pathname.startsWith(key + '/')
    if (hit && key.length > best.length) best = key
  }
  return best ? PAGE_TITLES[best] : 'Sutha Corner'
}

/** Menu sidebar, diurutkan per grup. Href sesuai rute yang benar-benar ada.
 *  Satu tugas = satu menu. `feature`+`level` menentukan peran yang melihatnya. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      // Admin: beranda operasional dengan panel tindakan.
      { feature: 'approval', name: 'Beranda', href: '/dashboard/overview', level: 'full', icon: 'home' },
      { feature: 'pos', name: 'Kasir POS', href: '/dashboard/pos', level: 'full', badge: 'Live', icon: 'pos' },
      { feature: 'pos', name: 'Shift Saya', href: '/dashboard/shifts', level: 'full', icon: 'clock' },
      { feature: 'orders', name: 'Order Masuk', href: '/admin/orders', level: 'view', icon: 'orders' },
      { feature: 'shiftHistory', name: 'Monitor Kasir', href: '/dashboard/monitor', level: 'view', icon: 'monitor' },
      { feature: 'shiftHistory', name: 'Riwayat Shift', href: '/dashboard/shifts/history', level: 'view', icon: 'history' },
    ],
  },
  {
    title: 'Penjualan',
    items: [
      { feature: 'salesHistory', name: 'Riwayat Penjualan', href: '/dashboard/history', level: 'view', icon: 'history' },
      // Menu Terlaris sengaja tanpa entri sendiri: dibuka dari kartu di Beranda
      // (lihat tests/admin-menu-fixes.test.mts).
    ],
  },
  {
    title: 'Operasional',
    items: [
      // Satu halaman meja: daftar, tagihan, QR, CRUD, pindah meja.
      { feature: 'floorPlan', name: 'Meja', href: '/dashboard/tables', level: 'view', icon: 'tables' },
      // Kasir & dapur menandai menu habis tanpa akses katalog penuh.
      { feature: 'menuAvailability', name: 'Ketersediaan Menu', href: '/dashboard/menu-availability', level: 'view', icon: 'menu' },
      // Admin/kasir tidak butuh menu ini: pesanan yang sama sudah ada di Order
      // Masuk. Dapur tetap melihatnya karena itu beranda stasiun mereka.
      { feature: 'kitchen', name: 'Dapur & Bar', href: '/dashboard/kitchen', level: 'full', icon: 'kitchen' },
    ],
  },
  {
    title: 'Katalog',
    items: [
      { feature: 'catalog', name: 'Menu', href: '/admin/menus', level: 'full', icon: 'menu' },
      { feature: 'catalog', name: 'Kategori', href: '/admin/categories', level: 'full', icon: 'category' },
      { feature: 'catalog', name: 'Add-on', href: '/admin/modifiers', level: 'full', icon: 'modifier' },
      { feature: 'catalog', name: 'Paket Bundle', href: '/dashboard/bundles', level: 'full', icon: 'bundle' },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { feature: 'catalog', name: 'Staf', href: '/dashboard/users', level: 'full', icon: 'users' },
      { feature: 'catalog', name: 'Pengaturan Pesan Online', href: '/dashboard/settings', level: 'full', icon: 'settings' },
      { feature: 'auditLog', name: 'Log Audit', href: '/dashboard/logs', level: 'view', icon: 'log' },
    ],
  },
]

/** Menu yang boleh dilihat role ini. */
export function navForRole(role: Role): NavGroup[] {
  return NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => can(role, item.feature, item.level)),
    }))
    .filter((group) => group.items.length > 0)
}
