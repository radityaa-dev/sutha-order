# Rencana Penyempitan Lingkup — Sutha Corner POS

Status: **FASE 1 — ANALISIS. Belum ada file diubah.**
Tanggal: 3 Desember 2026

## Keputusan lingkup yang sudah dipilih

| Pilihan | Keputusan |
|---|---|
| Split/gabung tagihan | **SEMBUNYIKAN** (tombol hilang; RPC tetap ada, EXECUTE dicabut) |
| Paket bundle | **PERTAHANKAN** (grid POS, halaman `/dashboard/bundles`, kategori "Paket Bundle") |
| Ekspor CSV riwayat | **ADA** (admin saja; stakeholder dan kasir tidak) |

---

## 1. Daftar lengkap yang dihapus atau disembunyikan

### 1.1 Pengeluaran (expenses) — HAPUS

| Jenis | Path / Lokasi | Bukti |
|---|---|---|
| Halaman | `app/dashboard/(dashboard)/expenses/page.tsx` (84 l.) | seluruh fitur |
| Layout | `app/dashboard/(dashboard)/expenses/layout.tsx` (5 l.) | `guardPage('finance','view')` |
| Server Action | `app/dashboard/(dashboard)/expenses/actions.ts` (65 l.) | `getExpenses`, `createExpense`, `updateExpense`, `deleteExpense` |
| Komponen | `components/admin/expense-form.tsx` | satu-satunya pemakai: expenses page |
| Entri sidebar | `lib/permissions.ts:120` | `{ feature: 'finance', name: 'Pengeluaran', href: '/dashboard/expenses' }` |
| Middleware | `middleware.ts:28` | `'/dashboard/expenses': rolesFor('finance','view')` |
| Judul topbar | `components/admin/topbar.tsx:27` | `'/dashboard/expenses': 'Pengeluaran'` |
| Dashboard admin | `app/admin/actions.ts:109-114, 146-149, 235` | query `expenses`, `totalExpenses`, `kpis.expenses` |
| Dashboard admin (UI) | `app/admin/(dashboard)/dashboard-content.tsx:147` | `Pengeluaran ${formatRupiah(data.kpis.expenses)}` |
| Laporan | `app/dashboard/(dashboard)/reports/actions.ts:112-122, 192` | laporan membaca `expenses` untuk `netProfit` |
| Seed | `scripts/seed-demo.sql:31-32, 36-40` | `DELETE FROM expenses WHERE is_demo` |
| Tes | `tests/admin-ui.test.mts:17` | `app/dashboard/(dashboard)/expenses/page.tsx` di `ADMIN_FILES` |
| Tabel | `expenses` — `supabase/migrations/010_pos_rbac_schema.sql:207-215` | jangan DROP, tandai |
| Kolom | `expenses.is_demo` — `supabase/migrations/018_shift_review.sql:16` | jangan DROP |
| Dokumen | `docs/peta-aplikasi.md:38, 55`; `docs/glosarium.md:70`; `docs/audit-duplikasi.md:46` | rujukan fitur |

### 1.2 Laporan keuangan (`/dashboard/reports`) — HAPUS

| Jenis | Path / Lokasi | Bukti |
|---|---|---|
| Halaman | `app/dashboard/(dashboard)/reports/page.tsx` (124 l.) | kartu total penjualan/pengeluaran/laba, top menu, chip channel |
| Layout | `app/dashboard/(dashboard)/reports/layout.tsx` (5 l.) | `guardPage('finance','view')` |
| Server Action | `app/dashboard/(dashboard)/reports/actions.ts:11-206` | `getSalesReport` (laba, arus kas, metode bayar, top 10) |
| Server Action (PINDAH, bukan hapus) | `app/dashboard/(dashboard)/reports/actions.ts:208-238` | `getAuditLogs`, `getVoidLogs` — **dipakai `app/dashboard/(dashboard)/logs/page.tsx:4`** |
| Entri sidebar | `lib/permissions.ts:121` | `{ feature: 'finance', name: 'Laporan', href: '/dashboard/reports' }` |
| Middleware | `middleware.ts:29` | `'/dashboard/reports': rolesFor('finance','view')` |
| Judul topbar | `components/admin/topbar.tsx:28` | `'/dashboard/reports': 'Laporan'` |
| Beranda peran | `lib/permissions.ts:60` | `stakeholder → '/dashboard/reports'` harus diganti |
| Pintasan overview | `app/dashboard/overview/shortcuts.tsx:12-17` | kartu "Laporan — laba rugi, metode bayar" |
| Dashboard admin | `app/admin/(dashboard)/dashboard-content.tsx:394` | tautan "Buka laporan" ke `/dashboard/reports` |
| Fitur izin | `lib/permissions.ts:36` (`finance`) | dihapus setelah `logs` dipindah ke fitur sendiri |
| Tes | `tests/admin-ui.test.mts:18` | reports page di `ADMIN_FILES` |
| Dokumen | `docs/peta-aplikasi.md:39, 56`; `docs/glosarium.md:70`; `docs/audit-duplikasi.md:47` | |

