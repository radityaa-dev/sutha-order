-- ============================================================
-- 027_remove_stakeholder_role.sql
-- Peran "stakeholder" dihapus dari aplikasi.
--
-- TIDAK MENGHAPUS AKUN ATAU DATA. Akun lama dengan role stakeholder
-- dinonaktifkan (is_active = false) supaya tidak bisa masuk, dan CHECK
-- constraint diperketat agar role baru tidak bisa dibuat lagi.
--
-- Jalankan setelah 025/026. Idempoten.
-- ============================================================

-- 1. Nonaktifkan akun lama. Jejak audit tetap ada di user_profiles.
UPDATE public.user_profiles
SET is_active = false
WHERE role = 'stakeholder';

COMMENT ON COLUMN public.user_profiles.role IS
  'admin | kasir | dapur. Peran stakeholder dihapus di 027; akun lamanya dinonaktifkan, bukan dihapus.';

-- 2. Perketat CHECK constraint. Nama constraint dari 010 tidak eksplisit,
--    jadi dicari lewat definisinya alih-alih menebak nama.
DO $$
DECLARE
  v_name text;
BEGIN
  SELECT conname INTO v_name
  FROM pg_constraint
  WHERE conrelid = 'public.user_profiles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%stakeholder%';

  IF v_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.user_profiles DROP CONSTRAINT %I', v_name);
  END IF;

  ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
  -- Akun lama tetap menyimpan role lamanya sebagai jejak audit, jadi role di
  -- luar daftar baru hanya sah bila akunnya sudah dinonaktifkan. Tanpa klausa
  -- is_active, ADD CONSTRAINT akan gagal pada baris stakeholder yang baru
  -- dinonaktifkan di atas (23514).
  ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_role_check
    CHECK (role IN ('admin', 'kasir', 'dapur') OR is_active = false);
END $$;
