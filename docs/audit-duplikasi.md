# Audit Duplikasi & Konsistensi Sutha Corner

Tanggal: 2026-12-01
Cakupan: seluruh `app/`, `components/`, `lib/`, dan `supabase/migrations/`.
Status: **FASE 1 — audit saja. Tidak ada file kode yang diubah.**

> **Catatan 2026-12-03.** Sebagian temuan di bawah sudah tidak berlaku setelah
> penyempitan lingkup (lihat `rencana-penyempitan-lingkup.md`): laporan,
> pengeluaran, metrik bisnis, reservasi, dan denah meja dihapus; R5 dan R16
> selesai lewat penghapusan. Tabel di bawah dipertahankan sebagai catatan
> historis, bukan daftar tugas aktif.

Metode: pembacaan langsung setiap halaman/route/aksi, pencarian pemanggil untuk
setiap komponen dan fungsi Postgres, dan verifikasi katalog database produksi.
Setiap klaim di bawah disertai path dan nomor baris.

---

## 1. Peta route

### 1.1 Halaman pelanggan & publik (tanpa login)

| Path | File | Tujuan | Akses | Di sidebar? | Dirujuk dari |
|---|---|---|---|---|---|
| `/` | `app/page.tsx` | Landing / pilih meja | publik | – | redirect login, 404 |
| `/login` | `app/(auth)/login/page.tsx` | Login staf | publik | – | middleware, `app/dashboard/page.tsx` |
| `/m/[token]` | `app/m/[token]/page.tsx` | Menu QR meja + pesan | publik | – | QR tercetak (**jangan diubah**) |
| `/order/[token]` | `app/order/[token]/page.tsx` | Status pesanan pelanggan | publik | – | `active-order-banner.tsx:42`, checkout, struk (**jangan diubah**) |
| `/queue` | `app/queue/page.tsx` | Layar antrean publik | publik | – | dibuka manual di TV (**jangan diubah**) |
| `/pesan` | `app/pesan/page.tsx` | Pesan online ambil di counter | publik | – | `middleware.ts:34`, URL baru |

### 1.2 Halaman staf

| Path | File | Tujuan | Akses (middleware) | Di sidebar? | Dirujuk dari |
|---|---|---|---|---|---|
| `/dashboard` | `app/dashboard/page.tsx` | Redirect per peran | semua staf | tidak | login |
| `/dashboard/overview` | `app/dashboard/overview/page.tsx` | Beranda admin: perlu tindakan + pintasan | admin | ya | `roleHome`, `shortcuts.tsx` |
| `/admin` | `app/admin/(dashboard)/page.tsx` | "Metrik bisnis": pendapatan, arus kas | admin | ya | `shortcuts.tsx:7` |
| `/dashboard/pos` | `app/dashboard/(dashboard)/pos/page.tsx` | Kasir POS | kasir | ya | `roleHome`, `app/dashboard/page.tsx:9` |
| `/dashboard/kitchen` | `app/dashboard/kitchen/page.tsx` | Layar dapur/bar | semua | ya | `roleHome`, `app/dashboard/page.tsx:11` |
| `/dashboard/monitor` | `app/dashboard/monitor/page.tsx` | Pantau shift kasir aktif | admin, stakeholder | ya | sidebar |
| `/dashboard/shifts` | `app/dashboard/(dashboard)/shifts/page.tsx` | Buka/tutup shift sendiri | kasir | ya | sidebar |
| `/dashboard/shifts/history` | `app/dashboard/shifts/history/page.tsx` | Riwayat shift + selisih kas | admin, stakeholder | ya | sidebar |
| `/admin/orders` | `app/admin/(dashboard)/orders/page.tsx` | Daftar order masuk + aksi | semua | ya | sidebar |
| `/dashboard/tables` | `app/dashboard/(dashboard)/tables/page.tsx` (352 l.) | Denah meja, pindah/split/gabung tagihan | admin, kasir | ya | sidebar, `shortcuts.tsx:25` |
| `/admin/tables` | `app/admin/(dashboard)/tables/page.tsx` (72 l.) | CRUD meja + QR + aktif/nonaktif | admin, kasir | ya | sidebar |
| `/dashboard/reservations` | `app/dashboard/(dashboard)/reservations/page.tsx` | Reservasi meja | admin, kasir | ya | sidebar |
| `/admin/menus` | `app/admin/(dashboard)/menus/page.tsx` | Katalog menu | semua | ya | sidebar, `shortcuts.tsx:31` |
| `/admin/categories` | `app/admin/(dashboard)/categories/page.tsx` | Kategori menu | admin | ya | sidebar |
| `/admin/modifiers` | `app/admin/(dashboard)/modifiers/page.tsx` | Add-on / modifier | admin, kasir | ya | sidebar |
| `/dashboard/bundles` | `app/dashboard/(dashboard)/bundles/page.tsx` | Paket bundle | admin | ya | sidebar |
| `/dashboard/expenses` | `app/dashboard/(dashboard)/expenses/page.tsx` | Pengeluaran | admin, stakeholder | ya | sidebar |
| `/dashboard/reports` | `app/dashboard/(dashboard)/reports/page.tsx` | Laporan penjualan | admin, stakeholder | ya | sidebar, `roleHome`, `shortcuts.tsx:13` |
| `/dashboard/users` | `app/dashboard/(dashboard)/users/page.tsx` | Akun staf + PIN | admin | ya | sidebar |
| `/dashboard/settings` | `app/dashboard/(dashboard)/settings/page.tsx` | Pengaturan pesan online | admin | ya | sidebar |
| `/dashboard/logs` | `app/dashboard/(dashboard)/logs/page.tsx` | Log aktivitas + log void | admin, stakeholder | ya | sidebar |

