import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { NAV_GROUPS, can } from '../lib/permissions.ts'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// 1) Refund / amount_mismatch bisa diselesaikan admin dari /admin/orders.
test('pembayaran bermasalah punya alur penyelesaian admin', () => {
  assert.ok(existsSync(new URL('supabase/migrations/029_tax_and_payment_ops.sql', ROOT)))
  const sql = read('supabase/migrations/029_tax_and_payment_ops.sql')
  assert.match(sql, /mark_problem_payment_resolved/)
  assert.match(sql, /status NOT IN \('refund_pending', 'amount_mismatch'\)/)
  assert.match(sql, /log_activity/)

  const actions = read('app/admin/(dashboard)/orders/actions.ts')
  assert.match(actions, /getProblemPayments/)
  assert.match(actions, /requireFeature\('approval', 'full'\)/)

  const page = read('app/admin/(dashboard)/orders/page.tsx')
  assert.match(page, /ProblemPaymentsPanel/)
  assert.match(page, /Pembayaran Bermasalah/)
})

// 2) Pajak bisa diatur dari Pengaturan.
test('pajak bisa diatur dari halaman Pengaturan', () => {
  const sql = read('supabase/migrations/029_tax_and_payment_ops.sql')
  assert.match(sql, /tax_percentage/)
  assert.match(sql, /0 AND 20/)

  const schema = read('lib/remote/settings-schema.ts')
  assert.match(schema, /tax_percentage: z\.number\(\)\.min\(0\)\.max\(20\)/)

  const page = read('app/dashboard/(dashboard)/settings/page.tsx')
  assert.match(page, /tax_percentage: taxPercentage/)
  assert.match(page, /Pajak & layanan/)
})

// 3) Menu Terlaris terjangkau dari Beranda (tetapi tetap tanpa entri nav).
test('Menu Terlaris terjangkau dari kartu Beranda', () => {
  const summary = read('app/dashboard/overview/top-menu-summary.tsx')
  assert.match(summary, /href="\/dashboard\/top-menu"/)
  const hrefs = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.href)
  assert.ok(!hrefs.includes('/dashboard/top-menu'), 'entri nav Menu Terlaris muncul lagi')
})

// 4) "Lihat Detail" di Order Masuk mengarah ke Riwayat Penjualan.
test('Lihat Detail mengarah ke Riwayat Penjualan', () => {
  const src = read('components/admin/order-actions.tsx')
  assert.ok(!src.includes('onClick: () => {}'), 'masih ada tombol mati')
  assert.match(src, /\/dashboard\/history\?q=/)
  const history = read('app/dashboard/(dashboard)/history/page.tsx')
  assert.match(history, /get\('q'\)/)
})

// 5) Kasir & dapur bisa menandai menu habis lewat halaman tersendiri.
test('menuAvailability dipakai: kasir & dapur bisa menandai menu habis', () => {
  const actions = read('app/admin/(dashboard)/menus/actions.ts')
  const block = actions.split('export async function toggleMenuAvailability')[1]?.split('export async function')[0] ?? ''
  assert.match(block, /requireFeature\('menuAvailability', 'full'\)/)
  assert.ok(!block.includes('requireAdmin()'), 'toggle masih admin-only')

  const hrefs = NAV_GROUPS.flatMap((g) => g.items).map((i) => i.href)
  assert.ok(hrefs.includes('/dashboard/menu-availability'), 'halaman ketersediaan tidak ada di nav')
  assert.ok(can('kasir', 'menuAvailability', 'full'))
  assert.ok(can('dapur', 'menuAvailability', 'full'))

  const page = read('app/dashboard/(dashboard)/menu-availability/page.tsx')
  assert.match(page, /toggleMenuAvailability/)
})