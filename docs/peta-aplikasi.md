# Peta Aplikasi Sutha Corner

Rujukan tunggal untuk route, peran, dan tempat mengerjakan tiap tugas.
Istilah ada di [glosarium.md](./glosarium.md); label di `lib/labels.ts`.

Aplikasi fokus pada **penjualan POS**. Fitur keuangan (pengeluaran, laba, arus kas),
laporan keuangan, metrik bisnis, reservasi, dan denah meja sudah dihapus dari UI.
Skema database-nya dipertahankan dan ditandai DEPRECATED di migration `025`.

## Route final per peran

`✅` = boleh penuh (mengubah), `👁` = hanya melihat, `—` = tidak boleh.

| Route | admin | kasir | dapur | stakeholder | Tujuan |
|---|---|---|---|---|---|
| `/` | ✅ | ✅ | ✅ | ✅ | Redirect ke beranda sesuai peran |
| `/login` | publik | publik | publik | publik | Login staf |
| `/dashboard/overview` | ✅ | — | — | — | Beranda admin: perlu tindakan, Top 5, pintasan |
| `/dashboard/history` | ✅ | 👁 | — | 👁 | Riwayat Penjualan (kasir: transaksi buatannya) |
| `/dashboard/top-menu` | 👁 | — | — | 👁 | Menu Terlaris per kategori |
| `/dashboard/pos` | — | ✅ | — | — | Kasir POS |
| `/dashboard/shifts` | — | ✅ | — | — | Shift kasir sendiri |
| `/dashboard/monitor` | 👁 | — | — | — | Monitor kasir aktif |
| `/dashboard/shifts/history` | 👁 | — | — | — | Riwayat shift |
| `/admin/orders` | 👁 | ✅ | 👁 | — | Daftar order masuk |
| `/dashboard/kitchen` | 👁 | 👁 | ✅ | — | Layar dapur |
| `/dashboard/tables` | ✅ | 👁 | — | — | Meja & tagihan |
| `/admin/menus` | ✅ | — | — | — | Menu |
| `/admin/categories` | ✅ | — | — | — | Kategori |
| `/admin/modifiers` | ✅ | — | — | — | Add-on |
| `/dashboard/bundles` | ✅ | — | — | — | Paket bundle |
| `/dashboard/users` | ✅ | — | — | — | Staf + PIN |
| `/dashboard/settings` | ✅ | — | — | — | Pengaturan pesan online |
| `/dashboard/logs` | ✅ | — | — | — | Log aktivitas & void |
| `/m/[token]` | publik | | | | Menu QR meja (**URL tetap**) |
| `/order/[token]` | publik | | | | Status pesanan (**URL tetap**) |
| `/queue` | publik | | | | Layar antrean (**URL tetap**) |
| `/pesan` | publik | | | | Pesan online (**URL tetap**) |

Sumber kebenaran peran: `lib/permissions.ts` (`PERMISSIONS`). Middleware menurunkan
aturan aksesnya dari sana, jadi tabel ini dan sidebar tidak bisa menyimpang.
Stakeholder hanya melihat grup **Penjualan** (Riwayat dan Menu Terlaris).

## Tugas dan tempatnya

| Tugas | Tempat | Catatan |
|---|---|---|
| Buat pesanan pelanggan (meja) | `/m/[token]` | QR tercetak |
| Buat pesanan pelanggan (online) | `/pesan` | Ambil di counter |
| Buat transaksi kasir | `/dashboard/pos` | Satu-satunya jalur POS |
| Ubah status pesanan | `/dashboard/kitchen` (dapur) atau `/admin/orders` | Aturan: `lib/orders/transitions.ts` |
| Batalkan pesanan belum bayar | `/admin/orders` → Batalkan Pesanan | Wajib alasan, tercatat |
| Void pesanan sudah bayar | `/dashboard/pos` | Wajib PIN admin, tercatat, refund |
| Serahkan pesanan online | `/admin/orders` → Serahkan | Butuh kode ambil 4 digit |
| Kelola meja + QR | `/dashboard/tables` | Admin katalog |
| Pindah tagihan ke meja lain | `/dashboard/tables` | Kasir |
| Atur ketersediaan menu | `/admin/menus` | Admin |
| Buka/tutup shift | `/dashboard/shifts` | Kasir |
| Cari transaksi, cetak ulang struk | `/dashboard/history` | Admin penuh; kasir transaksi sendiri |
| Lihat menu terlaris | `/dashboard/top-menu` | Admin & stakeholder |
| Log aktivitas & void | `/dashboard/logs` | Admin |
| Pengaturan pesan online | `/dashboard/settings` | Admin |

## Route lama / route yang dihapus

| Route | Perilaku sekarang |
|---|---|
| `/admin/tables` | Redirect ke `/dashboard/tables` |
| `/admin` | 404 (halaman metrik dihapus) |
| `/dashboard/reports` | 404 |
| `/dashboard/expenses` | 404 |
| `/dashboard/reservations` | 404 |

## Endpoint yang dihapus (jangan dihidupkan kembali tanpa alasan)

- `PATCH /api/admin/orders/[id]` — digantikan `POST /api/admin/orders`
- `GET /api/admin/stats` + `lib/admin-stats.ts` — digantikan `getAdminDashboard` (kini juga dihapus)
- `GET /api/dashboard/tables/available` — digantikan `getAvailableTablesPublic`
- `GET /api/pos/catalog` — digantikan `getPosCatalog`
- `GET /m/api/menus` — digantikan `getPublishedMenus`
- `POST /api/orders/[token]/append` — stub 403, open bill lewat RPC

## Yang tidak boleh berubah

- `/m/[token]`, `/order/[token]`, `/queue`, `/pesan`
- `/api/xendit/webhook`, `/api/xendit/qr-webhook`
- Skema database (kolom/tabel tidak dihapus, hanya ditandai di `025_scope_narrowing.sql`)
- RPC split/gabung: fungsi tetap ada, hanya EXECUTE dicabut
