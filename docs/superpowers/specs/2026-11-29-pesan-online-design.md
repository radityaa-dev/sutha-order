# Pesan Online (Remote Pickup) — Design

**Date:** 2026-11-29
**Status:** approved by user ("yaa lanjut") after findings + one open question

## Intent

Pelanggan memesan dari jauh lalu mengambil di counter. Pembayaran wajib online (Xendit
invoice) di muka; pesanan baru masuk antrean dapur setelah lunas. Alur meja (QR),
kasir POS, dan dapur yang sudah ada tetap berjalan seperti sekarang — semua perubahan
di permukaan itu bersifat aditif (badge, kolom, filter, halaman baru).

## Goals

- Halaman publik `/pesan` tanpa token meja, memakai menu yang sama.
- Checkout: nama, WA (validasi Indonesia), ambil "Secepatnya" atau "Jadwalkan",
  kebijakan singkat, centang persetujuan.
- Pesanan `channel='remote'`, tanpa `table_id`, dengan `pickup_code` 4 digit.
- Terjadwal: lunas → `scheduled`, cron memindahkan ke antrean pada `release_at`.
- Kasir bisa cari & serahkan dengan verifikasi kode ambil.
- Pesanan siap yang tidak diambil → `tidak_diambil` (cron), tanpa refund otomatis.
- Admin bisa atur jam buka, kapasitas, estimasi, batas tahan, dan toggle pesan online.
- Laporan bisa difilter per channel.

## Non-goals

- Tidak mengubah alur open bill / tunai / POS kasir.
- Tidak mengubah alur QR meja (`create_qr_order` tidak disentuh).
- Tidak ada refund otomatis; refund tetap `payments.status='refund_pending'` + proses admin.
- Tidak ada pengiriman (delivery), tidak ada pembayaran tunai untuk remote.

## Anti-goals

- Pesanan remote yang masuk dapur sebelum lunas.
- Nomor WA atau nama pelanggan tampil di layar/endpoint publik (`/queue`, `/api/orders/[token]`).
- Rate limit in-memory untuk endpoint publik baru.

## Decisions (with reasons)

1. **`channel` baru, `order_source` tetap dipakai.** `orders.channel ∈ ('table_qr','remote','pos')`
   di-backfill dari `order_source`. `order_source` juga diperluas ke `'remote'` karena
   RPC dan cron yang ada memfilternya. Dua kolom dijaga sinkron oleh RPC.
2. **`serving_method` tetap `'ambil_sendiri'`** untuk remote. Tidak menambah nilai enum,
   jadi kitchen/struk/queue yang sudah ada tidak perlu tahu nilai baru. Badge "PICKUP"
   berasal dari `channel='remote'`.
3. **Status baru** `scheduled` dan `tidak_diambil` ditambahkan ke `orders_order_status_check`
   dan union TS. Urutan dapur tidak berubah: `paid → preparing → ready → completed`.
4. **Estimasi "Secepatnya"** = `prep_estimate_minutes + 2 × jumlah_order_aktif`, dibatasi 90.
   Konstanta `LOAD_MINUTES_PER_ORDER = 2` di `lib/remote/schedule.ts` — satu sumber, juga
   dipakai halaman checkout.5. **Rate limit bersama** = tabel `rate_limits` + RPC `consume_rate_limit` (atomik),
   dipanggil dari `lib/rate-limit-db.ts`. Gagal RPC → fail-open + log (jangan matikan checkout
   kalau migration belum jalan).
6. **Turnstile env-gated**: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`.
   Secret kosong → verifikasi dilewati (dev). Terisi → wajib dan diverifikasi server.
7. **Cart terpisah** dengan factory `createCartStore(key)` di `lib/store.ts`;
   `useCartStore` (key `sutha-cart`, perilaku identik) dan `useRemoteCartStore`
   (key `sutha-cart-remote`). Keranjang meja dan remote tidak saling bocor.
8. **`release_at = scheduled_for - 20 menit`** sesuai spec. Dapur mulai 20 menit sebelum
   jam ambil; antrean diurutkan berdasarkan `scheduled_for` untuk order remote.
9. **Pembatalan pelanggan** diizinkan saat `pending`, `scheduled`, `accepted`
   (belum `preparing`). Bila sudah lunas → payment jadi `refund_pending` + log.
10. **WA hanya untuk kasir & admin.** `/api/admin/orders` menyembunyikan `customer_phone`
    (dan menyisakan `customer_phone_masked`) untuk role lain. `/api/orders/[token]` tidak
    pernah memilih `customer_phone`.

## Constraints

- Next.js 16 App Router, React 19, Supabase (service role di server), Xendit invoice.
- Zona waktu toko: `Asia/Jakarta`.
- Migration dijalankan manual oleh user; file harus idempoten.
- RPC: `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ... FROM public, anon, authenticated`,
  `GRANT EXECUTE ... TO service_role`.
- Semua nominal dihitung server; klien tidak pernah mengirim harga.

## Surface map

| Surface | Change |
|---|---|
| `app/pesan/page.tsx` | baru — halaman publik, status buka/tutup, menu |
| `components/customer/remote-cart-sheet.tsx` | baru — checkout remote |
| `components/customer/cart-lines.tsx` | baru — daftar baris keranjang dipakai dua sheet |
| `app/api/orders/remote/route.ts` | baru — rate limit + Turnstile + RPC |
| `app/api/orders/[token]/pay/route.ts` | remote tidak butuh meja aktif |
| `app/api/orders/[token]/route.ts` | + `channel`, `scheduled_for`, `release_at`, `pickup_code` |
| `app/api/orders/[token]/cancel/route.ts` | baru |
| `app/order/[token]/page.tsx`, `components/customer/order-status-client.tsx` | tampilkan kode ambil, jadwal, tombol batal, kembali ke `/pesan` |
| `app/dashboard/kitchen/page.tsx` | badge PICKUP + jam target + urutan |
| `app/queue/page.tsx` | hanya nomor pendek, sertakan remote |
| `app/admin/(dashboard)/orders/page.tsx`, `app/api/admin/orders/route.ts` | kolom channel, filter, cari, Serahkan |
| `app/dashboard/(dashboard)/settings/*` | baru — pengaturan pesan online |
| `app/dashboard/(dashboard)/reports/*` | filter channel |
| `supabase/migrations/021_remote_pickup.sql` | baru |

## What is left to the builder

- Susunan visual halaman `/pesan` dan dialog Serahkan mengikuti token di `globals.css`
  dan `docs/design-brief.md` (target sentuh ≥ 44 px, radius 8/14, tanpa shadow berlapis).
- Kalimat kebijakan di checkout dan teks status mengikuti nada bahasa Indonesia yang sudah
  dipakai komponen pelanggan.
