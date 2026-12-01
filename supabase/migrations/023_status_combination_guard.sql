-- ============================================================
-- 023_status_combination_guard.sql
-- Menolak kombinasi status yang mustahil secara bisnis.
--
-- Data produksi sudah diverifikasi bersih sebelum migrasi ini dibuat
-- (hanya: completed+paid, pending+pending, expired+expired).
-- Tidak ada kolom atau tabel yang dihapus.
-- Aman dijalankan berulang.
-- ============================================================

-- 1. Pesanan yang sudah masuk dapur / selesai WAJIB sudah lunas.
--    Mencegah: preparing + pending, completed + pending, dll.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_paid_states_require_payment;
ALTER TABLE orders ADD CONSTRAINT orders_paid_states_require_payment
  CHECK (
    order_status NOT IN ('paid', 'accepted', 'preparing', 'ready', 'completed', 'tidak_diambil')
    OR payment_status = 'paid'
  );

-- 2. Kedaluwarsa harus konsisten di kedua kolom.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_expired_consistency;
ALTER TABLE orders ADD CONSTRAINT orders_expired_consistency
  CHECK (order_status <> 'expired' OR payment_status = 'expired');

-- 3. Pesanan yang dibatalkan tidak boleh kembali "belum bayar" bila sudah pernah
--    ditandai refund: refund_pending hanya sah untuk order yang tidak aktif.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_refund_not_active;
ALTER TABLE orders ADD CONSTRAINT orders_refund_not_active
  CHECK (
    payment_status <> 'refund_pending'
    OR order_status IN ('cancelled', 'expired', 'tidak_diambil')
  );

COMMENT ON CONSTRAINT orders_paid_states_require_payment ON orders IS
  'Status dapur hanya sah bila sudah lunas. Lihat docs/peta-aplikasi.md.';
COMMENT ON CONSTRAINT orders_expired_consistency ON orders IS
  'order_status=expired wajib payment_status=expired.';
COMMENT ON CONSTRAINT orders_refund_not_active ON orders IS
  'refund_pending hanya sah untuk pesanan yang tidak lagi aktif.';
