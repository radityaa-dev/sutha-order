-- ============================================================
-- 024_customer_flow_fixes.sql
-- FASE: alur pelanggan dua mode (meja & online) tanpa open bill.
--
-- Konteks: migration 020 sudah menambah 'tunai_kasir' dan menolak open bill
-- dari pelanggan, tetapi lima celah masih tersisa:
--
--   1. settle_order_payment selalu menutup order sebagai 'completed'. Pesanan
--      tunai pelanggan yang baru dibayar kasir langsung hilang dari dapur.
--      Harusnya: lunas -> 'paid', lalu dapur menerima seperti biasa.
--   2. Pesanan 'menunggu_bayar_tunai' tidak kedaluwarsa. Pesanan tunai
--      menggantung selamanya dan menahan meja.
--   3. cancel_remote_order menolak pesanan meja (channel <> 'remote').
--      Pelanggan mode meja tidak bisa membatalkan pesanannya sendiri.
--   4. Belum ada penyerahan terpadu untuk pesanan tunai (dapur selesai ->
--      kasir lunasi -> selesai).
--   5. Belum ada endpoint publik untuk membaca banyak pesanan sekaligus,
--      dibutuhkan halaman "Pesanan Saya" (daftar token di localStorage).
--
-- Semua perubahan idempoten. Tidak ada kolom, tabel, atau fungsi yang dihapus.
-- Jalankan manual di SQL editor Supabase.
-- ============================================================

-- ------------------------------------------------------------
-- 1. settle_order_payment: jangan paksa 'completed' untuk pesanan pelanggan.
--    Aturan baru:
--      - order 'menunggu_bayar_tunai'  -> 'paid' (masuk antrean dapur)
--      - order 'ready'                 -> 'completed' (kasir menutup tagihan)
--      - selain itu (open bill dll)    -> tetap 'completed' seperti sebelumnya
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION settle_order_payment(
  p_order_id uuid,
  p_method text,
  p_cash_received numeric,
  p_created_by uuid
) RETURNS jsonb AS $$
DECLARE
  v_order record;
  v_shift_id uuid;
  v_change numeric := 0;
  v_payment_id uuid;
  v_next_status text;