**Halaman yatim: tidak ada.** Setiap halaman di atas punya minimal satu tautan masuk
(sidebar, `roleHome`, atau `shortcuts.tsx`). `/dashboard` hanya redirect, dan itu
memang tujuannya.

### 1.3 Route API

| Route | Metode | Tujuan | Konsumen |
|---|---|---|---|
| `/api/orders` | POST | Buat order QR meja (`create_qr_order`) | `cart-sheet.tsx` |
| `/api/orders/remote` | POST | Buat order online (`create_remote_order`) | `remote-cart-sheet.tsx` |
| `/api/orders/[token]` | GET | JSON status pesanan publik | polling pelanggan |
| `/api/orders/[token]/pay` | POST | Buat invoice Xendit | `pay-button.tsx` |
| `/api/orders/[token]/check` | POST | Cek status pembayaran | halaman status |
| `/api/orders/[token]/qr` | POST | QRIS baru | halaman status |
| `/api/orders/[token]/append` | POST | Tambah item ke open bill pelanggan | halaman status |
| `/api/orders/[token]/cancel` | POST | Batalkan pesanan online | `order-status-client.tsx` |
| `/api/orders/[token]/table` | GET | Info meja untuk pesanan | halaman status |
| `/api/payments/[paymentId]/qr-check` | GET | Polling QRIS | POS |
| `/api/admin/me` | GET | Peran pengguna aktif | `sidebar.tsx:44` |
| `/api/admin/orders` | GET, POST | Daftar order + ubah status | `app/admin/(dashboard)/orders/page.tsx:35`, `app/dashboard/kitchen/page.tsx:141` |
| `/api/admin/orders/[id]` | PATCH | Ubah status order | **tidak ada pemanggil** |
| `/api/admin/orders/handoff` | POST | Serahkan pesanan remote | `order-actions.tsx:56` |
| `/api/admin/stats` | GET | Statistik dashboard | **tidak ada pemanggil** (hanya `lib/admin-stats.ts` yang juga mati) |
| `/api/dashboard/tables/available` | GET | Meja kosong | **tidak ada pemanggil efektif** — hanya helper `getAvailableTables()` di `reservations/page.tsx:253-257` yang tidak pernah dipanggil |
| `/api/pos/catalog` | GET | Katalog menu untuk dialog tambah item POS | `pos-open-bills.tsx:441` |
| `/api/orders/[token]/append` | POST | **stub mati** — selalu 403 | nol; open bill kini lewat RPC `append_open_bill_items` |
| `/api/xendit/webhook` | POST | Webhook invoice | Xendit (**jangan diubah**) |
| `/api/xendit/qr-webhook` | POST | Webhook QRIS | Xendit (**jangan diubah**) |
| `/m/api/menus` | GET | Menu untuk flow `/m` | **tidak ada pemanggil**, tanpa rate limit |

---

## 2. Temuan: route & halaman

| ID | Temuan | Bukti | Rekomendasi | Risiko |
|---|---|---|---|---|
| R1 | `PATCH /api/admin/orders/[id]` tidak punya pemanggil sama sekali, dan logika transisinya sudah usang (tidak mengenal `accepted`, tidak menulis `ready_at`) | `app/api/admin/orders/[id]/route.ts:29-35` vs `app/api/admin/orders/route.ts:145-152`; grep `api/admin/orders/` hanya menemukan `/handoff` | **Hapus**. Endpoint mati dan berbahaya bila ditemukan kembali | Rendah — nol konsumen |
| R2 | Dua keluarga route `/admin/*` dan `/dashboard/*` tidak punya aturan yang jelas. Beberapa route `/admin/*` dibuka lebih lebar di middleware daripada di sidebar | `middleware.ts:12-13` vs `lib/permissions.ts:106,108` | Satukan sumber: middleware membaca `PERMISSIONS` | Sedang — perilaku akses berubah |
| R2b | **Catatan penting:** semua server action di `app/admin/(dashboard)/**/actions.ts` memanggil `requireAdmin()` (menus, kategori, modifier, meja, ubah status order). Jadi peran non-admin yang membuka halaman `/admin/*` hanya bisa **melihat** — setiap aksi ditolak di server. Celahnya adalah UX dan kebocoran tampilan, bukan eskalasi hak | `app/admin/(dashboard)/menus/actions.ts:8,19,84,168,179`; `modifiers/actions.ts:8,19,46,76`; `tables/actions.ts:34,45,53,67,74,81`; `categories/actions.ts:9,17,25,36,44`; `orders/actions.ts:8` (semua `requireAdmin()`) | Perbaiki agar UI tidak menampilkan yang tidak boleh dipakai | Rendah |
| R3 | `/admin/tables` dan `/dashboard/tables` sama-sama di sidebar, sama-sama "Meja", dan pengguna tidak tahu bedanya | `lib/permissions.ts:97-98`; lihat §5 untuk isi masing-masing | Gabung jadi satu route dengan tab, atau rename tegas ("Meja & QR" vs "Denah & Tagihan") | Sedang |
| R4 | `/dashboard/overview` (beranda admin) dan `/admin` (metrik) adalah dua halaman admin pertama yang tumpang tindih secara konsep; keduanya muncul di sidebar grup "Utama" | `lib/permissions.ts:85-86` | Pertahankan keduanya, tapi pertegas label: "Beranda" vs "Metrik Bisnis" — atau satukan | Rendah |
| R5 | `/dashboard/logs` mengimpor aksi dari `../reports/actions` — modul log menempel pada modul laporan | `app/dashboard/(dashboard)/logs/page.tsx:4` | Pindahkan `getAuditLogs`/`getVoidLogs` ke `logs/actions.ts` | Rendah, murni struktur |
| R6 | Pemetaan peran→beranda ditulis **tiga kali** dengan isi sama | `middleware.ts:61-69` (`roleHomePath`), `lib/permissions.ts:52-63` (`roleHome`), `app/dashboard/page.tsx:8-16` (if/else) | Jadikan `lib/permissions.ts:roleHome` satu-satunya sumber; middleware dan halaman memanggilnya | Rendah |
| R13 | **`/` mengirim semua pengguna yang sudah login ke `/admin`**, tanpa melihat peran. Kasir/dapur/stakeholder lalu dilempar lagi oleh middleware ke beranda mereka — dua lompatan, dan sempat menyentuh halaman yang bukan haknya | `app/page.tsx:8-9` (`redirect('/admin')`) vs `middleware.ts:56-59` | Ganti dengan `redirect(roleHome(role))` | Sedang — lambat & membingungkan |
| R14 | `/admin` dijaga `admin` di middleware, tetapi `getAdminDashboard` mengizinkan `admin` **dan** `stakeholder` — cabang stakeholder tidak pernah tercapai | `middleware.ts:10` vs `app/admin/actions.ts:72` | Hapus cabang mati atau longgarkan middleware sesuai niat | Rendah |
| R15 | `/m/` (tanpa token) adalah target 404: `CustomerTabBar` memakai fallback `/m/` padahal `app/m/page.tsx` tidak ada, dan pemeriksaan aktif di baris 49 menutupinya | `components/customer/customer-tabbar.tsx:25,49` | Fallback ke `/pesan`, atau buat halaman `/m` yang menjelaskan cara scan QR | Sedang — tautan mati bagi pelanggan |

