-- ============================================================
-- 029_drop_dead_tables.sql
-- Bersihkan sisa modul yang sudah dihapus di 025.
--
-- Dua tabel dan satu kolom yang sudah lama DEPRECATED dan tidak
-- punya penulis maupun pembaca di kode aplikasi kini dihapus:
--   1. reservations                 (0 baris)
--   2. expenses                     (7 baris, semuanya is_demo=true — bukan data riil)
--   3. store_settings.reservation_grace_minutes (kolom mati, tak dibaca)
--   4. tables.status: nilai 'dipesan' keluar dari CHECK (tak pernah ditulis sejak 025).
--
-- void_logs TIDAK dihapus: masih dipakai POS (process_void_with_pin),
-- halaman logs, history, dan overview.
--
-- Idempoten: IF EXISTS di semua perintah DROP. Jalankan manual di SQL
-- editor Supabase setelah 028.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Hapus tabel. FK dari reservations ke tables (tables ← reservations)
--    dan user_profiles ikut hilang bersama tabelnya.
-- ------------------------------------------------------------
DROP TABLE IF EXISTS public.reservations;
DROP TABLE IF EXISTS public.expenses;

-- ------------------------------------------------------------
-- 2. Kolom pengaturan reservasi yang mati.
-- ------------------------------------------------------------
ALTER TABLE public.store_settings
  DROP COLUMN IF EXISTS reservation_grace_minutes;

-- ------------------------------------------------------------
-- 3. tables.status: buang 'dipesan' dari CHECK. Nama constraint tidak
--    eksplisit di 010, jadi dicari lewat definisinya (pola 027).
--    Guard untuk kasus nilai 'dipesan' masih ada di baris data: tidak ada,
--    diverifikasi saat audit, tapi tetap dijaga agar migrasi tak gagal.
-- ------------------------------------------------------------
DO $$
DECLARE
  v_name text;
BEGIN
  SELECT conname INTO v_name
  FROM pg_constraint
  WHERE conrelid = 'public.tables'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%dipesan%';

  IF v_name IS NOT NULL THEN
    UPDATE public.tables SET status = 'kosong' WHERE status = 'dipesan';
    EXECUTE format('ALTER TABLE public.tables DROP CONSTRAINT %I', v_name);
    ALTER TABLE public.tables ADD CONSTRAINT tables_status_check
      CHECK (status IN ('kosong', 'terisi'));
  END IF;
END $$;

COMMENT ON COLUMN public.tables.status IS
  'kosong | terisi. Nilai ''dipesan'' dihapus di 029 bersama modul reservasi.';

-- ------------------------------------------------------------
-- 4. Angkat komentar DEPRECATED pada split/gabung? TIDAK — RPC split_order_bill
--    dan merge_order_bills tetap dipensiunkan tanpa DROP (keputusan 025),
--    datanya masih mungkin diperlukan audit. Di luar lingkup migrasi ini.
-- ------------------------------------------------------------
