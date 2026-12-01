import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)

function read(rel: string): string {
  return readFileSync(new URL(rel, ROOT), 'utf8')
}

const KITCHEN = 'app/dashboard/kitchen/page.tsx'
const QUEUE = 'app/queue/page.tsx'

test('layar dapur memakai teks besar untuk dibaca dari jarak jauh', () => {
  const src = read(KITCHEN)
  // Nomor pesanan: elemen paling penting dari jarak 2 meter.
  assert.ok(/text-\[40px\]/.test(src), 'nomor pesanan di dapur mengecil')
  // Nama pelanggan dan item minimal 18-20px.
  const sizes = [...src.matchAll(/text-\[(\d+)px\]/g)].map((m) => Number(m[1]))
  const min = Math.min(...sizes)
  assert.ok(min >= 14, `ada teks ${min}px di layar dapur, terlalu kecil untuk jarak jauh`)
})

test('penanda terlambat jelas tetapi tidak berkedip', () => {
  const src = read(KITCHEN)
  assert.ok(/TERLAMBAT/.test(src), 'penanda terlambat hilang')
  // Aturan konteks: jelas, tetapi tidak berkedip.
  assert.ok(!/animate-pulse/.test(src), 'penanda terlambat memakai animate-pulse (berkedip)')
  assert.ok(!/animate-blink/.test(src), 'penanda terlambat berkedip')
  assert.ok(!/animation:\s*[^;]*infinite/.test(src), 'ada animasi tak berujung di layar dapur')
})

test('tombol dapur memenuhi 44px', () => {
  const src = read(KITCHEN)
  const buttons = src.match(/<Button[\s\S]*?>/g) ?? []
  assert.ok(buttons.length >= 3, 'tombol dapur tidak ditemukan')
  for (const b of buttons) {
    assert.ok(/h-14|size="lg"/.test(b), `tombol dapur terlalu kecil: ${b.slice(0, 70)}`)
  }
})

test('layar antrean memakai angka hero yang besar', () => {
  const src = read(QUEUE)
  assert.ok(/clamp\(72px/.test(src), 'angka antrean tidak lagi memakai clamp besar')
})

test('dapur dan antrean memakai token, bukan palet mentah', () => {
  const BANNED = [/\btext-neutral-\d{3}\b/, /\btext-(red|green|gray|zinc)-\d{3}\b/, /\btext-\[#[0-9A-Fa-f]{3,8}\]/]
  for (const file of [KITCHEN, QUEUE]) {
    const src = read(file)
    for (const re of BANNED) {
      assert.ok(!re.test(src), `${file} masih memakai ${re}`)
    }
  }
})
