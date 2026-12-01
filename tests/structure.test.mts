import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { NAV_GROUPS, can, ROLES, type Feature } from '../lib/permissions.ts'
import {
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  orderStatusLabel,
  orderStatusStyle,
} from '../lib/labels.ts'
import { VALID_TRANSITIONS, canTransition, CANCELLABLE_PAID, CANCELLABLE_UNPAID } from '../lib/orders/transitions.ts'

const ROOT = new URL('..', import.meta.url)

function pageExists(href: string): boolean {
  // Next App Router: /a/b -> app/a/b/page.tsx, di dalam route group mana pun.
  const clean = href.replace(/^\//, '')
  const candidates = [
    `app/${clean}/page.tsx`,
    `app/${clean}.tsx`,
    `app/(dashboard)/${clean}/page.tsx`,
    `app/(auth)/${clean}/page.tsx`,
    `app/admin/(dashboard)/${clean.replace(/^admin\//, '')}/page.tsx`,
    `app/admin/(dashboard)/page.tsx`,        // /admin adalah index grup
    `app/dashboard/(dashboard)/${clean.replace(/^dashboard\//, '')}/page.tsx`,
  ]
  // /dashboard/overview juga hidup di app/dashboard/overview (tanpa route group).
  candidates.push(`app/dashboard/${clean.replace(/^dashboard\//, '')}/page.tsx`)
  candidates.push(`app/admin/${clean.replace(/^admin\//, '')}/page.tsx`)
  return candidates.some((p) => existsSync(new URL(p, ROOT)))
}

test('setiap tautan sidebar menunjuk halaman yang benar-benar ada', () => {
  const missing: string[] = []
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (!pageExists(item.href)) missing.push(`${group.title} > ${item.name} (${item.href})`)
    }
  }
  assert.deepEqual(missing, [], `Menu tanpa halaman:\n${missing.join('\n')}`)
})

test('tidak ada dua menu yang menuju halaman sama', () => {
  const seen = new Map<string, string>()
  const dupes: string[] = []
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const prev = seen.get(item.href)
      if (prev) dupes.push(`${item.href}: "${prev}" dan "${item.name}"`)
      else seen.set(item.href, item.name)
    }
  }
  assert.deepEqual(dupes, [], `Menu ganda:\n${dupes.join('\n')}`)
})

test('setiap menu punya kunci ikon', () => {
  const missing: string[] = []
  for (const group of NAV_GROUPS) {
    for (const item of group.items) if (!item.icon) missing.push(`${item.name} (${item.href})`)
  }
  assert.deepEqual(missing, [], `Menu tanpa ikon:\n${missing.join('\n')}`)
})

test('tidak ada menu untuk fitur yang tidak boleh dilihat perannya', () => {
  // navForRole menyaring lewat can(). Pastikan setiap entri memang bisa diberikan
  // ke minimal satu peran, kalau tidak menu itu mati untuk semua orang.
  const dead: string[] = []
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const visible = ROLES.some((r) => can(r, item.feature as Feature, item.level))
      if (!visible) dead.push(`${item.name} (${item.href}) — ${item.feature}/${item.level}`)
    }
  }
  assert.deepEqual(dead, [], `Menu tidak terlihat oleh peran mana pun:\n${dead.join('\n')}`)
})

test('URL pelanggan yang sudah dibagikan tetap ada', () => {
  for (const p of ['app/m/[token]/page.tsx', 'app/order/[token]/page.tsx', 'app/queue/page.tsx', 'app/pesan/page.tsx']) {
    assert.ok(existsSync(new URL(p, ROOT)), `${p} hilang — URL ini sudah dicetak/dibagikan`)
  }
})

test('webhook Xendit tidak berubah', () => {
  for (const p of ['app/api/xendit/webhook/route.ts', 'app/api/xendit/qr-webhook/route.ts']) {
    assert.ok(existsSync(new URL(p, ROOT)), `${p} hilang — Xendit akan berhenti mengirim event`)
  }
})

test('halaman meja lama hanya redirect, tidak menduplikasi', () => {
  const src = readFileSync(new URL('app/admin/(dashboard)/tables/page.tsx', ROOT), 'utf8')
  assert.match(src, /redirect\('\/dashboard\/tables'\)/)
  assert.ok(!src.includes('toggleTableStatus'), 'halaman lama masih memuat logika tulis')
})

test('setiap status di tipe Order punya label Indonesia', () => {
  const statuses = [
    'pending', 'menunggu_bayar_tunai', 'scheduled', 'paid', 'accepted',
    'preparing', 'ready', 'completed', 'cancelled', 'expired', 'tidak_diambil',
  ]
  const missing = statuses.filter((s) => !ORDER_STATUS_LABEL[s as keyof typeof ORDER_STATUS_LABEL])
  assert.deepEqual(missing, [], `Status tanpa label: ${missing.join(', ')}`)
})

test('label status tidak kembali hardcoded di komponen', () => {
  const files = [
    'components/customer/active-order-banner.tsx',
    'components/customer/order-status-client.tsx',
    'app/dashboard/kitchen/page.tsx',
  ]
  const offenders: string[] = []
  for (const f of files) {
    const src = readFileSync(new URL(f, ROOT), 'utf8')
    for (const bad of [/'Diproses'/, /'Siap diambil'/, /preparing: 'Diproses'/, /STATUS_LABEL: Record<string, string> = \{/]) {
      if (bad.test(src)) offenders.push(`${f} cocok dengan ${bad}`)
    }
  }
  assert.deepEqual(offenders, [], `Label masih ditulis langsung:\n${offenders.join('\n')}`)
})

test('setiap status pembayaran punya label', () => {
  for (const s of ['pending', 'paid', 'failed', 'expired', 'amount_mismatch', 'refund_pending']) {
    assert.ok(PAYMENT_STATUS_LABEL[s], `Status pembayaran ${s} tanpa label`)
  }
})

test('label tidak pernah kosong dan tone valid', () => {
  for (const s of Object.keys(ORDER_STATUS_LABEL)) {
    const style = orderStatusStyle(s)
    assert.equal(style.label, orderStatusLabel(s))
    assert.ok(style.label.length > 0)
    assert.ok(style.className.length > 0)
    assert.ok(['neutral', 'info', 'warning', 'brand', 'success', 'danger'].includes(style.tone))
  }
})

test('status tak dikenal tidak membuat UI kosong', () => {
  assert.equal(orderStatusLabel('entah_apa'), 'entah_apa')
  assert.equal(orderStatusLabel(null), '—')
})

test('pembatalan pesanan berbayar tidak termasuk transisi biasa', () => {
  for (const s of CANCELLABLE_PAID) {
    assert.ok(!VALID_TRANSITIONS[s]?.includes('cancelled'),
      `${s} masih bisa dibatalkan lewat jalur biasa — harus lewat Void`)
  }
  for (const s of CANCELLABLE_UNPAID) {
    assert.ok(canTransition(s, 'cancelled'), `${s} seharusnya bisa dibatalkan`)
  }
})

test('transisi yang tidak masuk akal ditolak', () => {
  assert.ok(!canTransition('completed', 'preparing'))
  assert.ok(!canTransition('cancelled', 'ready'))
  assert.ok(!canTransition('expired', 'paid'))
  assert.ok(canTransition('preparing', 'ready'))
  assert.ok(canTransition('ready', 'completed'))
})