### 2.1 Temuan tambahan dari penelusuran route menyeluruh

| ID | Temuan | Bukti | Rekomendasi | Risiko |
|---|---|---|---|---|
| R16 | **Kasir tidak bisa membuat/mengubah reservasi.** `createReservation` memakai `requireTableWrite()` = `floorPlan/full` (admin saja), padahal matriks memberi kasir `reservations/full`. Menu Reservasi muncul di sidebar kasir tetapi tombol simpannya selalu gagal | `tables/actions.ts:11-13,141` vs `permissions.ts:26` | Reservasi memakai fitur `reservations`, bukan `floorPlan` | **Tinggi** — fitur tampak ada tapi tidak bisa dipakai |
| R17 | **Tombol ubah status di `/admin/orders` gagal untuk non-admin.** Aksi `updateOrderStatus` memakai `requireAdmin()`, tetapi halaman terbuka untuk 4 peran dan tombolnya dirender untuk semua | `app/admin/(dashboard)/orders/actions.ts:8` vs `middleware.ts:14` | Pakai `requireFeature('orders','full')` | **Tinggi** — kasir/dapur melihat tombol yang selalu error |
| R18 | **Tombol status di layar dapur tampil untuk peran yang tidak boleh memakainya.** API mensyaratkan `kitchen/full` (dapur saja), tetapi tombol dirender tanpa syarat untuk admin/kasir/stakeholder (`kitchen` = `view` bagi mereka) | `dashboard/kitchen/page.tsx:283-296` vs `api/admin/orders/route.ts:133` vs `permissions.ts:22` | Sembunyikan tombol bila `can(role,'kitchen','full')` bernilai salah | **Tinggi** — UI menjanjikan yang server tolak |
| R19 | `deleteReservation`/`updateReservationStatus` memakai pagar `view` sementara `createReservation` memakai `full` — perlindungan tulis tidak konsisten dalam satu modul | `tables/actions.ts:186,213` vs `:141` | Samakan ke level tulis | Sedang |

---

## 3. Peta navigasi & tugas

### 3.1 Matriks tugas → tempat

| Tugas pengguna | Tempat yang tersedia sekarang | Perlu dikonsolidasi? |
|---|---|---|
| Lihat order masuk | `/admin/orders` (tabel + filter), `/dashboard/kitchen` (kartu), `/dashboard/monitor` | Tidak — beda tujuan (pantau vs kerjakan) |
| Ubah status order (Menunggu → Diproses → Siap → Selesai) | `/dashboard/kitchen` (tombol), `/admin/orders` (`OrderActions`) | **Ya** — dua tempat, dua set transisi berbeda (lihat R7) |
| Batalkan order | `/admin/orders` → "Batalkan Order" (`order-actions.tsx:71-76`, tanpa PIN), POS → "Void" (`pos/actions.ts:176`, wajib PIN) | **Ya** — lihat §4 glosarium |
| Buat pesanan | `/m/[token]` (pelanggan), `/pesan` (pelanggan online), `/dashboard/pos` (kasir) | Tidak — beda kanal, memang perlu |
| Atur ketersediaan menu | `/admin/menus` (switch), POS (?) | **Perlu verifikasi** — lihat Q3 |
| Atur meja & QR | `/admin/tables` (CRUD + QR + toggle) | Ya, gabung dengan R3 |
| Pindah/split/gabung tagihan | `/dashboard/tables` | Sudah satu tempat ✓ |
| Setujui diskon/void | `/dashboard/overview` (`needs-attention`), POS (`pos-open-bills.tsx`), `/dashboard/logs` (lihat) | **Ya** — tiga tempat menyentuh approval |
| Bayar (online) | `/order/[token]` → `pay-button` | Satu ✓ |
| Bayar (tunai/QRIS kasir) | `/dashboard/pos` | Satu ✓ |
| Bayar (tunai pelanggan di kasir) | `/m/[token]` pilih `tunai_kasir` → status `menunggu_bayar_tunai` | Satu ✓ |
| Serahkan pesanan online | `/admin/orders` → "Serahkan" | Satu ✓ |
| Lihat laporan | `/dashboard/reports` | Satu ✓ (setelah T8) |
| Kelola staf | `/dashboard/users` | Satu ✓ |
| Pengaturan pesan online | `/dashboard/settings` | Satu ✓ |

