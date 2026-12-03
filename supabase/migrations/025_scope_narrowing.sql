-- ============================================================
-- 025_scope_narrowing.sql
-- Penyempitan lingkup menjadi POS penjualan.
--
--  1. order_items.category_name — snapshot kategori saat transaksi.
--  2. Backfill data lama (bundle -> 'Paket Bundle', menu hilang -> 'Tanpa kategori').
--  3. Indeks untuk Riwayat Penjualan dan Menu Terlaris.
--  4. RPC top_items_by_category (SECURITY DEFINER).
--  5. Pensiun tanpa DROP: COMMENT 'DEPRECATED' + cabut EXECUTE split/gabung.
--
-- TIDAK MENGHAPUS TABEL, KOLOM, ATAU DATA.
-- Idempoten: aman dijalankan berulang.
-- Jalankan manual di SQL editor Supabase.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Snapshot kategori pada order_items
-- ------------------------------------------------------------
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS category_name text;

COMMENT ON COLUMN public.order_items.category_name IS
  'Snapshot kategori saat transaksi. Bundle = ''Paket Bundle''; menu tanpa kategori/hilang = ''Tanpa kategori''.';

-- ------------------------------------------------------------
-- 2. Backfill baris lama. Hanya baris yang belum punya snapshot.
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 3. Indeks untuk riwayat & peringkat.
--    payments(order_id,status) sudah ada di 015.
--    orders(channel,order_status) sudah ada di 021.
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_created_at
  ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_created
  ON public.orders(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_by
  ON public.orders(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON public.order_items(order_id);

-- ------------------------------------------------------------
-- 4. Peringkat menu per kategori, satu RPC untuk dua halaman.
--    Hanya order lunas dan tidak batal/kedaluwarsa.
--    Tiebreak: qty DESC, nama menu A-Z.
-- ------------------------------------------------------------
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
      AND o.order_status NOT IN ('cancelled', 'expired')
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
  WHERE rank <= GREATEST(p_limit, 1)
  ORDER BY category_name, rank;
$$;

REVOKE ALL ON FUNCTION public.top_items_by_category(timestamptz, timestamptz, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.top_items_by_category(timestamptz, timestamptz, int) TO service_role;

COMMENT ON FUNCTION public.top_items_by_category(timestamptz, timestamptz, int) IS
  'Top menu per kategori (porsi terjual). Hanya payment_status=paid dan order_status bukan cancelled/expired.';

-- ------------------------------------------------------------
-- 5. Pensiun tanpa DROP
-- ------------------------------------------------------------
COMMENT ON TABLE public.expenses IS
  'DEPRECATED 025: modul pengeluaran dihapus dari aplikasi. Data disimpan untuk audit.';
COMMENT ON COLUMN public.expenses.is_demo IS
  'DEPRECATED 025: tidak ada penulis baru.';

COMMENT ON TABLE public.reservations IS
  'DEPRECATED 025: modul reservasi dihapus dari aplikasi. Data disimpan untuk audit.';
COMMENT ON COLUMN public.reservations.is_demo IS
  'DEPRECATED 025: tidak ada penulis baru.';

COMMENT ON COLUMN public.store_settings.reservation_grace_minutes IS
  'DEPRECATED 025: hanya dipakai modul reservasi yang dihapus.';
COMMENT ON COLUMN public.tables.status IS
  'Nilai ''dipesan'' tidak lagi ditulis sejak 025 (reservasi dihapus). ''kosong''/''terisi'' tetap valid.';

-- Split/gabung disembunyikan dari UI. Fungsi dan data tetap; hanya EXECUTE dicabut.
REVOKE ALL ON FUNCTION public.split_order_bill(uuid, uuid[], uuid) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.merge_order_bills(uuid, uuid, uuid) FROM public, anon, authenticated;

COMMENT ON FUNCTION public.split_order_bill(uuid, uuid[], uuid) IS
  'DEPRECATED 025: tombol split disembunyikan. Fungsi & data tetap.';
COMMENT ON FUNCTION public.merge_order_bills(uuid, uuid, uuid) IS
  'DEPRECATED 025: tombol gabung disembunyikan. Fungsi & data tetap.';
