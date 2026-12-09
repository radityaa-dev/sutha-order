-- ============================================================
-- 029_tax_and_payment_ops.sql
-- 1) Pajak (tax_percentage) kini bisa diatur dari halaman Pengaturan:
--    update_store_settings menerima key 'tax_percentage' (0..20 persen).
--    Angka desimal diizinkan (mis. 1.5); pembulatan tetap di hitung order.
-- 2) Penyelesaian pembayaran bermasalah (refund_pending / amount_mismatch)
--    dipindah ke kasih admin: mark_problem_payment_resolved menutup payment
--    jadi 'refunded' atau 'paid', tercatat di activity_logs.
-- Aman dijalankan berulang; tidak ada kolom/tabel baru.
-- ============================================================

CREATE OR REPLACE FUNCTION update_store_settings(
  p_settings jsonb,
  p_actor uuid
) RETURNS jsonb AS $$
DECLARE
  v_current record;
  v_hours jsonb;
  v_day_key text;
  v_rule jsonb;
  v_keys text[];
BEGIN
  IF jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Pengaturan tidak valid';
  END IF;
  SELECT * INTO v_current FROM store_settings WHERE id = 1 FOR UPDATE;

  IF p_settings ? 'online_ordering_enabled' THEN
    IF jsonb_typeof(p_settings -> 'online_ordering_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'online_ordering_enabled harus boolean';
    END IF;
  END IF;

  IF p_settings ? 'opening_hours' THEN
    v_hours := p_settings -> 'opening_hours';
    IF jsonb_typeof(v_hours) <> 'object' THEN
      RAISE EXCEPTION 'opening_hours harus objek';
    END IF;
    FOR v_day_key, v_rule IN SELECT key, value FROM jsonb_each(v_hours)
    LOOP
      IF jsonb_typeof(v_rule) <> 'object'
         OR (v_rule ->> 'open') IS NULL
         OR (v_rule ->> 'close') IS NULL
         OR (v_rule ->> 'open') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         OR ((v_rule ->> 'close') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
             AND (v_rule ->> 'close') <> '24:00') THEN
        RAISE EXCEPTION 'opening_hours % tidak valid', v_day_key;
      END IF;
    END LOOP;
  END IF;

  IF p_settings ? 'max_active_online_orders' THEN
    IF jsonb_typeof(p_settings -> 'max_active_online_orders') <> 'number'
       OR (p_settings ->> 'max_active_online_orders')::numeric <> trunc((p_settings ->> 'max_active_online_orders')::numeric)
       OR (p_settings ->> 'max_active_online_orders')::int NOT BETWEEN 1 AND 200 THEN
      RAISE EXCEPTION 'max_active_online_orders harus 1..200';
    END IF;
  END IF;

  IF p_settings ? 'pickup_hold_minutes' THEN
    IF jsonb_typeof(p_settings -> 'pickup_hold_minutes') <> 'number'
       OR (p_settings ->> 'pickup_hold_minutes')::numeric <> trunc((p_settings ->> 'pickup_hold_minutes')::numeric)
       OR (p_settings ->> 'pickup_hold_minutes')::int NOT BETWEEN 1 AND 240 THEN
      RAISE EXCEPTION 'pickup_hold_minutes harus 1..240';
    END IF;
  END IF;

  IF p_settings ? 'prep_estimate_minutes' THEN
    IF jsonb_typeof(p_settings -> 'prep_estimate_minutes') <> 'number'
       OR (p_settings ->> 'prep_estimate_minutes')::numeric <> trunc((p_settings ->> 'prep_estimate_minutes')::numeric)
       OR (p_settings ->> 'prep_estimate_minutes')::int NOT BETWEEN 1 AND 240 THEN
      RAISE EXCEPTION 'prep_estimate_minutes harus 1..240';
    END IF;
  END IF;

  IF p_settings ? 'tax_percentage' THEN
    IF jsonb_typeof(p_settings -> 'tax_percentage') <> 'number'
       OR (p_settings ->> 'tax_percentage')::numeric NOT BETWEEN 0 AND 20 THEN
      RAISE EXCEPTION 'tax_percentage harus angka 0..20';
    END IF;
  END IF;

  v_keys := ARRAY(
    SELECT k FROM jsonb_object_keys(p_settings) AS t(k)
    WHERE k NOT IN (
      'online_ordering_enabled', 'opening_hours', 'max_active_online_orders',
      'pickup_hold_minutes', 'prep_estimate_minutes', 'tax_percentage'
    )
  );
  IF array_length(v_keys, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'Pengaturan tidak dikenal: %', array_to_string(v_keys, ', ');
  END IF;

  UPDATE store_settings
  SET online_ordering_enabled = CASE
        WHEN p_settings ? 'online_ordering_enabled' THEN (p_settings ->> 'online_ordering_enabled')::boolean
        ELSE online_ordering_enabled END,
      opening_hours = COALESCE(p_settings -> 'opening_hours', opening_hours),
      max_active_online_orders = CASE
        WHEN p_settings ? 'max_active_online_orders' THEN (p_settings ->> 'max_active_online_orders')::int
        ELSE max_active_online_orders END,
      pickup_hold_minutes = CASE
        WHEN p_settings ? 'pickup_hold_minutes' THEN (p_settings ->> 'pickup_hold_minutes')::int
        ELSE pickup_hold_minutes END,
      prep_estimate_minutes = CASE
        WHEN p_settings ? 'prep_estimate_minutes' THEN (p_settings ->> 'prep_estimate_minutes')::int
        ELSE prep_estimate_minutes END,
      tax_percentage = CASE
        WHEN p_settings ? 'tax_percentage' THEN (p_settings ->> 'tax_percentage')::numeric
        ELSE tax_percentage END
  WHERE id = 1;

  PERFORM log_activity(p_actor, 'remote_settings_updated', 'store_settings', '1',
    p_settings);

  SELECT * INTO v_current FROM store_settings WHERE id = 1;
  RETURN jsonb_build_object(
    'online_ordering_enabled', v_current.online_ordering_enabled,
    'opening_hours', v_current.opening_hours,
    'max_active_online_orders', v_current.max_active_online_orders,
    'pickup_hold_minutes', v_current.pickup_hold_minutes,
    'prep_estimate_minutes', v_current.prep_estimate_minutes,
    'tax_percentage', v_current.tax_percentage
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION update_store_settings(jsonb, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION update_store_settings(jsonb, uuid) TO service_role;

-- ---- penyelesaian pembayaran bermasalah (kasih admin) ----
-- Status 'refund_pending' (QRIS telat / order ditutup) dan 'amount_mismatch'
-- (nominal tidak cocok) perlu keputusan manusia: uang sudah masuk tapi
-- tidak bisa diproses otomatis. Admin menandai hasilnya di sini.
CREATE OR REPLACE FUNCTION mark_problem_payment_resolved(
  p_payment_id uuid,
  p_outcome text,
  p_note text,
  p_actor uuid
) RETURNS jsonb AS $$
DECLARE
  v_payment record;
  v_new_status text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = p_actor AND role = 'admin' AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Hanya admin yang dapat menyelesaikan pembayaran bermasalah';
  END IF;

  IF p_outcome NOT IN ('refunded', 'paid') THEN
    RAISE EXCEPTION 'Hasil harus refunded atau paid';
  END IF;

  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment tidak ditemukan'; END IF;

  IF v_payment.status NOT IN ('refund_pending', 'amount_mismatch') THEN
    RAISE EXCEPTION 'Payment tidak dalam status bermasalah';
  END IF;

  -- 'refunded': uang dikembalikan di luar aplikasi (transfer/manual), catat.
  -- 'paid': ternyata nominal benar / QRIS masuk sebelum tutup, order lanjut.
  v_new_status := p_outcome;

  UPDATE payments
  SET status = v_new_status,
      raw_payload = COALESCE(raw_payload, '{}'::jsonb) || jsonb_build_object(
        'resolution', p_outcome,
        'resolution_note', p_note,
        'resolved_at', now(),
        'resolved_by', p_actor
      )
  WHERE id = p_payment_id;

  IF p_outcome = 'paid' THEN
    UPDATE orders
    SET payment_status = 'paid'
    WHERE id = v_payment.order_id AND payment_status <> 'paid';
  END IF;

  PERFORM log_activity(p_actor, 'problem_payment_resolved', 'payment', p_payment_id::text,
    jsonb_build_object('outcome', p_outcome, 'note', p_note));

  RETURN jsonb_build_object('payment_id', p_payment_id, 'status', v_new_status);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION mark_problem_payment_resolved(uuid, text, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION mark_problem_payment_resolved(uuid, text, text, uuid) TO service_role;