| ID | Temuan | Bukti |
|---|---|---|
| R7 | **Tiga definisi transisi status yang berbeda**, dan salah satunya tidak mengenal `accepted`: (a) `app/api/admin/orders/route.ts:145-152` — `paid/accepted→preparing→ready→completed`; (b) `app/api/admin/orders/[id]/route.ts:29-35` — tanpa `accepted`, tanpa `ready_at`; (c) `app/admin/(dashboard)/orders/actions.ts:11-17` — `paid/accepted→preparing`, plus `cancelled` | ketiga file |
| R8 | Dua tempat mengubah status dengan jalur berbeda: kitchen memakai `fetch('/api/admin/orders', POST)`, admin orders memakai server action `updateOrderStatus`. Keduanya menulis `ready_at`, tapi hanya salah satu memeriksa `payment_status='paid'` | `kitchen/page.tsx:141` vs `orders/actions.ts:24-37` |

### 3.2 Fitur terlihat tapi tidak ditegakkan / sebaliknya

| ID | Temuan | Bukti | Dampak |
|---|---|---|---|
| R9 | `/admin/menus` bisa dibuka kasir/dapur/stakeholder lewat URL dan menampilkan daftar menu lengkap, tetapi **setiap aksi ditolak** oleh `requireAdmin()` di server | `middleware.ts:12` vs `permissions.ts:106`; `menus/actions.ts:19,84,168,179` | Sedang — kebocoran tampilan, bukan eskalasi |
| R10 | `/admin/modifiers` terbuka untuk kasir di middleware, tetapi sidebar mensyaratkan `catalog/full` (admin saja). Aksi tetap ditolak server | `middleware.ts:13` vs `permissions.ts:108`; `modifiers/actions.ts:19,46,76` | Sedang |
| R11 | `permissions.ts` punya fitur `menuAvailability` (kasir & dapur boleh toggle) tetapi **tidak dipakai** di `NAV_GROUPS` maupun middleware, dan `toggleMenuAvailability` justru memanggil `requireAdmin()` — bertentangan dengan deklarasinya | `lib/permissions.ts:31-32`, grep `menuAvailability` nol pemakaian; `menus/actions.ts:167-168` | Sedang — hak akses dideklarasikan tapi tidak dipakai |
| R12 | `/admin/tables` terbuka untuk kasir di middleware padahal `floorPlan` memberi kasir hanya `view`. **Koreksi audit:** seluruh aksi meja memanggil `requireAdmin()` (`tables/actions.ts:34,45,53,67,74,81`), jadi kasir bisa melihat halaman dan form tetapi setiap simpan/hapus ditolak. Ini UX menyesatkan, bukan kerusakan data | `middleware.ts:14` vs `permissions.ts:28`; `tables/actions.ts` | **Sedang** (bukan Tinggi) — tombol tampil tapi selalu gagal |

---

## 4. Istilah & label

### 4.1 Label status: sumbernya tersebar

| Lokasi | Isi | Dipakai di |
|---|---|---|
| `components/customer/active-order-banner.tsx:17-24` | `pending:'Menunggu'`, `paid:'Dibayar'`, `accepted:'Diterima'`, `preparing:'Sedang dibuat'`, `ready:'Siap diambil'`, `completed:'Selesai'` | banner menu pelanggan |
| `components/customer/order-status-client.tsx:14-19` | `accepted:'Diterima'`, `preparing:'Diproses'`, `ready:'Siap'`, `completed:'Selesai'` | stepper halaman status |
| `components/customer/order-status-client.tsx:63-68` | `PAYMENT_LABEL`: `pending:'Belum dibayar'`, `paid:'Sudah dibayar'`, `expired:'Kedaluwarsa'`, `failed:'Gagal'` | halaman status |
| `components/customer/order-status-client.tsx:70-74` | `SERVING_LABEL` | halaman status |
| `app/dashboard/kitchen/page.tsx:243-244` | ternary inline: `Menunggu` / `Diproses` / `Siap` | layar dapur |
| `app/admin/(dashboard)/dashboard-content.tsx:26` & `app/admin/actions.ts:164` | `METHOD_LABELS` (dua salinan) | metrik |
| `app/admin/actions.ts:184` | `SOURCE_LABELS` | metrik |

### 4.2 Konflik istilah yang terbukti

| ID | Konflik | Bukti | Usulan |
|---|---|---|---|
| T1 | `preparing` = **"Sedang dibuat"** (pelanggan) sekaligus **"Diproses"** (stepper & dapur) | `active-order-banner.tsx:21` vs `order-status-client.tsx:16` & `kitchen/page.tsx:244` | Pilih satu: **"Sedang dibuat"** |
| T2 | `ready` = **"Siap diambil"** (pelanggan) vs **"Siap"** (stepper & dapur) | `active-order-banner.tsx:22` vs `order-status-client.tsx:17` | **"Siap diambil"** |
| T3 | `paid` = "Dibayar" (banner) tetapi pada status pesanan `paid` berarti "sudah dibayar, belum dikerjakan"; sementara `payment_status='paid'` juga "Dibayar". Satu kata untuk dua kolom berbeda | `active-order-banner.tsx:19` vs `order-status-client.tsx:65` | `order_status.paid` → **"Antrean dapur"**; `payment_status.paid` → **"Lunas"** |
| T4 | "Batal" dipakai untuk tiga hal: tutup dialog (`tables/page.tsx:216,255,346`, `bundle-form.tsx:210`), batalkan reservasi (`reservations/page.tsx:165`), batalkan order (`order-actions.tsx:73`) | file-file tersebut | Tombol tutup dialog → **"Tutup"**; sisanya lihat glosarium |
| T5 | "Void" hanya ada di POS/log; pengguna tidak tahu bedanya dengan "Batalkan Order" | `pos/actions.ts:176`, `logs/page.tsx:28` vs `order-actions.tsx:73` | Lihat glosarium di bawah |
| T6 | `menunggu_bayar_tunai` tidak punya label di mana pun kecuali sebagai langkah `-1` di stepper | `order-status-client.tsx:29,38` | Tambahkan label eksplisit **"Menunggu bayar di kasir"** |
| T7 | `tidak_diambil` (status baru, sudah ada di DB sejak 021) tidak punya label di UI mana pun | grep `tidak_diambil` — hanya di `lib/types.ts` & migrasi | Tambahkan label **"Tidak diambil"** |
| T8 | `scheduled` hanya muncul di stepper pesanan online; layar dapur & admin orders tidak menampilkannya | `order-status-client.tsx:23` | Tambahkan label **"Menunggu jadwal"** di semua layar |
| T9 | Campuran bahasa: "Order Masuk", "Log Void", "Open Bill", "Kasir POS" berdampingan dengan "Pesanan", "Pengeluaran" | `permissions.ts:96,118,115` | Glosarium baku: pakai bahasa Indonesia, kecuali istilah teknis yang sudah lazim (POS, QRIS) |

