import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { periodRange, jakartaDateKey, jakartaStartOfDay, jakartaEndOfDay } from '../lib/time.ts'
import { PERMISSIONS, can } from '../lib/permissions.ts'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// ------------------------------------------------------------
// (a) Fitur yang dihapus: tidak ada halaman, menu, atau muatan mati.
// ------------------------------------------------------------
test('route yang dihapus tidak lagi punya halaman', () => {
  for (const p of [
    'app/admin/(dashboard)/page.tsx',
    'app/admin/(dashboard)/dashboard-content.tsx',
    'app/dashboard/(dashboard)/reports/page.tsx',
    'app/dashboard/(dashboard)/expenses/page.tsx',
    'app/dashboard/(dashboard)/reservations/page.tsx',
    'components/admin/expense-form.tsx',
    'components/ui/chart.tsx',
  ]) {
    assert.ok(!existsSync(new URL(p, ROOT)), `${p} masih ada`)
  }
})

test('tidak ada teks menu mati di navigasi, topbar, atau beranda', () => {
  const sources = [
    'lib/permissions.ts',
    'components/admin/topbar.tsx',
    'app/dashboard/overview/shortcuts.tsx',
  ].map(read)

  for (const href of ['/dashboard/reports', '/dashboard/expenses', '/dashboard/reservations']) {
    for (const src of sources) {
      assert.ok(!src.includes(href), `tautan mati ${href}`)
    }
  }
  // /admin sebagai beranda metrik: hanya boleh muncul sebagai prefix /admin/menus dll.
  for (const src of sources) {
    assert.ok(!/href:\s*'\/admin'\s*,/.test(src), 'menu /admin (metrik) masih ada')
  }
})

test('middleware tidak mengatur rute yang dihapus, dan menolak via 404 bawaan', () => {
  const src = read('middleware.ts')
  for (const route of ['/dashboard/reports', '/dashboard/expenses', '/dashboard/reservations']) {
    assert.ok(!src.includes(`'${route}'`), `${route} masih diatur middleware`)
  }
  // Tidak ada redirect buatan ke halaman yang dihapus.
  assert.ok(!/redirect\([^)]*\/dashboard\/reports/.test(src))
})

// ------------------------------------------------------------
// (d) Batas periode WIB.
// ------------------------------------------------------------
test('sehari di WIB = 00:00 sampai 24:00 (+07:00)', () => {
  const from = jakartaStartOfDay('2026-02-14')
  const to = jakartaEndOfDay('2026-02-14')
  assert.equal(from.toISOString(), '2026-02-13T17:00:00.000Z')
  assert.equal(to.toISOString(), '2026-02-14T17:00:00.000Z')
  assert.equal(to.getTime() - from.getTime(), 86_400_000)
})

test('order 23:30 WIB masuk hari ini, 00:30 WIB masuk hari berikutnya', () => {
  // 2026-02-14T16:30:00Z = 2026-02-14 23:30 WIB
  assert.equal(jakartaDateKey('2026-02-14T16:30:00Z'), '2026-02-14')
  // 2026-02-14T17:30:00Z = 2026-02-15 00:30 WIB
  assert.equal(jakartaDateKey('2026-02-14T17:30:00Z'), '2026-02-15')

  const day = periodRange('today', new Date('2026-02-14T10:00:00Z'))
  const late = new Date('2026-02-14T16:30:00Z')
  const early = new Date('2026-02-14T17:30:00Z')
  assert.ok(late >= day.from && late < day.to, 'order 23:30 harus masuk hari ini')
  assert.ok(!(early >= day.from && early < day.to), 'order 00:30 harus masuk hari berikutnya')
})

test('rentang 7 dan 30 hari mencakup hari ini penuh', () => {
  const now = new Date('2026-03-10T05:00:00Z') // 12:00 WIB
  const week = periodRange('7d', now)
  assert.equal(jakartaDateKey(week.from), '2026-03-04')
  assert.equal(jakartaDateKey(new Date(week.to.getTime() - 1)), '2026-03-10')

  const month = periodRange('30d', now)
  assert.equal(jakartaDateKey(month.from), '2026-02-09')
})

test('rentang kustom menolak tanggal terbalik', () => {
  assert.throws(() =>
    periodRange('custom', new Date(), { from: '2026-03-10', to: '2026-03-01' })
  )
})

// ------------------------------------------------------------
// (e) Matriks hak akses.
// ------------------------------------------------------------
test('riwayat: admin penuh, kasir baca, stakeholder baca, dapur tidak', () => {
  assert.equal(PERMISSIONS.salesHistory.admin, 'full')
  assert.equal(PERMISSIONS.salesHistory.kasir, 'view')
  assert.equal(PERMISSIONS.salesHistory.stakeholder, 'view')
  assert.equal(PERMISSIONS.salesHistory.dapur, 'none')
  assert.ok(!can('dapur', 'salesHistory', 'view'))
})

test('menu terlaris: hanya admin dan stakeholder', () => {
  assert.ok(can('admin', 'topMenu', 'view'))
  assert.ok(can('stakeholder', 'topMenu', 'view'))
  assert.ok(!can('kasir', 'topMenu', 'view'))
  assert.ok(!can('dapur', 'topMenu', 'view'))
})

