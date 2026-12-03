# Glosarium Sutha Corner

Dokumen ini adalah rujukan resmi istilah yang dipakai di aplikasi, dokumen SRS, dan
percakapan tim. Semua label di UI bersumber dari `lib/labels.ts` — jangan menulis
label langsung di komponen.

## Status pesanan (`orders.order_status`)

| Nilai database | Label UI | Arti |
|---|---|---|
| `pending` | Menunggu pembayaran | Pesanan dibuat, belum ada uang masuk |
| `menunggu_bayar_tunai` | Menunggu bayar di kasir | Pelanggan memilih tunai, menunggu kasir menerima |
| `scheduled` | Menunggu jadwal | Pesanan online terjadwal, belum masuk dapur |
| `paid` | Dibayar | Uang masuk, belum mulai dikerjakan |
| `accepted` | Diterima dapur | Sudah masuk antrean dapur |
| `preparing` | Sedang dibuat | Dapur sedang mengerjakan |
| `ready` | Siap diambil | Menunggu pelanggan/kasir mengambil |
| `completed` | Selesai | Sudah diserahkan |
| `cancelled` | Dibatalkan | Dibatalkan (lihat Batalkan vs Void) |
| `expired` | Kedaluwarsa | Tidak dibayar melewati batas waktu |
| `tidak_diambil` | Tidak diambil | Siap, tetapi lewat batas tahan |

## Status pembayaran

`orders.payment_status` dan `payments.status`:

| Nilai | Label UI |
|---|---|
| `pending` | Belum dibayar |
| `paid` | Lunas |
| `failed` | Gagal |
| `expired` | Kedaluwarsa |
| `amount_mismatch` | Nominal tidak cocok |
| `refund_pending` | Menunggu refund |

## Konsep yang mirip — batas tegas

| Istilah | Kapan | Siapa | PIN? | Tercatat di |
|---|---|---|---|---|
| **Batalkan** | Pesanan belum dibayar atau belum masuk dapur | Kasir, pelanggan (online) | Tidak | `activity_logs` |
| **Void** | Pesanan sudah dibayar atau sudah diproses dapur | Kasir mengajukan, admin menyetujui | **Ya** | `void_logs` + `activity_logs` |
| **Refund** | Uang dikembalikan setelah Void atau pembayaran terlambat | Sistem menandai, admin memproses | Tidak | `activity_logs` |
| **Open Bill** | Tagihan dibuka kasir, dilunasi belakangan. **Khusus POS** | Kasir | Tidak | `orders.open_bill_status` |
| **Bayar di Kasir** | Pelanggan QR memilih tunai; pesanan menunggu kasir | Pelanggan | Tidak | `orders.payment_mode` |
| **Order Masuk** | Halaman *memantau* semua pesanan (`/admin/orders`) | Semua peran (view) | – | – |
| **Kasir POS** | Halaman *membuat* transaksi (`/dashboard/pos`) | Kasir | – | – |
| **Layar Dapur** | Antrean kerja staf, ada tombol ubah status (`/dashboard/kitchen`) | Dapur (full), lain (view) | – | – |
| **Layar Antrean** | `/queue`: nomor siap diambil untuk pelanggan, tanpa data pribadi | Publik | – | – |

## Aturan penulisan label

1. Bahasa Indonesia, kecuali istilah teknis yang sudah lazim: POS, QRIS, QR.
2. Status pesanan memakai huruf kecil di tengah kalimat, huruf kapital di awal badge.
3. Jangan memakai "Dibayar" untuk status pesanan — gunakan "Lunas" untuk pembayaran
   dan "Dibayar" hanya untuk `order_status='paid'`.
4. Tombol yang menutup dialog berbunyi **Tutup**, bukan "Batal" — kata "Batal"
   dicadangkan untuk pembatalan pesanan.

## Peta layar

| Layar | URL | Peran |
|---|---|---|
| Beranda admin | `/dashboard/overview` | admin |
| Riwayat Penjualan | `/dashboard/history` | admin penuh, kasir (transaksi sendiri), stakeholder (baca) |
| Menu Terlaris | `/dashboard/top-menu` | admin, stakeholder |
| Kasir POS | `/dashboard/pos` | kasir |
| Order masuk | `/admin/orders` | admin, kasir, dapur |
| Layar dapur | `/dashboard/kitchen` | dapur (ubah), admin & kasir (lihat) |
| Meja & tagihan | `/dashboard/tables` | admin, kasir |
| Layar antrean | `/queue` | publik |
| Pesan online | `/pesan` | publik |