### 4.3 Glosarium yang diusulkan

**Status pesanan (`orders.order_status`)**

| Nilai DB | Label baku | Definisi |
|---|---|---|
| `pending` | Menunggu pembayaran | Belum ada uang masuk |
| `menunggu_bayar_tunai` | Menunggu bayar di kasir | Pelanggan memilih tunai; pesanan menunggu kasir |
| `scheduled` | Menunggu jadwal | Pesanan online terjadwal, belum masuk dapur |
| `paid` | Dibayar | Uang masuk, belum mulai dikerjakan |
| `accepted` | Diterima dapur | Sudah masuk antrean dapur |
| `preparing` | Sedang dibuat | Dapur sedang mengerjakan |
| `ready` | Siap diambil | Menunggu pelanggan/kasir |
| `completed` | Selesai | Sudah diserahkan |
| `cancelled` | Dibatalkan | Dibatalkan sebelum/sesudah bayar (lihat Batalkan vs Void) |
| `expired` | Kedaluwarsa | Tidak dibayar melewati batas waktu |
| `tidak_diambil` | Tidak diambil | Siap, tetapi lewat batas tahan |

**Status pembayaran (`orders.payment_status`, `payments.status`)**

| Nilai | Label baku |
|---|---|
| `pending` | Belum dibayar |
| `paid` | Lunas |
| `failed` | Gagal |
| `expired` | Kedaluwarsa |
| `amount_mismatch` | Nominal tidak cocok |
| `refund_pending` | Menunggu refund |

**Konsep yang mirip — definisi tegas**

| Istilah | Kapan dipakai | Siapa | Wajib PIN? | Tercatat? |
|---|---|---|---|---|
| **Batalkan** | Pesanan **belum dibayar** atau belum masuk dapur | Kasir, pelanggan (online) | Tidak | Ya (`activity_logs`) |
| **Void** | Pesanan **sudah dibayar / sudah diproses dapur** | Kasir mengajukan, **admin** menyetujui | **Ya** | Ya (`void_logs` + `activity_logs`) |
| **Refund** | Pengembalian uang setelah Void atau pembayaran terlambat | Sistem menandai, admin memproses | Tidak (otomatis) | Ya |
| **Open Bill** | Tagihan yang dibuka kasir dan dilunasi belakangan; **khusus POS** | Kasir | Tidak | Ya |
| **Bayar di Kasir** | Pelanggan QR memilih tunai; pesanan menunggu kasir | Pelanggan | Tidak | Ya |
| **Order Masuk** | Halaman **memantau** semua pesanan | Semua peran (view) | – | – |
| **Kasir POS** | Halaman **membuat** transaksi | Kasir | – | – |
| **Layar Dapur** | Antrean kerja staf; ada tombol ubah status | Dapur (full), lain (view) | – | – |
| **Layar Antrean** | `/queue`: nomor siap diambil untuk pelanggan; tanpa data pribadi | Publik | – | – |

---

## 5. Alur ganda

| ID | Alur | Jalur yang ada | Kanonik | Yang dipensiunkan |
|---|---|---|---|---|
| A1 | Buat pesanan | `POST /api/orders` → `create_qr_order`; `POST /api/orders/remote` → `create_remote_order`; `create_pos_order` dari POS | Ketiganya kanonik (beda kanal) | – |
| A2 | Ubah status order | `POST /api/admin/orders` (kitchen), server action `updateOrderStatus` (admin orders), `PATCH /api/admin/orders/[id]` (mati) | `POST /api/admin/orders` | `PATCH [id]` dihapus; server action dialihkan ke API |
| A3 | Batalkan order | `order-actions.tsx` "Batalkan Order" → `updateOrderStatus` → `order_status='cancelled'` (tanpa PIN, tanpa log, tanpa refund); `cancel_remote_order` (pelanggan, dengan refund + log); `process_void_with_pin` (POS, PIN + `void_logs`) | Batalkan (belum bayar) vs Void (sudah bayar) | Pisahkan tegas, lihat glosarium |
| A3b | **Bukti konflik pembatalan:** `app/admin/(dashboard)/orders/actions.ts:24-36` hanya meng-update `order_status`; tidak menulis `activity_logs`, tidak menandai `payments.status='refund_pending'`, dan tidak meminta PIN. Sementara untuk kanal online, `cancel_remote_order` (migrasi 021, baris 604-631) melakukan ketiganya | kedua file | **Tinggi** — pembatalan pesanan berbayar dari `/admin/orders` tidak menghasilkan refund dan tidak tercatat |
| A4 | Pembayaran | Xendit invoice (QR & remote), QRIS POS (`settle_qr_payment`), tunai POS (`settle_order_payment`), tunai pelanggan (`menunggu_bayar_tunai`) | Semua kanonik untuk kanalnya | – |
| A5 | Pindah/gabung meja | Hanya `/dashboard/tables` | Kanonik | – |
| A6 | Layar antrean vs dapur | `/queue` (publik, nomor saja) vs `/dashboard/kitchen` (staf, detail) | Keduanya kanonik | – |
| A7 | Rate limit | `lib/rate-limit.ts` (in-memory, 3 pemakai) dan `lib/rate-limit-db.ts` (DB, 4 pemakai) | `rate-limit-db.ts` | Migrasikan 3 pemakai in-memory |

