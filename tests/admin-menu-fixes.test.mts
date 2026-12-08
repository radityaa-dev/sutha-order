import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NAV_GROUPS, can } from '../lib/permissions.ts'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// ------------------------------------------------------------
// (1) Hapus gambar menu benar-benar tersimpan.
// ------------------------------------------------------------
test('form mengirim penanda remove_image saat gambar dihapus', () => {
  const form = read('components/admin/menu-form.tsx')
  assert.match(form, /remove_image/, 'form tidak mengirim penanda hapus gambar')
  // Tombol hapus harus mengosongkan pratinjau — itulah sinyal yang dibaca submit.
  assert.match(form, /setPreview\(null\)/)
})

test('updateMenu mengosongkan image_url saat remove_image=true', () => {
  const src = read('app/admin/(dashboard)/menus/actions.ts')
  const block = src.split('export async function updateMenu')[1]
  assert.ok(block, 'updateMenu tidak ditemukan')
  assert.match(block, /remove_image/, 'updateMenu mengabaikan penanda hapus gambar')
  assert.match(block, /image_url = remove_image \? null : old_image_url/)
  // Berkas lama juga dibersihkan dari storage pada jalur hapus.
  assert.match(block, /else if \(remove_image && old_image_url\)/)
})

// ------------------------------------------------------------
// (2) Edit berada di dalam menu aksi (titik tiga), bukan tombol terpisah.
// ------------------------------------------------------------
test('aksi baris CRUD menaruh Edit di dalam menu titik tiga', () => {
  const files = [
    'components/admin/menu-actions.tsx',
    'components/admin/category-actions.tsx',
    'components/admin/modifier-actions.tsx',
    'components/admin/user-actions.tsx',
    'components/admin/bundle-actions.tsx',
  ]
  for (const f of files) {
    const src = read(f)
    assert.ok(!/primary=\{\{\s*\n\s*label: 'Edit'/.test(src), `${f}: Edit masih jadi tombol utama`)
    assert.match(src, /items=\{\[\s*\{ label: 'Edit'/, `${f}: Edit tidak ada di items`)
  }
})

// ------------------------------------------------------------
// (3) Keranjang pelanggan memakai nama hook berawalan `use`.
// React Compiler memoisasi pemanggilan di bawah nama tak dikenal secara
// kondisional → crash "Should have a queue" di halaman /m/[token].
// ------------------------------------------------------------
test('context keranjang mengekspos hook berawalan use, bukan properti biasa', () => {
  const ctx = read('lib/cart-context.tsx')
  assert.match(ctx, /useStore: CartStoreHook/)
  assert.match(ctx, /useUi: UiStoreHook/)
  assert.ok(!/\bstore: CartStoreHook/.test(ctx), 'properti `store` masih ada')
  assert.ok(!/\bui: UiStoreHook/.test(ctx), 'properti `ui` masih ada')
  for (const f of [
    'components/customer/add-button.tsx',
    'components/customer/cart-button.tsx',
    'components/customer/checkout-flow.tsx',
  ]) {
    const src = read(f)
    assert.ok(!/\{[^}]*\bstore\b[^}]*\}\s*=\s*useCustomerCart/.test(src), `${f} masih memakai store`)
    assert.ok(!/\.getState\(\)/.test(src), `${f} memanggil getState lewat context`)
  }
})

// ------------------------------------------------------------
// (4) Navigasi: Dapur & Bar tidak lagi menu admin, Menu Terlaris
// hanya di Beranda (tidak ada pintasan sendiri).
// ------------------------------------------------------------
test('Dapur & Bar hanya terlihat oleh dapur', () => {
  const item = NAV_GROUPS.flatMap((g) => g.items).find((i) => i.href === '/dashboard/kitchen')
  assert.ok(item, 'menu Dapur & Bar hilang total — dapur butuh jalan pulang')
  assert.equal(item.level, 'full')
  assert.ok(can('dapur', item.feature as any, 'full'))
  assert.ok(!can('admin', item.feature as any, 'full'), 'admin masih melihat menu Dapur & Bar')
  assert.ok(!can('kasir', item.feature as any, 'full'), 'kasir masih melihat menu Dapur & Bar')
})

test('Menu Terlaris tidak punya menu navigasi sendiri', () => {
  const hrefs = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.href)
  assert.ok(!hrefs.includes('/dashboard/top-menu'), 'Menu Terlaris masih punya entri navigasi')
  const shortcuts = read('app/dashboard/overview/shortcuts.tsx')
  assert.ok(!shortcuts.includes('/dashboard/top-menu'), 'pintasan Menu Terlaris masih ada')
})