### 1.3 Metrik bisnis (`/admin`) — HAPUS

| Jenis | Path / Lokasi | Bukti |
|---|---|---|
| Halaman | `app/admin/(dashboard)/page.tsx` (14 l.) | index grup route `(dashboard)` |
| Komponen | `app/admin/(dashboard)/dashboard-content.tsx` (400 l.) | kartu metrik, arus kas, metode bayar, transaksi terbaru, top 5 |
| Server Action | `app/admin/actions.ts` (251 l., seluruhnya) | `getAdminDashboard` |
| Grafik | `components/ui/chart.tsx` | satu-satunya pengimpor: `dashboard-content.tsx:8` |
| Dependensi | `recharts` di `package.json:30` | setelah chart.tsx hilang, tak ada pemakai lain |
| Entri sidebar | `lib/permissions.ts:91` | `{ feature:'approval', name:'Metrik bisnis', href:'/admin' }` |
| Judul topbar | `components/admin/topbar.tsx:13` | `'/admin': 'Metrik bisnis'` |
| Pintasan overview | `app/dashboard/overview/shortcuts.tsx:6-11` | kartu menuju `/admin` |
| Middleware | `middleware.ts:13` | `'/admin': ['admin']` — **TETAP** (prefix untuk `/admin/menus|orders|…`) |
| Dokumentasi | `docs/peta-aplikasi.md:31`; `docs/audit-duplikasi.md` | |

> Catatan: `/admin` sebagai URL akan menghasilkan 404 biasa setelah halaman indexnya dihapus. Aturan middleware `/admin` tetap dipakai sebagai prefix route lain.

### 1.4 Reservasi — HAPUS

| Jenis | Path / Lokasi | Bukti |
|---|---|---|
| Halaman | `app/dashboard/(dashboard)/reservations/page.tsx` (249 l.) | form, daftar, ubah status |
| Layout | `app/dashboard/(dashboard)/reservations/layout.tsx` (5 l.) | |
| Server Action | `app/dashboard/(dashboard)/tables/actions.ts:15-22, 90-272` | `requireReservation*`, `getAvailableTablesPublic`, `createReservation`, `getReservations`, `updateReservationStatus`, `deleteReservation`, `releaseExpiredReservations` |
| Entri sidebar | `lib/permissions.ts:104` | |
| Middleware | `middleware.ts:26` | |
| Judul topbar | `components/admin/topbar.tsx:21` | |
| Fitur izin | `lib/permissions.ts:28` (`reservations`) | |
| Skrip izin | `scripts/check-permissions.ts:23` | `{ feature: 'reservations', ... }` harus dihapus |
| Tabel | `reservations` + `reservations.is_demo` | jangan DROP |
| Kolom | `store_settings.reservation_grace_minutes` — `010:39` | tak dipakai setelah ini; komentar DEPRECATED |
| Nilai kolom | `tables.status = 'dipesan'` — `010:99-100` | tak lagi ditulis; kolom tetap |
| Seed | `scripts/seed-demo.sql:33, 38` | `DELETE FROM reservations WHERE is_demo` |
| Dokumen | `docs/peta-aplikasi.md:36, 51`; `docs/glosarium.md:69`; `docs/audit-duplikasi.md:41, 103` | |

### 1.5 Denah meja visual + split/gabung — SEDERHANAKAN / SEMBUNYIKAN