**Bukti A7:** `lib/rate-limit.ts` dipakai `app/api/orders/route.ts:4`, `app/api/orders/[token]/route.ts:3`, `app/api/payments/[paymentId]/qr-check/route.ts:7`. `lib/rate-limit-db.ts` dipakai `handoff/route.ts:5`, `cancel/route.ts:3`, `orders/remote/route.ts:5`, `pesan/page.tsx:7`. Dua sistem paralel berarti kuota tidak konsisten antar endpoint.

---

## 6. Kode ganda & mati

### 6.1 Duplikasi terverifikasi

| ID | Item | Lokasi | Verdict |
|---|---|---|---|
| K1 | `formatRupiah` **identik** dua kali | `lib/format.ts:1-8` dan `lib/print/thermal.ts:360-367` | Hapus salinan di thermal, impor dari `lib/format` |
| K2 | `roleHome` tiga kali | lihat R6 | Satukan ke `lib/permissions.ts` |
| K3 | `METHOD_LABELS` dua kali | `dashboard-content.tsx:26`, `admin/actions.ts:164` | Satukan ke `lib/labels.ts` |
| K4 | Label status tersebar di 5 tempat | lihat §4.1 | Satukan ke `lib/labels.ts` |
| K5 | `getClientIp` tersedia di `lib/rate-limit.ts` dan `lib/remote/ip.ts` | dua file | Pilih `lib/remote/ip.ts` (memvalidasi IP) |
| K6 | Dua sistem rate limit | lihat A7 | Pensiunkan yang in-memory |

### 6.2 Kode mati terverifikasi

| ID | Item | Bukti | Tindakan |
|---|---|---|---|
| K7 | `PATCH /api/admin/orders/[id]` | nol pemanggil; logikanya lebih miskin dari `POST /api/admin/orders` (tanpa `ready_at`, tanpa cek lunas, tanpa pengaman optimistik) | Hapus |
| K7b | `POST /api/orders/[token]/append` | stub yang selalu mengembalikan 403; open bill kini lewat RPC | Hapus |
| K7c | `GET /api/admin/stats` + `lib/admin-stats.ts` | satu-satunya pengimpor `lib/admin-stats.ts`; sudah digantikan `getAdminDashboard` | Hapus keduanya |
| K7d | `GET /api/dashboard/tables/available` | nol pemanggil efektif (helper pemanggilnya sendiri mati) | Hapus route + helper mati |
| K7e | `GET /api/pos/catalog` | pembaca katalog ketiga, mengembalikan lebih sedikit dari `getPosCatalog` | Alihkan dialog ke `getPosCatalog`, lalu hapus |
| K7f | `GET /m/api/menus` | nol pemanggil, tanpa rate limit, menduplikasi `getPublishedMenus` | Hapus, atau beri rate limit bila memang API publik |
| K7g | `getAvailableTables()` di `reservations/page.tsx:253-257` | dideklarasikan, tidak pernah dipanggil; komentarnya sendiri bilang "akan dipindah" | Hapus |
| K8 | `getPendingApprovalOpenBills` | hanya deklarasinya; nol pemanggil | Hapus |
| K9 | `expire_qr_payments()` (migrasi 015) | nol pemanggil TS, tidak ada di cron | Cabut EXECUTE, tandai deprecated |
| K10 | `create_order(...)` (migrasi 003/006/008) | nol pemanggil TS; digantikan `create_qr_order`/`create_pos_order` | Cabut EXECUTE, tandai deprecated |
| K11 | `lib/payment-service.ts` → `settleQrPayment` | dipakai 2 route, tapi memanggil `settle_qr_payment` yang hanya menangani QRIS; pastikan masih relevan | Verifikasi, jangan hapus |
| K12 | Fitur `menuAvailability` | dideklarasikan `permissions.ts:32`, nol pemakaian | Pakai atau hapus |

> Catatan: `components/ui/` berisi ~120 komponen hasil generator shadcn; sebagian besar
> hanya saling impor di dalam `components/ui/` dan tidak dipakai aplikasi. Ini bukan
> "kode mati" dalam arti berbahaya, tetapi menambah berat build dan kebingungan.
> Perlu inventaris terpisah sebelum dihapus (lihat Q4).

### 6.3 Dependensi

| ID | Temuan | Bukti |
|---|---|---|
| K13 | `shadcn` (`^4.23.0`) tercantum sebagai **dependency runtime** padahal itu CLI generator, bukan pustaka | `package.json:37` |
| K14 | `cn` (`^0.5.2`) sebagai dependency; `lib/utils.ts` hanya `export { cn } from "cn"`. Paket ini bukan `clsx`+`tailwind-merge` yang lazim | `package.json:23`, `lib/utils.ts:1` |
| K15 | `@shadcn/react` (`^0.3.1`) — perlu verifikasi apakah benar diimpor | `package.json:18` |

### 6.4 Kolom & status yang tumpang tindih

