# Laporan Akhir — Penyempitan Lingkup POS

Tanggal: 3 Desember 2026
Cakupan: Fase 2 sesuai `docs/rencana-penyempitan-lingkup.md`, dengan pilihan
**split/gabung = SEMBUNYIKAN**, **bundle = PERTAHANKAN**, **ekspor CSV = ADA**.

## 1. Hasil per kelompok

| ID | Tindakan | File | Hasil |
|---|---|---|---|
| R1 | Pindahkan log audit keluar dari modul laporan | `app/dashboard/(dashboard)/logs/actions.ts` (baru), `logs/page.tsx`, `logs/layout.tsx` | Selesai — `getAuditLogs`/`getVoidLogs` kini di `logs/actions.ts`, fitur `auditLog` |
| R2 | Hapus laporan keuangan | `app/dashboard/(dashboard)/reports/*` | Dihapus — `/dashboard/reports` 404 |
| R3 | Hapus metrik bisnis | `app/admin/(dashboard)/page.tsx`, `dashboard-content.tsx`, `app/admin/actions.ts`, `components/ui/chart.tsx`, `recharts` | Dihapus — `/admin` 404; middleware `/admin` tetap prefix route katalog |
| R4 | Hapus pengeluaran | `app/dashboard/(dashboard)/expenses/*`, `components/admin/expense-form.tsx` | Dihapus — `/dashboard/expenses` 404 |
| R5 | Hapus reservasi | `app/dashboard/(dashboard)/reservations/*`, aksi di `tables/actions.ts` | Dihapus — `/dashboard/reservations` 404 |
| R6 | Matriks izin | `lib/permissions.ts` | `reservations`, `finance` dihapus; `salesHistory`, `topMenu`, `auditLog` ditambah |
| R7 | Beranda per peran | `lib/permissions.ts` | stakeholder → `/dashboard/history`; peran stakeholder dihapus di commit terpisah |
| R8 | Sidebar | `lib/permissions.ts`, `components/admin/sidebar.tsx` | Grup **Penjualan**; "Meja" (bukan denah); entri mati hilang |
| R9 | Middleware | `middleware.ts` | 3 rute mati dihapus; `/dashboard/history`, `/dashboard/top-menu` ditambah |
| R10 | Topbar | `components/admin/topbar.tsx` | Judul mengikuti rute baru |
| R11 | Beranda admin | `app/dashboard/overview/*` | "Perlu Tindakan" + ringkasan Top 5 + pintasan |
| R12 | Meja tanpa denah, tanpa split/gabung | `app/dashboard/(dashboard)/tables/page.tsx`, `tables/actions.ts` | Daftar tabel; pindah meja dipertahankan |
| R13 | Dashboard admin baru | di atas | Tanpa kartu metrik |
| R14 | Migration | `025_scope_narrowing.sql`, `026_order_category_snapshot.sql` | Snapshot kategori, indeks, RPC peringkat, DEPRECATED, REVOKE split/gabung |
| R15 | Riwayat Penjualan | `app/dashboard/(dashboard)/history/*`, `lib/history.ts` | Filter, paginasi, detail, CSV |
| R16 | Menu Terlaris | `app/dashboard/(dashboard)/top-menu/*`, `lib/time.ts` | Top 5 per kategori, periode WIB |
| R17 | Tes | `tests/scope-narrowing.test.mts`, `tests/admin-ui.test.mts` | 18 tes baru, 136/136 lulus |
| R18 | Seed demo | `scripts/seed-demo.sql` | Tanpa expenses/reservations; `category_name` terisi |

## 2. Hasil verifikasi

| Perintah | Hasil |
|---|---|
| `npx tsc --noEmit` | **Gagal** hanya karena 5 file WIP alur pelanggan yang sudah tidak lolos sebelum sesi ini: `app/m/[token]/page.tsx`, `components/customer/cart-lines.tsx`, `remote-cart-button.tsx`, `remote-cart-sheet.tsx`, `remote-menu-browser.tsx` (`useRemoteCartStore` tidak ada di `lib/store.ts`). Tidak ada error di file yang saya sentuh. |
| `npm run build` | **Gagal** dengan 6 error, semuanya `Export useRemoteCartStore doesn't exist` dari file WIP yang sama. Modul yang saya ubah lolos kompilasi. |
| `node --test tests/*.test.mts` | **136 lulus, 0 gagal** |
| `npx tsx scripts/check-permissions.ts` | **PASS**, 0 ketidaksesuaian dari 44 |

> Catatan penting: build penuh harus hijau sebelum rilis. Penyebabnya WIP pelanggan
> (`lib/store.ts` sudah diubah menjadi `createCartStore` tetapi tiga komponen masih
> memanggil `useRemoteCartStore`). Itu pekerjaan yang sedang berjalan di pohon yang
> sama, bukan bagian dari perubahan ini.

## 3. Ditunda

| Item | Alasan |
|---|---|
| Migrasi `025`/`026` dijalankan | Harus manual di SQL editor Supabase, sesuai instruksi |
| Hapus `recharts` dari `node_modules` | `package.json` sudah bersih; `node_modules` menyesuaikan saat install berikutnya |
| Komponen `components/ui/*` yang tak terpakai | Di luar lingkup; audit terpisah |
| Peran stakeholder dihapus total | **Selesai** — lihat `027_remove_stakeholder_role.sql` |
| Validasi 10.000 order pada database uji | Butuh database; tes saat ini mengunci aturan di level query/migrasi |

## 4. Uji manual per peran

**Admin**
1. Login → beranda `/dashboard/overview`: hanya "Perlu Tindakan", ringkasan Top 5, pintasan.
2. Buka `/admin` → 404. Buka `/dashboard/reports` → 404.
3. `/dashboard/history`: atur rentang, filter status/metode/channel, cari nomor, buka Detail, tekan Ekspor CSV.
4. `/dashboard/top-menu`: ganti periode Hari Ini / 7 / 30 / Bulan Ini / Kustom.
5. `/dashboard/tables`: tambah meja, lihat QR, pindah tagihan. Tidak ada tombol Split/Gabung.
6. `/dashboard/logs`: tab Aktivitas dan Void tetap terisi.

**Kasir**
1. Login → `/dashboard/pos`. Buka shift, buat transaksi tunai, terapkan diskon PIN, void satu order.
2. `/dashboard/history`: hanya transaksi buatan sendiri; tombol Ekspor CSV tidak boleh berhasil.
3. `/dashboard/reports`, `/dashboard/expenses`, `/dashboard/reservations` → 404.
4. `/dashboard/monitor`, `/dashboard/shifts/history` → ditolak (beranda kasir).

**Stakeholder**
1. Login → langsung `/dashboard/history`.
2. Sidebar hanya dua menu: Riwayat Penjualan dan Menu Terlaris.
3. Nomor WA di detail tampil tersamarkan (`********1234`).
4. Ekspor CSV ditolak di server.

**Dapur**
1. Login → `/dashboard/kitchen`.
2. `/dashboard/history` dan `/dashboard/top-menu` → ditolak (beranda dapur).

## 5. Langkah setelah persetujuan

1. Jalankan `supabase/migrations/025_scope_narrowing.sql`, lalu `026_order_category_snapshot.sql`.
2. Selesaikan WIP alur pelanggan agar `tsc`/`build` hijau.
3. Uji manual di atas pada database uji dengan `scripts/seed-demo.sql`.
