-- ============================================================
-- 022_deprecate_dead_rpcs.sql
-- Menandai & mencabut hak EXECUTE fungsi Postgres lama.
--
-- TIDAK MENGHAPUS APA PUN. Hanya:
--   1. memberi komentar "DEPRECATED" pada fungsinya
--   2. mencabut EXECUTE dari semua peran, lalu memberikannya kembali
--      HANYA ke service_role bila masih dipanggil kode
--
-- Jalankan setelah memastikan hasil audit-duplikasi.md §6.2 disetujui.
-- Aman dijalankan berulang.
-- ============================================================

-- ---------- 1. Mati total: tidak ada pemanggil TS dan tidak ada cron ----------

DO $$
BEGIN
  -- create_order(uuid, ...) digantikan create_qr_order / create_pos_order.
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'create_order') THEN
    EXECUTE $q$COMMENT ON FUNCTION public.create_order IS
      'DEPRECATED sejak 021: digantikan create_qr_order dan create_pos_order. Tidak ada pemanggil.'$q$;
  END IF;

  -- expire_qr_payments() tidak dipanggil TS maupun cron.
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'expire_qr_payments') THEN
    EXECUTE $q$COMMENT ON FUNCTION public.expire_qr_payments() IS
      'DEPRECATED: tidak dipanggil kode maupun cron. Digantikan expire_stale_online_orders.'$q$;
  END IF;
END $$;

-- Cabut EXECUTE dari semua peran untuk create_order (semua varian tanda tangan).
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM public;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- expire_qr_payments: cabut dari anon/authenticated (bila ada).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'expire_qr_payments') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.expire_qr_payments() FROM public, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.expire_qr_payments() TO service_role';
  END IF;
END $$;

-- ============================================================
-- CATATAN: settle_order_payment, settle_qr_payment, apply_payment_status,
-- create_qr_order, create_pos_order, append_open_bill_items MASIH DIPAKAI
-- (lihat audit-duplikasi.md §6.2). JANGAN dicabut.
-- ============================================================