| Jenis | Path / Lokasi | Tindakan |
|---|---|---|
| Denah visual | `app/dashboard/(dashboard)/tables/page.tsx:50-52, 111-147, 275-333` | ganti grid per-area menjadi **daftar tabel**: nama, area, kapasitas, status, tombol QR/ubah/hapus. Tidak ada kartu berwarna per area. |
| Tombol Split | `tables/page.tsx:180-184, 233-243, 335-363` + `actions.ts:120-131` | sembunyikan; hapus komponen `SplitOrderItems` |
| Tombol Gabung | `tables/page.tsx:172-179, 245-270` + `actions.ts:133-145` | sembunyikan |
| Pindah meja | `tables/page.tsx:185-192, 202-231`; RPC `move_order_table` | **PERTAHANKAN** (keputusan lingkup) |
| Judul nav | `lib/permissions.ts:103` | "Meja & Tagihan" → **"Meja"** |
| Topbar | `components/admin/topbar.tsx:20` | "Denah Meja" → **"Meja"** |
| RPC | `split_order_bill`, `merge_order_bills` — `011_pos_rpcs.sql` | tidak dihapus; cabut `EXECUTE` |

### 1.6 Akibat lintas-fitur dari penghapusan

| Item | Bukti | Perlu diperbaiki |
|---|---|---|
| `finance` dipakai guard beranda | `app/dashboard/overview/page.tsx:12` `guardPage('finance','full')` | ganti ke `approval` |
| `finance` dipakai log audit | `app/dashboard/(dashboard)/logs/layout.tsx:4`, `reports/actions.ts:210, 226` | pindah ke fitur `auditLog` |
| `revalidatePath('/admin')` | `app/admin/(dashboard)/orders/actions.ts:71, 113` | hapus (halaman tiada) |
| Label status | `lib/labels.ts` | **tidak ada yang dihapus.** `PAYMENT_METHOD_LABEL`, `CHANNEL_LABEL`, `ORDER_STATUS_LABEL` justru dipakai dua halaman baru |

---

## 2. Ketergantungan dan tingkat risiko

