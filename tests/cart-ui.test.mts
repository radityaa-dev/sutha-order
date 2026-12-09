import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tableLabel } from '../lib/labels.ts'

const ROOT = new URL('..', import.meta.url)
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')

// Admin mengisi nama meja "Meja 1"; penanda "Meja" tidak boleh ditambah dua kali.
test('tableLabel tidak menggandakan kata Meja', () => {
  assert.equal(tableLabel('Meja 1'), 'Meja 1')
  assert.equal(tableLabel('meja 7'), 'meja 7')
  assert.equal(tableLabel('1'), 'Meja 1')
  assert.equal(tableLabel('VIP'), 'Meja VIP')
  assert.equal(tableLabel('  Meja 2 '), 'Meja 2')
  assert.equal(tableLabel(null), 'Meja')
  assert.equal(tableLabel(''), 'Meja')
})

test('header meja dan halaman status memakai tableLabel, bukan "Meja ${name}"', () => {
  const mode = read('lib/customer/mode-config.ts')
  assert.match(mode, /headerSubLabel: tableLabel\(opts\.tableName\)/)
  assert.ok(!mode.includes('`Meja ${opts.tableName}`'), 'prefix Meja masih ditulis manual')

  const status = read('components/customer/order-status-client.tsx')
  assert.ok(!status.includes('`Meja ${order.tables.name}`'), 'status masih menggandakan Meja')
  assert.match(status, /tableLabel\(order\.tables\.name\)/)
})

// Tab bar bawah tidak boleh menutupi tombol footer sheet keranjang.
test('sheet keranjang berada di atas tab bar bawah', () => {
  const sheet = read('components/customer/checkout-flow.tsx')
  const sheetZ = Number(sheet.match(/fixed inset-0 z-(\d+) flex flex-col/)?.[1])
  const tab = read('components/customer/customer-tabbar.tsx')
  const tabZ = Number(tab.match(/bottom-3 z-(\d+) mx-auto/)?.[1])
  assert.ok(sheetZ > tabZ, `sheet z=${sheetZ} tidak di atas tab bar z=${tabZ}`)
  assert.ok(sheet.includes('Lanjut Checkout'), 'tombol Lanjut Checkout hilang')
})