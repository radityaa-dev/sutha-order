import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { XenditError } from '../lib/xendit.ts'

const ROOT = new URL('..', import.meta.url)

function read(rel: string): string {
  return readFileSync(new URL(rel, ROOT), 'utf8')
}

test('XenditError membawa pesan publik terpisah dari detail', () => {
  const err = new XenditError('Pembayaran gagal diproses.', { secret: 'raw-provider-body' })
  assert.equal(err.publicMessage, 'Pembayaran gagal diproses.')
  assert.equal(err.name, 'XenditError')
  assert.equal(err.message, 'Pembayaran gagal diproses.')
  // Detail mentah tetap tersimpan untuk log, tapi tidak dipakai sebagai pesan.
  assert.ok(err.detail)
})

test('route bayar tidak mengirim err.message mentah ke klien', () => {
  const src = read('app/api/orders/[token]/pay/route.ts')
  // Kebocoran yang dilarang: `err.message` langsung sebagai respons.
  assert.ok(!/error:\s*(err|e)\.message/.test(src), 'route bayar masih mengirim err.message mentah')
  assert.ok(/instanceof XenditError/.test(src), 'route bayar tidak memakai XenditError')
  assert.ok(/Gagal membuat pembayaran/.test(src), 'tidak ada fallback generik')
})

test('route cek pembayaran tidak mengirim err.message mentah', () => {
  const src = read('app/api/orders/[token]/check/route.ts')
  assert.ok(!/error:\s*err\.message/.test(src), 'route check masih membocorkan err.message')
})

test('webhook invoice tidak dikenal dijawab 404, bukan 500', () => {
  const sync = read('lib/payments/syncPayment.ts')
  assert.ok(/return 'not_found'/.test(sync), 'payment tak dikenal masih di-throw (500 ke Xendit)')
  const hook = read('app/api/xendit/webhook/route.ts')
  assert.ok(/result === 'not_found'/.test(hook) && /status: 404/.test(hook), 'webhook tidak menjawab 404 untuk invoice tak dikenal')
})

// Temuan security review: 404 untuk invoice yang BARU dibuat dapat menekan
// callback sah di jendela createInvoice -> insert(payments). Invoice muda
// harus tetap retryable (5xx), bukan final.
test('payment yang belum terlihat di jendela balapan tetap retryable', () => {
  const sync = read('lib/payments/syncPayment.ts')
  assert.ok(/SYNC_RACE_WINDOW_MS/.test(sync), 'jendela balapan tidak didefinisikan')
  const notFoundBlock = sync.split("if (!payment) {")[1]?.split('// Validasi amount')[0] ?? ''
  assert.match(notFoundBlock, /SYNC_RACE_WINDOW_MS\)/, 'invoice muda tidak dibedakan dari invoice asing')
  assert.match(notFoundBlock, /throw new Error\('Payment record not visible yet'\)/, 'invoice muda harus melempar (500/retry), bukan 404 final')
})

test('parseXenditError tidak pernah mengembalikan teks mentah provider', () => {
  const src = read('lib/xendit.ts')
  // Pastikan fallback bukan `msg ||` yang meneruskan pesan provider.
  assert.ok(!/return msg \|\|/.test(src), 'fallback masih meneruskan pesan provider')
  assert.ok(/return 'Pembayaran gagal diproses/.test(src), 'tidak ada fallback tetap')
})

test('semua cabang parseXenditError mengembalikan kalimat tetap', () => {
  const src = read('lib/xendit.ts')
  const start = src.indexOf('function parseXenditError')
  const end = src.indexOf('\n}', start)
  const body = src.slice(start, end)
  const returns = body.match(/return [^\n]+/g) ?? []
  assert.ok(returns.length >= 4, 'jumlah cabang lebih sedikit dari dugaan')
  for (const r of returns) {
    assert.ok(/return '[^']+'/.test(r), `cabang ini bukan kalimat tetap: ${r.trim()}`)
  }
})