test('stakeholder tidak lagi melihat operasional atau log', () => {
  for (const feature of ['orders', 'kitchen', 'shiftHistory', 'auditLog'] as const) {
    assert.equal(PERMISSIONS[feature].stakeholder, 'none', feature)
  }
})

test('ekspor CSV butuh level full — hanya admin', () => {
  assert.ok(can('admin', 'salesHistory', 'full'))
  assert.ok(!can('kasir', 'salesHistory', 'full'))
  assert.ok(!can('stakeholder', 'salesHistory', 'full'))
})

// ------------------------------------------------------------
// (c) Aturan peringkat di SQL dan akses server.
// ------------------------------------------------------------
test('RPC peringkat hanya menghitung order lunas dan bukan batal/kedaluwarsa', () => {
  const sql = read('supabase/migrations/025_scope_narrowing.sql')
  assert.match(sql, /payment_status = 'paid'/)
  assert.match(sql, /order_status NOT IN \('cancelled', 'expired'\)/)
  assert.match(sql, /PARTITION BY category_name/)
  assert.match(sql, /ORDER BY qty DESC, menu_name ASC/)
  assert.match(sql, /SECURITY DEFINER/)
  assert.match(sql, /SET search_path = public, pg_temp/)
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.top_items_by_category/)
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.top_items_by_category[^;]*TO service_role/)
  assert.ok(!/TO (anon|authenticated)/.test(
    sql.split('top_items_by_category')[2] ?? ''
  ), 'RPC tidak boleh diberikan ke anon/authenticated')
})

test('snapshot kategori mengisi bundle dan menu hilang', () => {
  const sql = read('supabase/migrations/025_scope_narrowing.sql')
  assert.match(sql, /WHEN oi\.bundle_id IS NOT NULL THEN 'Paket Bundle'/)
  assert.match(sql, /'Tanpa kategori'/)
  assert.match(sql, /ADD COLUMN IF NOT EXISTS category_name text/)
})

test('tiga RPC pembuatan order mengisi category_name', () => {
  const sql = read('supabase/migrations/026_order_category_snapshot.sql')
  for (const fn of ['create_pos_order', 'create_qr_order', 'create_remote_order']) {
    const block = sql.split(`CREATE OR REPLACE FUNCTION ${fn}(`)[1]
    assert.ok(block, `${fn} tidak ada`)
    assert.match(block.split('LANGUAGE plpgsql')[0], /category_name/, `${fn} tidak menulis category_name`)
    assert.match(block, new RegExp(`GRANT EXECUTE ON FUNCTION ${fn}\\(`), `${fn} grant hilang`)
  }
})

test('pensiun tanpa DROP: komentar DEPRECATED dan cabut EXECUTE split/gabung', () => {
  const sql = read('supabase/migrations/025_scope_narrowing.sql')
  assert.match(sql, /COMMENT ON TABLE public\.expenses IS\s+'DEPRECATED/)
  assert.match(sql, /COMMENT ON TABLE public\.reservations IS\s+'DEPRECATED/)
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.split_order_bill/)
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.merge_order_bills/)
  assert.ok(!/\bDROP TABLE\b/i.test(sql), 'migration tidak boleh DROP TABLE')
  assert.ok(!/\bDROP COLUMN\b/i.test(sql), 'migration tidak boleh DROP COLUMN')
})

test('halaman baru dijaga fiturnya di server, bukan hanya UI', () => {
  const historyLayout = read('app/dashboard/(dashboard)/history/layout.tsx')
  const topLayout = read('app/dashboard/(dashboard)/top-menu/layout.tsx')
  assert.match(historyLayout, /guardPage\('salesHistory', 'view'\)/)
  assert.match(topLayout, /guardPage\('topMenu', 'view'\)/)

  const historyActions = read('app/dashboard/(dashboard)/history/actions.ts')
  assert.match(historyActions, /requireFeature\('salesHistory', 'full'\)/, 'ekspor wajib admin')
  assert.match(historyActions, /role === 'kasir'[\s\S]{0,80}created_by/, 'kasir disaring di server')
})

test('kasir tidak bisa mengeskalasi ke order QR/online lewat detail', () => {
  const src = read('app/dashboard/(dashboard)/history/actions.ts')
  // Detail memakai filter created_by untuk kasir juga.
  const detailFn = src.split('export async function getSalesDetail')[1]
  assert.match(detailFn.split('export async function')[0], /role === 'kasir'[\s\S]{0,60}created_by/)
})

// ------------------------------------------------------------
// (f) Kontrol kecurangan tidak tersentuh.
// ------------------------------------------------------------
test('void, diskon PIN, log aktivitas, dan shift tetap punya pemanggil', () => {
  const pos = read('app/dashboard/(dashboard)/pos/actions.ts')
  for (const rpc of ['process_void_with_pin', 'apply_discount_with_pin', 'settle_order_payment', 'open_shift', 'close_shift']) {
    assert.ok(pos.includes(`'${rpc}'`), `${rpc} hilang dari POS`)
  }
  const adminOrders = read('app/admin/(dashboard)/orders/actions.ts')
  assert.ok(adminOrders.includes("rpc('log_activity'"), 'log aktivitas hilang')
  const logs = read('app/dashboard/(dashboard)/logs/actions.ts')
  assert.match(logs, /requireFeature\('auditLog', 'view'\)/)
})
