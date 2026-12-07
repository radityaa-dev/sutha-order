import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fail } from '../lib/fail.ts'

const ROOT = new URL('..', import.meta.url)

test('fail() mengubah PostgrestError (objek biasa) menjadi Error bermessage', () => {
  // Supabase mengembalikan objek biasa. `throw` objek ini kehilangan pesannya
  // di produksi (React #441), jadi harus dibungkus.
  const postgrest = { message: 'Could not find the function public.cancel_customer_order', code: 'PGRST202' }
  const err = (() => {
    try {
      fail(postgrest)
    } catch (e) {
      return e as Error
    }
  })()
  assert.ok(err instanceof Error, 'hasil fail() harus instance Error')
  assert.match(err.message, /cancel_customer_order/)
  assert.equal((err as any).code, 'PGRST202', 'kode Postgres dipertahankan untuk log')
})

test('fail() tidak pernah menghasilkan pesan kosong', () => {
  for (const input of [undefined, null, {}, { message: '' }, 42, 'teks']) {
    try {
      fail(input)
      assert.fail('harus melempar')
    } catch (e) {
      assert.ok(e instanceof Error)
      assert.ok((e as Error).message.length > 0, `pesan kosong untuk ${String(input)}`)
    }
  }
})

test('server action tidak melempar error Supabase mentah', () => {
  // Pola `throw error` dari destructuring `.from()/.rpc()` membuat Next di
  // produksi kehilangan pesan (React #441). Lihat lib/fail.ts.
  const files = [
    'app/dashboard/(dashboard)/tables/actions.ts',
    'app/dashboard/(dashboard)/pos/actions.ts',
    'app/dashboard/(dashboard)/history/actions.ts',
    'app/dashboard/(dashboard)/users/actions.ts',
    'app/admin/(dashboard)/categories/actions.ts',
    'app/admin/(dashboard)/menus/actions.ts',
    'app/admin/(dashboard)/modifiers/actions.ts',
    'app/admin/(dashboard)/tables/actions.ts',
  ]
  const offenders: string[] = []
  for (const f of files) {
    const src = readFileSync(new URL(f, ROOT), 'utf8')
    if (/if \(error\) throw error/.test(src)) offenders.push(f)
  }
  assert.deepEqual(offenders, [], `masih melempar error mentah:\n${offenders.join('\n')}`)
})