| ID | Item | Dipakai oleh | Risiko | Alasan |
|---|---|---|---|---|
| D1 | `reports/actions.ts` — `getAuditLogs`, `getVoidLogs` | `logs/page.tsx:4` | **BERISIKO** | Menghapus file laporan tanpa memindah dua fungsi ini mematikan Log Audit. Urutan wajib: pindah dulu, build, baru hapus. |
| D2 | `finance` | beranda overview, log audit, expenses, reports, sidebar, middleware | **BERISIKO** | Satu kunci dipakai empat tempat. Hapus setelah penggantinya (`approval`, `auditLog`, `salesHistory`) ada. |
| D3 | `roleHome('stakeholder')` | `lib/permissions.ts:60`; `middleware.ts:190, 236`; login redirect | **BERISIKO** | Mengarah ke halaman yang dihapus = redirect loop saat login stakeholder. Ganti bersamaan. |
| D4 | `expenses` tabel | reports, dashboard admin, expenses UI | AMAN | Hanya dibaca; tidak ada trigger/foreign key dari tabel lain. |
| D5 | `shifts.total_cash/total_non_cash` | `close_shift` menulis; riwayat shift membaca | AMAN | Tidak bergantung pada laporan. |
| D6 | `close_shift` (ringkasan tutup shift) | `shifts/actions.ts:33-41`, `shifts/page.tsx:50-51` | AMAN | Mengembalikan `cash_difference`; halaman shift tetap ada. |
| D7 | `void_logs` | `process_void_with_pin` menulis; `getNeedsAttention` membaca; Log Audit membaca | AMAN | Dipertahankan penuh. |
| D8 | `move_order_table` | `tables/actions.ts:110` | AMAN | Tombol pindah dipertahankan. |
| D9 | `split_order_bill`, `merge_order_bills` | `tables/actions.ts:123,136` | AMAN setelah hide | Tak ada pemanggil lain; cabut EXECUTE tidak merusak data. |
| D10 | `create_pos_order` item loop | `pos/actions.ts:123`; `pos-cart.tsx` | **BERISIKO** | Akan diubah untuk `category_name`; tanda tangan parameter TIDAK boleh berubah. |
| D11 | `compute_item_price` | `create_pos_order`, `create_remote_order` | **BERISIKO** | Bila ditambah `category_name`, semua pembaca jsonb harus toleran. Kunci `price/base_price/menu_id/bundle_id` jangan diubah bentuknya. |
| D12 | `create_qr_order` | `app/api/orders/route.ts:35` | BERISIKO | Punya salinan logika harga sendiri (tidak memakai `compute_item_price`). Snapshot kategori harus ditambah manual di sini. |
| D13 | `menus` → `categories` join | backfill & snapshot | AMAN | FK `menus.category_id` nullable. |
| D14 | `order_items` tanpa indeks `order_id` | riwayat & top menu | **BERISIKO (performa)** | Tabel tumbuh; join per order akan sekuensial. Indeks wajib sebelum rilis. |
| D15 | `orders` tanpa indeks `created_at` | riwayat, top menu | **BERISIKO (performa)** | 10.000 order seed = sort penuh. Wajib indeks. |
| D16 | `tables.status = 'dipesan'` | tidak ada lagi penulis | AMAN | Kolom & CHECK tetap; hanya nilai tak terpakai. |
| D17 | `stakeholder` kehilangan akses | `PERMISSIONS` orders/kitchen/shiftHistory | **BERISIKO (kebijakan)** | Brief meminta stakeholder hanya melihat dua menu Penjualan. Middleware & sidebar turun otomatis dari `PERMISSIONS`, jadi tidak ada tautan mati, tetapi stakeholder kehilangan monitor shift. Perlu konfirmasi. |
| D18 | `chart.tsx` + `recharts` | hanya dashboard admin | AMAN | Hapus keduanya opsional; tak memengaruhi runtime bila ditinggal. |
| D19 | `/admin` index hilang | tautan mana pun ke `/admin` | AMAN setelah pembersihan | Middleware `/admin` tetap sebagai prefix. |
| D20 | `getAvailableTablesPublic` | hanya halaman reservasi | AMAN | Hapus bersamaan. |
| D21 | Seed demo `expenses`/`reservations` | `scripts/seed-demo.sql:31-40` | AMAN | Bagian itu ikut dihapus; `orders` demo tetap. |
| D22 | `public_orders_snapshot`, `cancel_customer_order`, `cancel_remote_order` | pelanggan (`/pesan`, `/order`) | AMAN | Tidak disentuh. |
| D23 | Xendit webhook & callback | `app/api/xendit/webhook`, `qr-webhook` | AMAN | Tidak disentuh — dilarang. |
| D24 | URL pelanggan | `/m/[token]`, `/order/[token]`, `/queue`, `/pesan` | AMAN | Dijaga oleh `tests/structure.test.mts`; tes itu **tidak** diubah. |

---

## 3. Rencana pensiun database tanpa DROP

Migration baru: `supabase/migrations/025_scope_narrowing.sql` (dijalankan manual).

### 3.1 Tandai deprecated (COMMENT ON, idempoten)

```sql
COMMENT ON TABLE public.expenses IS
  'DEPRECATED 025: modul pengeluaran dihapus dari aplikasi. Data disimpan untuk audit.';
COMMENT ON COLUMN public.expenses.is_demo IS 'DEPRECATED 025: tidak ada penulis baru.';

COMMENT ON TABLE public.reservations IS
  'DEPRECATED 025: modul reservasi dihapus dari aplikasi. Data disimpan untuk audit.';
COMMENT ON COLUMN public.reservations.is_demo IS 'DEPRECATED 025: tidak ada penulis baru.';

COMMENT ON COLUMN public.store_settings.reservation_grace_minutes IS
  'DEPRECATED 025: hanya dipakai modul reservasi yang dihapus.';

COMMENT ON COLUMN public.tables.status IS
  'Nilai ''dipesan'' tidak lagi ditulis sejak 025 (reservasi dihapus). ''kosong''/''terisi'' tetap valid.';
```

### 3.2 Cabut EXECUTE RPC yang tak lagi dipanggil

Hanya dua, keduanya murni UI-driven dan tidak menyentuh data historis:

```sql
REVOKE ALL ON FUNCTION public.split_order_bill(uuid, uuid[], uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_order_bills(uuid, uuid, uuid) FROM public, anon, authenticated;
COMMENT ON FUNCTION public.split_order_bill(uuid, uuid[], uuid) IS
  'DEPRECATED 025: tombol split disembunyikan. Fungsi & data tetap.';
COMMENT ON FUNCTION public.merge_order_bills(uuid, uuid, uuid) IS
  'DEPRECATED 025: tombol gabung disembunyikan. Fungsi & data tetap.';
```

