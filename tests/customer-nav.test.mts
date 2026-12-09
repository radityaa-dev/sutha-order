import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// Pelanggan meja yang membuka "Pesanan Saya" lalu menekan tab "Menu"
// harus kembali ke mejanya (/m/<token>), bukan ke pesanan online (/pesan).
// Konteks meja hanya bisa dibawa lewat URL: daftar token meja ada di device,
// bukan di server. Kontrak: token meja ikut di tautan Pesanan Saya.

test('tab Pesanan saya membawa token meja lewat ?meja=', () => {
  const src = read('components/customer/customer-tabbar.tsx')
  assert.match(
    src,
    /historyHref = tableToken \? `\/order\?meja=/,
    'tautan Pesanan Saya tidak membawa token meja — konteks meja hilang di /order'
  )
})

test('halaman /order membaca ?meja dan mengarahkan tab Menu ke meja itu', () => {
  const src = read('app/order/page.tsx')
  assert.match(src, /await searchParams/, '/order tidak membaca searchParams')
  assert.match(
    src,
    /\/m\/\$\{tableToken\}/,
    '/order tidak mengarahkan Menu ke /m/<token> saat ?meja ada'
  )
  assert.match(src, /TABLE_TOKEN_RE\.test/, 'nilai ?meja tidak divalidasi sebelum masuk href')
})

test('tab aktif tidak bergantung pada pathname (query ?meja tidak boleh memecah highlight)', () => {
  const src = read('components/customer/customer-tabbar.tsx')
  assert.ok(
    !src.includes('usePathname'),
    'CustomerTabBar masih memakai pathname; ?meja dan /order/[token] membuat highlight salah'
  )
  assert.match(src, /tab\.key === active/, 'highlight tab tidak memakai prop `active`')
})

// Buka /order langsung (tab lama, reload, bookmark) tidak boleh kehilangan meja.
// Middleware mengingat meja terakhir di cookie dan menambahkan ?meja= bila absen.
test('middleware mengingat meja dari /m/<token> dan mengisi ulang ?meja di /order', () => {
  const src = read('middleware.ts')
  assert.match(src, /const TABLE_COOKIE = 'sutha_meja'/, 'cookie meja belum didefinisikan')
  assert.match(src, /tableTokenFrom\(pathname\)/, '/m/<token> tidak mencatat cookie meja')
  assert.match(
    src,
    /request\.cookies\.get\(TABLE_COOKIE\)/,
    '/order tidak mencoba memulihkan meja dari cookie'
  )
  assert.match(
    src,
    /url\.searchParams\.set\('meja', remembered\)/,
    '/order tidak menambahkan ?meja= dari cookie'
  )
  // Mode online yang dipilih sadar harus melupakan meja lama.
  assert.match(src, /cookies\.delete\(TABLE_COOKIE\)/, 'cookie meja tidak dibersihkan di /pesan')
})