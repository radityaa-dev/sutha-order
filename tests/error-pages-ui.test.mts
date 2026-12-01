import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)

function read(rel: string): string {
  return readFileSync(new URL(rel, ROOT), 'utf8')
}

const ERROR = 'app/error.tsx'
const NOT_FOUND = 'app/not-found.tsx'

test('halaman error memakai token, bukan palet mentah', () => {
  const BANNED = [/\btext-neutral-\d{3}\b/, /\btext-(red|gray|zinc)-\d{3}\b/, /\btext-\[#[0-9A-Fa-f]{3,8}\]/]
  for (const file of [ERROR, NOT_FOUND]) {
    const src = read(file)
    for (const re of BANNED) {
      assert.ok(!re.test(src), `${file} masih memakai ${re}`)
    }
    assert.ok(!/text-muted-foreground/.test(src), `${file} masih memakai text-muted-foreground`)
  }
})

test('halaman error memakai tipografi peran, bukan text-4xl lepas', () => {
  for (const file of [ERROR, NOT_FOUND]) {
    const src = read(file)
    assert.ok(!/font-bold mb-4/.test(src), `${file} masih memakai gaya lama`)
    assert.ok(/type-display/.test(src), `${file} tidak memakai type-display`)
  }
})

test('tidak ada <button> yang membungkus <a> di halaman error', () => {
  const src = read(NOT_FOUND)
  // Button harus me-render Link lewat prop render, bukan membungkusnya.
  assert.ok(/render=\{<Link/.test(src), 'not-found membungkus Link di dalam Button')
  assert.ok(!/<Button>\s*<Link/.test(src), 'masih ada Button membungkus Link (nested interaktif)')
})

test('halaman error menampilkan digest untuk pelaporan', () => {
  const src = read(ERROR)
  assert.ok(/error\.digest/.test(src), 'digest tidak ditampilkan')
})

test('tombol di halaman error minimal 44px', () => {
  for (const file of [ERROR, NOT_FOUND]) {
    const src = read(file)
    assert.ok(/size="lg"/.test(src), `${file}: tombol tidak memakai size="lg"`)
  }
})
