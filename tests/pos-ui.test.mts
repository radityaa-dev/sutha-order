import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)

function read(rel: string): string {
  return readFileSync(new URL(rel, ROOT), 'utf8')
}

/** Ekstrak semua className dan className={cn(...)} sebagai teks mentah. */
function classBlobs(src: string): string[] {
  const out: string[] = []
  const re = /className=(?:"([^"]*)"|\{([\s\S]*?)\}\s*>)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) out.push(m[1] ?? m[2] ?? '')
  return out
}

// Token yang wajib dipakai alih-alih palet mentah.
const BANNED = [
  /\btext-neutral-\d{3}\b/,
  /\btext-(red|green|blue|yellow|gray|zinc|slate)-\d{3}\b/,
  /\bbg-(red|green|blue|yellow|gray|zinc|slate)-\d{2,3}\b/,
  /\btext-\[#[0-9A-Fa-f]{3,8}\]/,
  /\bborder-\[#/,
]

const POS_FILES = [
  'app/dashboard/(dashboard)/pos/page.tsx',
  'components/admin/pos-cart.tsx',
  'components/admin/pos-item-dialog.tsx',
  'components/admin/pos-open-bills.tsx',
]

test('POS memakai token warna, bukan palet mentah', () => {
  for (const file of POS_FILES) {
    const blobs = classBlobs(read(file))
    for (const blob of blobs) {
      for (const re of BANNED) {
        assert.ok(!re.test(blob), `${file} masih memakai ${re} di: ${blob.slice(0, 80)}`)
      }
    }
  }
})

test('tidak ada tombol POS di bawah 44px', () => {
  // Ukuran literal yang terlalu kecil untuk layar sentuh kasir.
  const SMALL = /(?:^|\s)(?:h|w)-(?:6|7|8|9|10)(?:\s|$)/
  for (const file of POS_FILES) {
    const src = read(file)
    // Hanya periksa elemen yang bisa diklik.
    const clickable = src.match(/<button[\s\S]*?>/g) ?? []
    for (const tag of clickable) {
      const cls = tag.match(/className=(?:"([^"]*)")/)
      if (!cls) continue
      assert.ok(!SMALL.test(cls[1]), `${file}: tombol terlalu kecil: ${cls[1].slice(0, 80)}`)
    }
  }
})

test('aksi bayar di POS lebih besar dari aksi sekunder', () => {
  const src = read('components/admin/pos-cart.tsx')
  const label = 'Bayar sekarang'
  const at = src.indexOf(label)
  assert.ok(at > 0, 'label tombol Bayar sekarang tidak ditemukan')
  const pay = src.slice(src.lastIndexOf('<Button', at), at)
  assert.ok(/h-14/.test(pay), 'tombol Bayar sekarang tidak memakai h-14')
  assert.ok(/font-bold/.test(pay), 'tombol Bayar sekarang tidak lebih tegas dari yang lain')
})

test('pilihan metode bayar memberi status lewat aria-pressed', () => {
  const src = read('components/admin/pos-cart.tsx')
  const block = src.slice(src.indexOf("['cash', 'Tunai']"), src.indexOf('{method === \'cash\''))
  assert.ok(/aria-pressed/.test(block), 'tombol metode bayar tidak punya aria-pressed')
  assert.ok(/min-h-\[44px\]/.test(block), 'tombol metode bayar di bawah 44px')
})

test('tidak ada em dash pada teks yang tampil di POS', () => {
  for (const file of POS_FILES) {
    const src = read(file)
    // Abaikan baris komentar.
    const lines = src.split('\n').filter((l) => !l.trim().startsWith('//'))
    for (const line of lines) {
      if (!line.includes('—')) continue
      assert.ok(
        !/>[^<]*—[^<]*</.test(line),
        `${file} memuat em dash pada teks tampil: ${line.trim().slice(0, 80)}`
      )
    }
  }
})
