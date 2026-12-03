import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)

function read(rel: string): string {
  return readFileSync(new URL(rel, ROOT), 'utf8')
}

// Halaman admin/stakeholder. Butuh login, jadi diaudit dari sumbernya.
const ADMIN_FILES = [
  'app/dashboard/overview/page.tsx',
  'app/dashboard/overview/needs-attention.tsx',
  'app/dashboard/overview/shortcuts.tsx',
  'app/dashboard/overview/top-menu-summary.tsx',
  'app/admin/(dashboard)/menus/page.tsx',
  'app/admin/(dashboard)/categories/page.tsx',
  'app/admin/(dashboard)/orders/page.tsx',
  'app/admin/(dashboard)/modifiers/page.tsx',
  'app/dashboard/(dashboard)/history/page.tsx',
  'app/dashboard/(dashboard)/top-menu/page.tsx',
  'app/dashboard/(dashboard)/logs/page.tsx',
  'app/dashboard/(dashboard)/users/page.tsx',
  'app/dashboard/(dashboard)/settings/page.tsx',
  'app/dashboard/(dashboard)/bundles/page.tsx',
  'app/dashboard/(dashboard)/shifts/page.tsx',
]

test('halaman admin tidak memakai palet mentah', () => {
  const BANNED = [
    /\btext-neutral-\d{3}\b/,
    /\btext-(red|green|gray|zinc|slate)-\d{3}\b/,
    /\btext-\[#[0-9A-Fa-f]{3,8}\]/,
    /\bborder-\[#/,
  ]
  for (const file of ADMIN_FILES) {
    const src = read(file)
    for (const re of BANNED) {
      assert.ok(!re.test(src), `${file} masih memakai ${re}`)
    }
  }
})

test('halaman admin tidak memakai text-muted-foreground warisan shadcn', () => {
  // Konteks admin "tenang": teks harus dari token ink, bukan token generik
  // yang tidak ikut diaudit kontrasnya.
  for (const file of ADMIN_FILES) {
    const src = read(file)
    assert.ok(!/text-muted-foreground/.test(src), `${file} masih memakai text-muted-foreground`)
  }
})

test('tidak ada teks di bawah 12px pada halaman admin', () => {
  for (const file of ADMIN_FILES) {
    const src = read(file)
    const sizes = [...src.matchAll(/text-\[(\d+)px\]/g)].map((m) => Number(m[1]))
    if (sizes.length === 0) continue
    assert.ok(Math.min(...sizes) >= 12, `${file}: ada teks ${Math.min(...sizes)}px`)
  }
})

test('tidak ada text-xs tersisa di halaman admin', () => {
  for (const file of ADMIN_FILES) {
    const src = read(file)
    assert.ok(!/text-xs/.test(src), `${file} masih memakai text-xs (10-11px)`)
  }
})

test('radius memakai token, bukan rounded-sm literal', () => {
  for (const file of ADMIN_FILES) {
    const src = read(file)
    assert.ok(!/rounded-sm/.test(src), `${file} masih memakai rounded-sm`)
  }
})

test('penanda slide login punya area klik 44px', () => {
  const src = read('components/admin/login-showcase.tsx')
  assert.ok(/after:h-11/.test(src), 'penanda slide login tidak diperluas ke 44px')
})