| ID | Temuan | Bukti |
|---|---|---|
| K16 | `orders` punya empat kolom status yang saling memengaruhi: `order_status`, `payment_status`, `open_bill_status`, `payment_mode`. Tidak ada satu pun tempat yang mendefinisikan kombinasi sah | `supabase/migrations/021_remote_pickup.sql:34-39`, `015_qris_xendit.sql:15-18`, `010_pos_rbacschema` (`open_bill_status`) |
| K17 | `order_source` dan `channel` menyimpan informasi yang hampir sama (`qr_table`≈`table_qr`, `pos_cashier`≈`pos`, `remote`=`remote`). Trigger `orders_sync_channel` menurunkan `channel` dari `order_source` | `021_remote_pickup.sql:97-116` |

**Matriks kombinasi sah (diverifikasi dari constraint + kode):**

| order_status | payment_status | open_bill_status | serving_method | Sah? | Catatan |
|---|---|---|---|---|---|
| `pending` | `pending` | `none` | apa pun | ✅ | menunggu bayar |
| `menunggu_bayar_tunai` | `pending` | `none` | `ambil_sendiri`/`antar_*` | ✅ | pelanggan pilih tunai |
| `scheduled` | `paid` | `none` | `ambil_sendiri` | ✅ | online terjadwal |
| `paid` | `paid` | `none` | apa pun | ✅ | POS |
| `accepted` | `paid` | `none` | apa pun | ✅ | masuk dapur |
| `preparing` | `paid` | `none` | apa pun | ✅ | |
| `ready` | `paid` | `none` | apa pun | ✅ | |
| `completed` | `paid` | `none`/`approved` | apa pun | ✅ | |
| `cancelled` | `pending`/`paid`/`refund_pending` | apa pun | apa pun | ✅ | |
| `expired` | `expired` | `none` | apa pun | ✅ | |
| `tidak_diambil` | `paid` | `none` | `ambil_sendiri` | ✅ | online |
| `pending` | `paid` | `none` | apa pun | ⚠️ **mustahil tapi mungkin** | pembayaran masuk sebelum order tersimpan sempurna |
| `completed` | `pending` | `none` | apa pun | ⚠️ **mustahil** | tidak ada penjaga |
| `preparing` | `pending` | `none` | apa pun | ⚠️ **mustahil** | dapur tidak memeriksa `payment_status` di semua jalur (lihat R8) |
| `cancelled` | `paid` | `none` | apa pun | ⚠️ perlu | bisa terjadi bila batal tanpa refund |

---

## 7. Prioritas

| ID | Temuan | Dampak ke pengguna | Risiko perubahan | Rekomendasi | Urutan |
|---|---|---|---|---|---|
| R17 | Tombol ubah status di `/admin/orders` selalu gagal untuk kasir/dapur/stakeholder | **Tinggi** | Rendah | Ganti `requireAdmin()` → `requireFeature('orders','full')` | 1 |
| R16 | Kasir tidak bisa membuat reservasi walau menu ada di sidebar-nya | **Tinggi** | Rendah | Reservasi pakai fitur `reservations` | 2 |
| R18 | Tombol status dapur tampil untuk peran yang server tolak | **Tinggi** | Rendah | Sembunyikan via `can(role,'kitchen','full')` | 3 |
| A3b | Pembatalan dari `/admin/orders` tidak refund, tidak berlog, tidak ber-PIN | **Tinggi** (uang & audit) | **Tinggi** (ubah perilaku) | Butuh keputusan Anda (Q1) | 4 |
| R7/R8 | Tiga definisi transisi status; dapur tidak memeriksa lunas di semua jalur | **Tinggi** | Sedang | Satu modul transisi | 5 |
| K4/T1-T9 | Label status berbeda antar layar | **Tinggi** (kebingungan) | Rendah | `lib/labels.ts` + glosarium | 6 |
| R9/R10/R12 | Route terbuka melebihi hak sidebar; tombol tampil tapi selalu gagal | Sedang | Rendah | Satukan middleware ↔ PERMISSIONS | 7 |
| R15 | Fallback `/m/` menuju 404 | Sedang | Rendah | Arahkan ke `/pesan` atau buat halaman `/m` | 8 |
| R13 | `/` selalu ke `/admin` lalu redirect lagi | Sedang | Rendah | `redirect(roleHome(role))` | 9 |
| K7/K7b-K7g | Enam endpoint & satu helper mati | Rendah | Rendah | Hapus (setelah verifikasi) | 10 |
| K1/K2/K3/K5 | Duplikasi helper | Rendah | Rendah | Satukan | 11 |
| A7/K6 | Dua sistem rate limit | Sedang | Sedang | Migrasi ke DB | 12 |
| R3 | Dua halaman "Meja" | Sedang | Sedang | Gabung/rename | 13 |
| R6/R14 | Pemetaan beranda tiga kali; cabang stakeholder mati | Rendah | Rendah | Satukan | 14 |
| T5 | "Void" tidak jelas bedanya dengan "Batalkan" | **Tinggi** | **Tinggi** | Butuh keputusan Anda | 15 |
| K9/K10 | RPC lama masih bisa dipanggil service_role | Rendah | Rendah | Cabut EXECUTE | 16 |
| K13/K14/K15 | Dependensi janggal | Rendah | Sedang (bisa memutus build) | Verifikasi dulu | 17 |
| K16 | Kombinasi status mustahil | Sedang | Sedang | Tambah constraint/trigger | 18 |
| Q4 | ~120 komponen `ui/` tak terpakai | Rendah | **Tinggi** (build) | Inventaris terpisah | 19 |

---

## 8. Pertanyaan keputusan untuk Anda