BEGIN
  IF p_method NOT IN ('cash', 'qris_manual', 'transfer', 'edc_card') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak valid';
  END IF;

  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order tidak ditemukan'; END IF;
  IF v_order.payment_status = 'paid' THEN RAISE EXCEPTION 'Order sudah lunas'; END IF;
  IF v_order.order_status = 'cancelled' THEN RAISE EXCEPTION 'Order dibatalkan, tidak bisa dilunasi'; END IF;
  IF v_order.order_status = 'expired' THEN RAISE EXCEPTION 'Order kedaluwarsa, tidak bisa dilunasi'; END IF;

  -- Shift aktif wajib untuk pembayaran yang diterima kasir
  v_shift_id := get_active_shift(p_created_by);
  IF v_shift_id IS NULL THEN
    RAISE EXCEPTION 'Kasir tidak memiliki shift aktif. Buka shift terlebih dahulu.';
  END IF;

  IF p_method = 'cash' AND p_cash_received IS NOT NULL THEN
    v_change := p_cash_received - v_order.total;
    IF v_change < 0 THEN RAISE EXCEPTION 'Uang diterima kurang dari total'; END IF;
  END IF;

  INSERT INTO payments (
    order_id, transaction_id, amount, status, method, shift_id,
    confirmed_by, cash_received, change_amount, paid_at
  ) VALUES (
    p_order_id,
    'POS-' || v_order.order_code || '-' || to_char(now(), 'HHMMSS'),
    v_order.total, 'paid', p_method, v_shift_id, p_created_by,
    CASE WHEN p_method = 'cash' THEN p_cash_received ELSE NULL END,
    CASE WHEN p_method = 'cash' THEN v_change ELSE NULL END,
    now()
  ) RETURNING id INTO v_payment_id;

  -- Pesanan tunai pelanggan baru dibayar: lempar ke dapur, bukan langsung selesai.
  -- Pesanan yang sudah 'ready' ditutup kasir menjadi selesai.
  v_next_status := CASE
    WHEN v_order.order_status = 'menunggu_bayar_tunai' THEN 'paid'
    WHEN v_order.order_status = 'ready' THEN 'completed'
    ELSE 'completed'
  END;

  UPDATE orders
  SET payment_status = 'paid',
      order_status = v_next_status,
      accepted_at = CASE
        WHEN v_next_status = 'paid' THEN COALESCE(accepted_at, now())
        ELSE accepted_at
      END,
      completed_at = CASE
        WHEN v_next_status = 'completed' THEN now()
        ELSE completed_at
      END
  WHERE id = p_order_id;

  PERFORM log_activity(p_created_by, 'settle_order', 'order', p_order_id::text,
    jsonb_build_object('method', p_method, 'total', v_order.total, 'change', v_change,
                       'next_status', v_next_status));

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'payment_id', v_payment_id,
    'total', v_order.total,
    'change', v_change,
    'method', p_method,
    'order_status', v_next_status
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION settle_order_payment(uuid, text, numeric, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION settle_order_payment(uuid, text, numeric, uuid) TO service_role;

-- ------------------------------------------------------------
-- 2. expire_stale_online_orders: sertakan 'menunggu_bayar_tunai'.
--    Pesanan tunai yang tidak dibayar sampai timeout harus kedaluwarsa,
--    sama seperti pesanan online. Tanpa ini, order menggantung selamanya
--    dan meja tetap terpakai.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION expire_stale_online_orders()
RETURNS int AS $$
DECLARE
  v_timeout int;
  v_count int;
BEGIN
  SELECT COALESCE(online_payment_timeout_minutes, 15) INTO v_timeout
  FROM store_settings WHERE id = 1;

  UPDATE orders
  SET payment_status = 'expired', order_status = 'expired'
  WHERE payment_status = 'pending'
    AND created_at < now() - (v_timeout || ' minutes')::interval
    AND (
      -- Pesanan pelanggan yang belum lunas, termasuk tunai di kasir.
      (order_source = 'qr_table'
       AND payment_mode IN ('bayar_sekarang', 'tunai_kasir')
       AND order_status IN ('pending', 'menunggu_bayar_tunai'))
      -- Pesanan online (remote) yang belum lunas.
      OR (channel = 'remote' AND order_status = 'pending')
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION expire_stale_online_orders() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION expire_stale_online_orders() TO service_role;

-- ------------------------------------------------------------
-- 3. cancel_remote_order -> cancel_customer_order.
--    Pelanggan boleh membatalkan pesanannya sendiri di kedua mode, selama
--    dapur belum mulai (pending / menunggu_bayar_tunai / scheduled / accepted).
--    Nama lama dipertahankan sebagai pembungkus agar pemanggil lama tetap jalan.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION cancel_customer_order(
  p_access_token text,
  p_reason text
) RETURNS jsonb AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO v_order FROM orders WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order tidak ditemukan'; END IF;

  IF v_order.order_status NOT IN ('pending', 'menunggu_bayar_tunai', 'scheduled', 'accepted') THEN
    RAISE EXCEPTION 'Pesanan sudah diproses dapur';
  END IF;

  IF v_order.payment_status = 'paid' THEN
    -- Sudah dibayar: tandai refund, jangan kembalikan dana otomatis.
    UPDATE payments SET status = 'refund_pending'
    WHERE order_id = v_order.id AND status = 'paid';
    PERFORM log_activity(NULL, 'customer_refund_pending', 'order', v_order.id::text,
      jsonb_build_object('order_code', v_order.order_code, 'reason', p_reason,
                         'channel', v_order.channel));
  END IF;

  UPDATE orders
  SET order_status = 'cancelled', completed_at = now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'refund_pending', v_order.payment_status = 'paid'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION cancel_customer_order(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancel_customer_order(text, text) TO service_role;

-- Nama lama tetap ada untuk pemanggil yang belum diperbarui.
CREATE OR REPLACE FUNCTION cancel_remote_order(
  p_access_token text,
  p_reason text
) RETURNS jsonb AS $$
BEGIN
  RETURN cancel_customer_order(p_access_token, p_reason);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION cancel_remote_order(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancel_remote_order(text, text) TO service_role;

-- ------------------------------------------------------------
-- 4. public_orders_snapshot: baca banyak pesanan sekaligus untuk "Pesanan Saya".
--    Halaman pelanggan menyimpan daftar access_token di perangkat, lalu
--    meminta status semuanya dalam satu panggilan.
--
--    Dibatasi ketat: hanya nomor pendek, status, mode, waktu, total.
--    TIDAK ada nama, nomor HP, atau item. Server menolak token yang tidak valid
--    dengan melewatkannya (bukan error), agar satu token rusak di localStorage
--    tidak mematikan seluruh daftar.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public_orders_snapshot(p_tokens text[])
RETURNS jsonb AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF p_tokens IS NULL OR array_length(p_tokens, 1) IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  IF array_length(p_tokens, 1) > 50 THEN
    RAISE EXCEPTION 'Terlalu banyak pesanan diminta';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      o.access_token,
      o.order_code,
      o.short_number,
      o.order_status,
      o.payment_status,
      o.payment_mode,
      COALESCE(o.channel, 'table_qr') AS channel,
      o.total,
      o.created_at,
      o.ready_at,
      o.pickup_code,
      o.scheduled_for,
      o.table_id
    FROM orders o
    WHERE o.access_token = ANY(p_tokens)
  ) x;

  RETURN v_rows;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public_orders_snapshot(text[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public_orders_snapshot(text[]) TO service_role;

-- ------------------------------------------------------------
-- 5. Jaga aturan status tetap konsisten.
--    023 mewajibkan status dapur hanya bila sudah lunas. 'menunggu_bayar_tunai'
--    belum lunas, jadi tidak boleh masuk daftar itu. Tidak ada perubahan.
-- ------------------------------------------------------------

COMMENT ON FUNCTION settle_order_payment(uuid, text, numeric, uuid) IS
  'Melunasi order. menunggu_bayar_tunai -> paid (masuk dapur); ready -> completed.';
COMMENT ON FUNCTION cancel_customer_order(text, text) IS
  'Pembatalan oleh pelanggan, kedua mode, sebelum dapur mulai. Bayar -> refund_pending.';
COMMENT ON FUNCTION public_orders_snapshot(text[]) IS
  'Snapshot publik untuk halaman Pesanan Saya. Tanpa nama, HP, atau item.';