`create_order` dan `expire_qr_payments` sudah dicabut di `022_deprecate_dead_rpcs.sql`; jangan diulang.

### 3.3 RPC yang WAJIB tetap berfungsi

| Kelompok | Fungsi |
|---|---|
| Pembuatan order | `create_qr_order`, `create_pos_order`, `create_remote_order` |
| Harga | `compute_item_price`, `calculate_tax` |
| Pembayaran | `settle_order_payment`, `settle_qr_payment`, `apply_payment_status` |
| Shift | `open_shift`, `close_shift`, `get_active_shift` |
| Open bill & kontrol | `approve_open_bill`, `append_open_bill_items`, `apply_discount_with_pin`, `process_void_with_pin`, `verify_admin_pin`, `set_admin_pin` |
| Operasional | `move_order_table`, `handoff_remote_order`, `cancel_customer_order`, `cancel_remote_order`, `public_orders_snapshot`, `update_store_settings`, `consume_rate_limit` |
| Cron / lifecycle | `release_scheduled_orders`, `expire_unclaimed_pickups`, `expire_stale_online_orders`, `log_activity`, `orders_sync_channel` (trigger), `custom_access_token_hook` (auth hook) |

Semua di atas tetap `SECURITY DEFINER`, `search_path = public, pg_temp`, dan `EXECUTE` hanya `service_role` — jangan mengubah grant lama saat menyentuh file migration (hanya fungsi baru yang diberi grant).

---

## 4. Rencana dua fitur baru

### 4.1 Snapshot `order_items.category_name`

**Alasan.** Kategori hari ini diturunkan dari `menus.category_id`. Menu bisa pindah kategori, berganti nama, atau dihapus — peringkat historis harus tetap mencerminkan kategori saat transaksi, bukan kategori sekarang.

**Kolom.** `order_items.category_name text` (nullable; diisi sejak migration).

**Backfill (sekali, dalam migration yang sama):**

```sql
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS category_name text;

UPDATE public.order_items oi
SET category_name = CASE
  WHEN oi.bundle_id IS NOT NULL THEN 'Paket Bundle'
  ELSE COALESCE(
    (SELECT c.name
       FROM public.menus m
       JOIN public.categories c ON c.id = m.category_id
      WHERE m.id = oi.menu_id),
    'Tanpa kategori')
END
WHERE oi.category_name IS NULL;
```

Tiga cabang: bundle → `'Paket Bundle'`; menu ada & berkategori → nama kategori; menu tanpa kategori / sudah dihapus → `'Tanpa kategori'`.

**Penulisan ke depan (3 RPC, tanda tangan parameter tidak berubah):**
- `compute_item_price`: tambahkan kunci `category_name` pada jsonb hasil (bundle → `'Paket Bundle'`; menu → `SELECT c.name FROM categories c JOIN menus m ...`). Pembaca lama mengabaikan kunci baru.
- `create_pos_order` & `create_remote_order`: `INSERT INTO order_items (..., category_name) VALUES (..., v_calc->>'category_name')`.
- `create_qr_order`: menambah `v_category_name` saat loop item (`SELECT c.name FROM categories c WHERE c.id = v_menu.category_id`), fallback `'Tanpa kategori'`.

**Indeks baru:**

```sql
CREATE INDEX IF NOT EXISTS idx_orders_created_at        ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_created   ON public.orders(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_by        ON public.orders(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id     ON public.order_items(order_id);
```

**Catatan.** `payments(order_id,status)` sudah ada (`015:20`). Indeks `orders(channel, order_status)` sudah ada (`021:41`). Jangan duplikasi.

### 4.2 "Riwayat Penjualan" — `/dashboard/history`

**Kebutuhan data.** `orders` (nomor, `created_at`, `channel`, `tables.name`, `customer_name`, `payment_status`, `order_status`, `total`, `discount_amount`, `tax_amount`, `created_by`, `customer_phone`) → `order_items` (nama, qty, `modifiers`, `notes`) → `payments` (metode, `shift_id`, `amount`, `status`) → `void_logs` (alasan, pemohon/penyetuju, waktu).

