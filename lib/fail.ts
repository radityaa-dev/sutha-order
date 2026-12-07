/**
 * Ubah kegagalan Supabase/PostgREST menjadi `Error` sungguhan.
 *
 * Supabase mengembalikan `PostgrestError` — objek biasa, bukan instance `Error`.
 * Kalau objek itu di-`throw`, Next tidak bisa membaca `.message` dan di
 * produksi seluruh pesannya hilang (React error #441: "An error occurred in
 * the Server Components render but no message was provided").
 *
 * Jadi jangan pernah `throw error` langsung; pakai `fail()`, atau lebih baik
 * kembalikan hasilnya sebagai nilai (server action yang bisa gagal secara
 * wajar sebaiknya mengembalikan `{ error }`, bukan melempar).
 */
export function fail(error: unknown, context?: string): never {
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as any)?.message === 'string' && (error as any).message
        ? (error as any).message
        : typeof error === 'string'
          ? error
          : 'Terjadi kesalahan pada server.'

  const err = new Error(context ? `${context}: ${message}` : message)
  // Pertahankan kode Postgres untuk log, tanpa membocorkannya ke klien.
  const code = (error as any)?.code
  if (code) (err as any).code = code
  throw err
}
