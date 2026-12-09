import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// Meja dipakai bergantian: pelanggan baru tidak boleh melihat pesanan
// pelanggan sebelumnya yang masih aktif di meja yang sama.
test('banner pesanan meja hanya menampilkan milik perangkat ini', () => {
  const page = read('app/m/[token]/page.tsx')
  assert.match(page, /<ActiveOrdersBanner orders=\{activeOrders\}/, 'halaman meja tidak memakai banner tersaring')
  assert.ok(!page.includes("<ActiveOrderBanner key={o.orderCode} order={o} />"), 'banner lama masih dirender untuk semua order')

  const banner = read('components/customer/active-orders-banner.tsx')
  assert.match(banner, /sutha-history-/, 'banner tidak membaca riwayat perangkat')
  assert.match(banner, /tokensByCode\.has\(o\.orderCode\)/, 'banner tidak menyaring berdasarkan riwayat perangkat')
})

// Server tidak boleh mengirim access_token pelanggan lain ke HTML halaman meja.
test('getActiveOrdersForTable tidak mengambil access_token', () => {
  const src = read('app/m/[token]/actions.ts')
  const block = src.split('export async function getActiveOrdersForTable')[1]
  assert.ok(!block.includes('access_token'), 'access_token masih diambil server untuk banner meja')
  assert.match(block, /order_code/)
})

test('banner tanpa token jatuh ke /order (riwayat perangkat)', () => {
  const src = read('components/customer/active-order-banner.tsx')
  assert.match(src, /order\.token \? `\/order\/\$\{order\.token\}` : '\/order'/)
})