**Akses (ditegakkan di server, bukan hanya UI):**

| Peran | Cakupan |
|---|---|
| admin | semua order, semua kolom, ekspor CSV |
| kasir | hanya `orders.created_by = user.id` (order POS buatan sendiri); QR/online `created_by IS NULL` tidak terlihat |
| stakeholder | baca semua, nomor WA disamarkan (`maskPhone` di `lib/remote/phone.ts`), tanpa CSV |
| dapur | ditolak (`403` / redirect beranda) |

**Query.** Server Action `getSalesHistory({ from, to, status, method, channel, cashierId, q, page })`:
- filter rentang dalam zona `Asia/Jakarta` (batas hari dikonversi ke `timestamptz` +07:00),
- paginasi **offset** (`page`, 50 baris) dengan `count: 'exact'`,
- urut `created_at DESC`,
- pencarian `order_code ILIKE` / `customer_name ILIKE`,
- filter metode memakai `payments.method`, sehingga dipisah sebagai subquery `order_id IN (...)` agar tidak memotong item,
- ringkasan opsional (`count`, `sum(total)`) dihitung pada query yang sama; bisa dimatikan lewat flag UI.

**Panel detail.** Satu order: item + add-on (`modifiers` jsonb) + catatan, diskon, pajak, daftar `payments` (metode, `shift_id`, status), `void_logs`, tombol **Cetak ulang struk** memakai `lib/print/thermal.ts` yang sudah ada.

**Ekspor CSV.** Server Action `exportSalesHistoryCsv(filters)` → `requireFeature('salesHistory','full')` (admin saja), membangun CSV dari query tanpa paginasi (dibatasi 10.000 baris, beri tahu bila terpotong), `Content-Disposition: attachment`.

**Halaman.** `app/dashboard/(dashboard)/history/page.tsx` + `layout.tsx` (`guardPage('salesHistory','view')`) + `actions.ts`.

### 4.3 "Menu Terlaris" — `/dashboard/top-menu`

**RPC tunggal:**

```sql
CREATE OR REPLACE FUNCTION public.top_items_by_category(
  p_from timestamptz,
  p_to   timestamptz,
  p_limit int DEFAULT 5
) RETURNS TABLE (
  category_name text,
  menu_name     text,
  qty           bigint,
  rank          bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH totals AS (
    SELECT
      oi.category_name,
      oi.menu_name,
      SUM(oi.qty)::bigint AS qty
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.payment_status = 'paid'
      AND o.order_status NOT IN ('cancelled','expired')
      AND o.created_at >= p_from
      AND o.created_at <  p_to
      AND oi.category_name IS NOT NULL
    GROUP BY oi.category_name, oi.menu_name
  ),
  ranked AS (
    SELECT
      category_name,
      menu_name,
      qty,
      row_number() OVER (
        PARTITION BY category_name
        ORDER BY qty DESC, menu_name ASC
      ) AS rank
    FROM totals
  )
  SELECT category_name, menu_name, qty, rank
  FROM ranked
  WHERE rank <= p_limit
  ORDER BY category_name, rank;
$$;

REVOKE ALL ON FUNCTION public.top_items_by_category(timestamptz, timestamptz, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.top_items_by_category(timestamptz, timestamptz, int) TO service_role;
```

Tiebreak deterministik: `qty DESC, menu_name ASC`. Agregat per `(kategori, menu)` dihitung lebih dulu (`WITH totals`), baru diberi peringkat — sehingga `row_number()` tidak bergantung pada urutan baris fisik.

**Aturan bisnis.** Hanya `payment_status = 'paid'`; `order_status` selain `cancelled`/`expired`; bundle ikut sebagai kategori `'Paket Bundle'`; kategori tanpa data tidak ditampilkan; tiebreak nama A–Z.

**Periode.** Hari Ini, 7 Hari, 30 Hari, Bulan Ini, Kustom — dihitung di TS dengan `Asia/Jakarta`, lalu dikirim sebagai `[from, to)` `timestamptz`.

**Akses.** Route server (`app/dashboard/(dashboard)/top-menu/actions.ts`) melakukan `requireFeature('topMenu','view')` — admin & stakeholder. RPC sendiri tidak bisa dipanggil klien karena hanya `service_role`.

