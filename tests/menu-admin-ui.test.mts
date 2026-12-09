import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// Menghapus menu yang sudah pernah dipesan harus tetap boleh. order_items
// menyimpan salinan nama/harga, jadi riwayat tidak butuh FK hidup.
test('order_items.menu_id ON DELETE SET NULL, bukan NO ACTION', () => {
  const sql = read('supabase/migrations/028_menu_delete_set_null.sql')
  assert.match(sql, /DROP CONSTRAINT IF EXISTS order_items_menu_id_fkey/)
  assert.match(sql, /FOREIGN KEY \(menu_id\) REFERENCES menus\(id\) ON DELETE SET NULL/)
  // CHECK lama menolak menu_id NULL dan akan menggagalkan SET NULL.
  assert.match(sql, /DROP CONSTRAINT IF EXISTS chk_order_item_menu_or_bundle/)
})

test('deleteMenu tidak menyembunyikan error foreign key', () => {
  const src = read('app/admin/(dashboard)/menus/actions.ts')
  const block = src.split('export async function deleteMenu')[1]
  assert.ok(block, 'deleteMenu tidak ditemukan')
  assert.match(block, /23503/, 'error FK 23503 tidak ditangani khusus')
  assert.match(block, /fail\(error\)/)
})

// Hero section menu pelanggan: satu foto minuman, priority untuk LCP.
test('menu pelanggan menampilkan hero fotogrup sebagai gambar prioritas', () => {
  assert.ok(existsSync(new URL('public/images/fotogrup.jpeg', ROOT)), 'fotogrup.jpeg hilang')
  const src = read('components/customer/menu-browser.tsx')
  assert.match(src, /src="\/images\/fotogrup\.jpeg"/)
  assert.ok(!src.includes('fotogrup2'), 'hero masih memakai foto kedua')
  assert.match(src, /priority/, 'hero tidak memakai priority (LCP)')
  assert.match(src, /alt="Latte art Sutha Corner"/)
})

// Foto menu dibuat portrait (4:3) dan object-contain agar tidak terpotong.
test('foto menu tidak terpotong (object-contain, bukan cover)', () => {
  const src = read('components/customer/menu-browser.tsx')
  const block = src.split('data-testid="menu-card"')[1]
  assert.match(block, /aspect-\[4\/3\]/, 'rasio kartu menu bukan 4:3')
  assert.match(block, /object-contain/, 'foto menu masih object-cover (terpotong)')
})