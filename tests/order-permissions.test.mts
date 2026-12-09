import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PERMISSIONS, can } from '../lib/permissions.ts'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// Tombol "Mulai Dikerjakan" di /admin/orders dipagari requireFeature('orders','full').
// Admin yang membuka halaman itu pun ditolak bila matriksnya hanya 'view'
// (temuan R17): tombol tampil tapi selalu error.
test('admin & kasir punya orders/full; dapur hanya view', () => {
  assert.equal(PERMISSIONS.orders.admin, 'full')
  assert.equal(PERMISSIONS.orders.kasir, 'full')
  assert.equal(PERMISSIONS.orders.dapur, 'view')
  assert.equal(can('admin', 'orders', 'full'), true)
  assert.equal(can('dapur', 'orders', 'full'), false)
})

test('tombol aksi order disembunyikan untuk peran tanpa orders/full', () => {
  const src = read('app/admin/(dashboard)/orders/page.tsx')
  assert.match(src, /useCan\('orders', 'full'\)/)
  assert.match(src, /canEdit \? \(/, 'tombol dirender tanpa syarat')
})

test('pagar server tetap requireFeature orders/full', () => {
  const src = read('app/admin/(dashboard)/orders/actions.ts')
  const block = src.split('export async function updateOrderStatus')[1]
  assert.match(block, /requireFeature\('orders', 'full'\)/)
})