**Ringkasan Top 5 di beranda admin.** Memakai RPC dan komponen kartu yang sama; periode default "Hari Ini".

---

## 5. Tabel hasil

| ID | Item | Tindakan | Risiko | Urutan |
|---|---|---|---|---|
| R1 | Pindahkan `getAuditLogs`/`getVoidLogs` ke `logs/actions.ts`, ganti `finance` → `auditLog` | Ubah | Tinggi | 1 |
| R2 | Hapus halaman+layout+action laporan (`/dashboard/reports`) | Hapus | Sedang | 2 |
| R3 | Hapus halaman+action+komponen `/admin` (metrik), `chart.tsx`, `recharts` | Hapus | Rendah | 3 |
| R4 | Hapus halaman+layout+action+komponen pengeluaran | Hapus | Rendah | 4 |
| R5 | Hapus halaman+layout reservasi & seluruh Server Action-nya | Hapus | Rendah | 5 |
| R6 | Hapus `reservations` & `finance` dari `PERMISSIONS`; tambah `salesHistory`, `topMenu`, `auditLog` | Ubah | Tinggi | 6 |
| R7 | `roleHome('stakeholder')` → `/dashboard/history`; stakeholder hanya 2 menu Penjualan | Ubah | Tinggi | 7 |
| R8 | Sidebar: grup **Penjualan** (Riwayat, Menu Terlaris); hapus entri mati; rename "Meja" | Ubah | Sedang | 8 |
| R9 | Middleware: hapus 4 route mati, tambah `/dashboard/history`, `/dashboard/top-menu` | Ubah | Sedang | 9 |
| R10 | Topbar: hapus 5 judul, tambah 2 judul, rename Meja | Ubah | Rendah | 10 |
| R11 | Beranda overview: guard `approval`, pintasan baru (Riwayat, Menu Terlaris, Monitor) | Ubah | Sedang | 11 |
| R12 | Meja: denah kartu → daftar; sembunyikan Split/Gabung | Ubah | Sedang | 12 |
| R13 | Dashboard admin baru: hanya "Perlu Tindakan" + Top 5 + pintasan Riwayat (di `/dashboard/overview`, `/admin` dihapus) | Ubah | Sedang | 13 |
| R14 | Migration: `category_name` + backfill + 4 RPC + indeks + COMMENT DEPRECATED + REVOKE split/merge | Tambah | Tinggi | 14 |
| R15 | Halaman Riwayat Penjualan + aksi + CSV | Tambah | Tinggi | 15 |
| R16 | Halaman Menu Terlaris + RPC | Tambah | Sedang | 16 |
| R17 | Tes baru (404, filter/paginasi, peringkat, batas WIB, matriks akses, regresi POS/shift/void) | Tambah | Sedang | 17 |
| R18 | Seed demo dua halaman + bersihkan referensi `expenses`/`reservations` | Ubah | Rendah | 18 |
| R19 | Dokumen: `peta-aplikasi.md`, `glosarium.md`, `check-permissions.ts`, `tests/admin-ui.test.mts` | Ubah | Rendah | 19 |

### Pertanyaan keputusan

1. **R7 / D17** — Brief meminta stakeholder hanya melihat Riwayat & Menu Terlaris. Artinya stakeholder **kehilangan** Monitor Kasir, Riwayat Shift, Order Masuk, dan Layar Dapur yang sekarang ia lihat. Setuju?
2. **Beranda admin** — `/admin` dihapus. Beranda admin tetap di `/dashboard/overview` (sudah berisi "Perlu Tindakan"). Konfirmasi ini yang dimaksud "dashboard admin"?
3. **Batch/expired pada peringkat** — Brief menyebut eksklusi `cancelled`/`expired`/`void`. Status `tidak_diambil` (sudah bayar tapi tidak diambil) apakah ikut dihitung sebagai terjual?
4. **CSV** — Batas 10.000 baris per ekspor cukup? Dan apakah kolom nomor WA kasir/admin ikut terekspor penuh?
5. **Kasir di Riwayat** — Order QR meja & online tidak punya `created_by`, jadi tidak muncul untuk kasir. Apakah kasir juga boleh melihat order meja di mana ia yang melunasi (lewat `payments.confirmed_by`)?

**BERHENTI — menunggu persetujuan sebelum Fase 2.**