**Q1 — Batalkan vs Void.** Ini temuan paling berdampak, dan saya sudah memverifikasi
bahwa pembatalan dari `/admin/orders` **tidak** menandai refund, **tidak** menulis log,
dan **tidak** meminta PIN, sementara pembatalan pelanggan online melakukan ketiganya
(`cancel_remote_order`, migrasi 021 baris 604-631). Jadi pesanan berbayar yang
dibatalkan dari layar admin kehilangan jejak uangnya. Pilih:
(a) pembatalan pesanan berbayar wajib PIN + alasan + masuk `void_logs` + tandai refund —
    yaitu mengalihkannya ke jalur Void;
(b) larang pembatalan pesanan berbayar dari `/admin/orders`, arahkan ke POS;
(c) tambahkan minimal penandaan refund otomatis tanpa PIN (kompromi tercepat).

**Q2 — Dua halaman meja.** Gabung `/admin/tables` + `/dashboard/tables` jadi satu halaman
bertab, atau pertahankan keduanya dengan nama yang tegas berbeda?

**Q3 — Toggle ketersediaan menu.** `permissions.ts:32` menyatakan kasir & dapur boleh
mengubah ketersediaan menu. Saat ini hanya `/admin/menus` (admin) yang punya switch.
Apakah kasir/dapur memang harus bisa menandai menu habis? Kalau ya, saya tambahkan
switch di layar POS/dapur.

**Q4 — Komponen `ui/` tak terpakai.** Boleh saya hapus komponen `components/ui/*` yang
terbukti tidak dirujuk aplikasi (perlu daftar final dulu), atau biarkan?

**Q5 — `/dashboard/logs`.** Pindahkan aksi log ke modul sendiri (murni struktur, tanpa
ubah perilaku)? Atau biarkan menempel di `reports`?

**Q6 — Reservasi.** Kasir punya menu Reservasi di sidebar tetapi tidak bisa menyimpan
karena aksinya memakai `floorPlan/full` (admin saja). Apakah kasir memang harus bisa
membuat reservasi (sesuai matriks `reservations: kasir full`), atau menu itu hanya
untuk dilihat? Ini menentukan apakah saya memperbaiki pagarnya atau menyembunyikan
tombolnya.

**Q7 — `/queue` dan `/m/`.** `/queue` tidak punya tautan masuk sama sekali — apakah
memang dibuka manual di TV (biarkan), atau perlu tautan dari POS/Monitor?
Fallback `/m/` saat ini menuju 404 — arahkan ke `/pesan`, atau buat halaman `/m`
berisi petunjuk scan QR?

---

## 9. Hal yang tidak bisa dipastikan dari kode

1. **Apakah `/admin/menus` untuk kasir/dapur memang disengaja.** Middleware membukanya,
   sidebar menutupnya. Hanya Anda yang tahu niat aslinya.
2. **Apakah `tunai_kasir` untuk pelanggan QR masih dipakai di lapangan.** Kodenya ada
   (`create_qr_order` menerimanya), tetapi saya tidak bisa tahu apakah kasir benar-benar
   memakainya.
3. **Apakah `/queue` ditampilkan di TV toko.** Kalau ya, perubahan label di sana berisiko
   terlihat pelanggan — perlu konfirmasi sebelum diubah.
4. **Arti bisnis `open_bill_status='approved'` versus `payment_status='paid'`.** Keduanya
   bisa berarti "siap dilayani", tetapi hanya kode yang membedakan; niat bisnisnya tidak.
5. **Apakah `settle_qr_payment` masih jalur utama QRIS.** `lib/payment-service.ts` masih
   memakainya, tetapi ada juga `apply_payment_status` di `lib/payments/syncPayment.ts`.
   Saya perlu tahu mana yang Anda anggap kanonik.
6. **Data historis.** Saya tidak bisa membaca data agregat produksi saat audit
   (query diblokir). Perlu izin membaca agar bisa menghitung berapa banyak order
   berbayar yang sudah dibatalkan tanpa jejak refund.

---

## 11. Koreksi yang saya lakukan terhadap draf audit ini

Dua klaim awal saya salah dan sudah diperbaiki di atas, dicatat supaya Anda tahu
laporan ini sudah diverifikasi ulang:

1. Saya sempat menulis kasir bisa **CRUD meja** (R12, dampak "Tinggi"). Salah — semua
   aksi meja memanggil `requireAdmin()` (`tables/actions.ts:34,45,53,67,74,81`).
   Kasir hanya bisa membuka halamannya; setiap simpan ditolak. Dampaknya turun ke
   "Sedang" (tombol yang selalu gagal).
2. Saya sempat menyimpulkan `/admin/menus` adalah eskalasi hak. Salah — semua aksi
   menu memanggil `requireAdmin()` (`menus/actions.ts:8,19,84,168,179`). Yang bocor
   hanya tampilan.
3. **Yang justru terlewat di draf pertama**, ditemukan saat penelusuran route
   menyeluruh dan sudah diverifikasi satu per satu: tombol ubah status di
   `/admin/orders` selalu gagal untuk non-admin (R17), kasir tidak bisa menyimpan
   reservasi (R16), tombol status dapur tampil untuk peran yang server tolak (R18),
   `/` selalu mengarah ke `/admin` (R13), fallback `/m/` menuju 404 (R15), dan ada
   **enam endpoint mati** selain `PATCH [id]` (K7b-K7g). Ini yang menaikkan R17/R16/R18
   ke urutan teratas prioritas.

Sebaliknya, satu temuan justru **lebih berat** dari dugaan awal saya: pembatalan dari
`/admin/orders` tidak menangani refund sama sekali (A3b).

---

## 10. Yang TIDAK diubah

Sesuai instruksi, Fase 1 tidak menyentuh:
- `/m/[token]`, `/order/[token]`, `/queue`, `/pesan`
- `/api/xendit/webhook`, `/api/xendit/qr-webhook`
- Skema database produksi
- File kode apa pun

Menunggu persetujuan Anda atas ID temuan yang akan dikerjakan di Fase 2.
