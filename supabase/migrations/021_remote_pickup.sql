-- ============================================================
-- 021_remote_pickup.sql
-- Remote pickup (pesan online): schema, store settings, RPC,
-- payment branching, lifecycle, and cron.
-- Semua objek dibuat idempoten; user menerapkan migration ini manual.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ---- orders columns and constraints
ALTER TABLE orders ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'table_qr';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS release_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_code char(4);

-- Aditif: belum pernah ada constraint channel sebelumnya, jadi cukup dijaga.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_channel_check' AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_channel_check
      CHECK (channel IN ('table_qr', 'remote', 'pos'));
  END IF;
END $$;

-- Pengganti: definisi lama (010/020) harus dibuang dulu.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_order_source_check;
ALTER TABLE orders ADD CONSTRAINT orders_order_source_check
  CHECK (order_source IN ('qr_table', 'pos_cashier', 'remote'));

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_order_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_order_status_check
  CHECK (order_status IN (
    'pending', 'paid', 'accepted', 'preparing', 'ready', 'completed',
    'cancelled', 'expired', 'menunggu_bayar_tunai', 'scheduled', 'tidak_diambil'
  ));

CREATE INDEX IF NOT EXISTS idx_orders_channel_status ON orders(channel, order_status);
CREATE INDEX IF NOT EXISTS idx_orders_release_at ON orders(release_at)
  WHERE order_status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_orders_pickup_code ON orders(pickup_code)
  WHERE pickup_code IS NOT NULL;

-- Backfill channel sebelum trigger dipasang.
UPDATE orders
SET channel = CASE
  WHEN order_source = 'pos_cashier' THEN 'pos'
  WHEN order_source = 'remote' THEN 'remote'
  ELSE 'table_qr'
END
WHERE channel = 'table_qr' AND order_source <> 'qr_table';

-- ---- store settings columns
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS online_ordering_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS opening_hours jsonb NOT NULL DEFAULT '{"senin":{"open":"08:00","close":"21:00"},"selasa":{"open":"08:00","close":"21:00"},"rabu":{"open":"08:00","close":"21:00"},"kamis":{"open":"08:00","close":"21:00"},"jumat":{"open":"08:00","close":"21:00"},"sabtu":{"open":"08:00","close":"21:00"},"minggu":{"open":"09:00","close":"18:00"}}'::jsonb;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS max_active_online_orders int NOT NULL DEFAULT 20;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS pickup_hold_minutes int NOT NULL DEFAULT 30;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS prep_estimate_minutes int NOT NULL DEFAULT 15;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_max_active_check' AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_max_active_check
      CHECK (max_active_online_orders BETWEEN 1 AND 200);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_pickup_hold_check' AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_pickup_hold_check
      CHECK (pickup_hold_minutes BETWEEN 1 AND 240);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_prep_estimate_check' AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings ADD CONSTRAINT store_settings_prep_estimate_check
      CHECK (prep_estimate_minutes BETWEEN 1 AND 240);
  END IF;
END $$;

-- ---- channel sync trigger
CREATE OR REPLACE FUNCTION orders_sync_channel() RETURNS trigger AS $$
BEGIN
  -- Channel remote eksplisit selalu menang; selain itu ikuti order_source.
  NEW.channel := CASE
    WHEN NEW.channel = 'remote' THEN 'remote'
    WHEN NEW.order_source = 'pos_cashier' THEN 'pos'
    WHEN NEW.order_source = 'remote' THEN 'remote'
    ELSE 'table_qr'
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION orders_sync_channel() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION orders_sync_channel() TO service_role;

DROP TRIGGER IF EXISTS orders_sync_channel_trigger ON orders;
CREATE TRIGGER orders_sync_channel_trigger
  BEFORE INSERT OR UPDATE OF order_source ON orders
  FOR EACH ROW EXECUTE FUNCTION orders_sync_channel();

-- ---- rate_limits table
CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  count int NOT NULL,
  window_start timestamptz NOT NULL
);
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
-- Sengaja tanpa policy: anon/authenticated tidak melihat baris apa pun.

-- ---- consume_rate_limit
CREATE OR REPLACE FUNCTION consume_rate_limit(
  p_key text,
  p_limit int,
  p_window_seconds int
) RETURNS jsonb AS $$
DECLARE
  v_now timestamptz := now();
  v_count int;
  v_window_start timestamptz;
  v_allowed boolean;
  v_limit int := GREATEST(COALESCE(p_limit, 0), 0);
  v_window int := GREATEST(COALESCE(p_window_seconds, 1), 1);
BEGIN
  IF p_key IS NULL THEN
    RAISE EXCEPTION 'Rate limit key wajib diisi';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_key));
  DELETE FROM rate_limits WHERE window_start < now() - interval '1 day';

  INSERT INTO rate_limits (key, count, window_start)
  VALUES (p_key, 1, v_now)
  ON CONFLICT (key) DO UPDATE
  SET count = CASE
        WHEN rate_limits.window_start <= v_now - (v_window || ' seconds')::interval THEN 1
        ELSE rate_limits.count + 1
      END,
      window_start = CASE
        WHEN rate_limits.window_start <= v_now - (v_window || ' seconds')::interval THEN v_now
        ELSE rate_limits.window_start
      END
  RETURNING count, window_start INTO v_count, v_window_start;

  v_allowed := v_count <= v_limit;
  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'remaining', GREATEST(v_limit - v_count, 0)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION consume_rate_limit(text, int, int) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION consume_rate_limit(text, int, int) TO service_role;

-- ---- create_remote_order
CREATE OR REPLACE FUNCTION create_remote_order(
  p_customer_name text,
  p_customer_phone text,
  p_notes text,
  p_items jsonb,
  p_pickup_mode text,
  p_scheduled_for timestamptz,
  p_client_key text
) RETURNS jsonb AS $$
DECLARE
  v_settings record;
  v_hours jsonb;
  v_day_name text;
  v_hours_rule jsonb;
  v_open_text text;
  v_close_text text;
  v_open_hour int;
  v_open_minute_field int;
  v_close_hour int;
  v_close_minute_field int;
  v_open_min int;
  v_close_min int;
  v_local_minute int;
  v_local_hour int;
  v_local_minute_field int;
  v_limit jsonb;
  v_active_count int;
  v_short int;
  v_order_code text;
  v_access_token text;
  v_pickup_code char(4);
  v_order_id uuid;
  v_item record;
  v_calc jsonb;
  v_price int;
  v_subtotal int := 0;
  v_tax int := 0;
  v_total int;
  v_estimate int;
  v_found boolean := true;
BEGIN
  -- Konfigurasi dikunci: kapasitas dan jam buka konsisten antar checkout paralel.
  SELECT * INTO v_settings FROM store_settings WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Toko tutup'; END IF;
  IF v_settings.online_ordering_enabled = false THEN
    RAISE EXCEPTION 'Pemesanan online dinonaktifkan';
  END IF;

  v_hours := v_settings.opening_hours;

  -- Jam kosong/NULL = buka tanpa batas (mirror isWithinHours di TS).
  IF v_hours IS NOT NULL AND jsonb_typeof(v_hours) = 'object' AND v_hours <> '{}'::jsonb THEN
    -- extract(dow) bebas locale: 0=minggu .. 6=sabtu.
    v_day_name := (ARRAY['minggu','senin','selasa','rabu','kamis','jumat','sabtu'])[
      extract(dow FROM now() AT TIME ZONE 'Asia/Jakarta')::int + 1
    ];
    IF v_day_name IS NULL THEN RAISE EXCEPTION 'Toko tutup'; END IF;
    -- Kunci hari tidak ada = tutup (bukan buka sepanjang hari).
    v_hours_rule := v_hours -> v_day_name;
    IF jsonb_typeof(v_hours_rule) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Toko tutup';
    END IF;
    v_open_text := v_hours_rule ->> 'open';
    v_close_text := v_hours_rule ->> 'close';
    IF v_open_text IS NULL OR v_close_text IS NULL
       OR v_open_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       OR (v_close_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND v_close_text <> '24:00') THEN
      RAISE EXCEPTION 'Toko tutup';
    END IF;
    v_open_hour := substring(v_open_text from 1 for 2)::int;
    v_open_minute_field := substring(v_open_text from 4 for 2)::int;
    IF v_close_text = '24:00' THEN
      v_close_hour := 24;
      v_close_minute_field := 0;
    ELSE
      v_close_hour := substring(v_close_text from 1 for 2)::int;
      v_close_minute_field := substring(v_close_text from 4 for 2)::int;
    END IF;
    v_open_min := v_open_hour * 60 + v_open_minute_field;
    v_close_min := v_close_hour * 60 + v_close_minute_field;
    v_local_hour := extract(hour FROM now() AT TIME ZONE 'Asia/Jakarta')::int;
    v_local_minute_field := extract(minute FROM now() AT TIME ZONE 'Asia/Jakarta')::int;
    v_local_minute := (CASE WHEN v_local_hour = 24 THEN 0 ELSE v_local_hour END) * 60 + v_local_minute_field;
    IF v_open_min > v_close_min THEN
      IF NOT (v_local_minute >= v_open_min OR v_local_minute < v_close_min) THEN
        RAISE EXCEPTION 'Toko tutup';
      END IF;
    ELSIF v_local_minute < v_open_min OR v_local_minute >= v_close_min THEN
      RAISE EXCEPTION 'Toko tutup';
    END IF;
  END IF;

  -- Batas otoritatif di dalam RPC (HTTP hanya pre-check).
  v_limit := consume_rate_limit(
    'remote_rpc:' || COALESCE(p_client_key, 'unknown'), 5, 60
  );
  IF (v_limit ->> 'allowed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Terlalu banyak permintaan';
  END IF;

  SELECT count(*) INTO v_active_count
  FROM orders
  WHERE channel = 'remote'
    AND order_status IN ('pending', 'paid', 'accepted', 'preparing', 'ready', 'scheduled')
    AND payment_status <> 'expired';
  IF v_active_count >= v_settings.max_active_online_orders THEN
    RAISE EXCEPTION 'Kapasitas pesanan online penuh';
  END IF;

  IF p_pickup_mode NOT IN ('asap', 'scheduled') THEN
    RAISE EXCEPTION 'Jenis pengambilan tidak valid';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Pesanan tidak boleh kosong';
  END IF;

  IF p_pickup_mode = 'asap' THEN
    IF p_scheduled_for IS NOT NULL THEN
      RAISE EXCEPTION 'Jadwal pengambilan tidak valid untuk ASAP';
    END IF;
  ELSE
    IF p_scheduled_for IS NULL OR NOT (p_scheduled_for >= now() + interval '20 minutes') THEN
      RAISE EXCEPTION 'Jadwal pengambilan harus minimal 20 menit dari sekarang';
    END IF;
    IF date_part('minute', p_scheduled_for AT TIME ZONE 'Asia/Jakarta')::int % 15 <> 0
       OR date_part('second', p_scheduled_for)::int <> 0
       OR date_part('microseconds', p_scheduled_for)::int <> 0 THEN
      RAISE EXCEPTION 'Jadwal pengambilan harus kelipatan 15 menit';
    END IF;

    -- Validasi jam buka memakai hari Jakarta dari slot, bukan hari sekarang.
    IF v_hours IS NOT NULL AND jsonb_typeof(v_hours) = 'object' AND v_hours <> '{}'::jsonb THEN
      v_day_name := (ARRAY['minggu','senin','selasa','rabu','kamis','jumat','sabtu'])[
        extract(dow FROM p_scheduled_for AT TIME ZONE 'Asia/Jakarta')::int + 1
      ];
      IF v_day_name IS NULL THEN RAISE EXCEPTION 'Jadwal pengambilan di luar jam buka'; END IF;
      v_hours_rule := v_hours -> v_day_name;
      IF jsonb_typeof(v_hours_rule) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Jadwal pengambilan di luar jam buka';
      END IF;
      v_open_text := v_hours_rule ->> 'open';
      v_close_text := v_hours_rule ->> 'close';
      IF v_open_text IS NULL OR v_close_text IS NULL
         OR v_open_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         OR (v_close_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND v_close_text <> '24:00') THEN
        RAISE EXCEPTION 'Jadwal pengambilan di luar jam buka';
      END IF;
      v_open_hour := substring(v_open_text from 1 for 2)::int;
      v_open_minute_field := substring(v_open_text from 4 for 2)::int;
      IF v_close_text = '24:00' THEN
        v_close_hour := 24;
        v_close_minute_field := 0;
      ELSE
        v_close_hour := substring(v_close_text from 1 for 2)::int;
        v_close_minute_field := substring(v_close_text from 4 for 2)::int;
      END IF;
      v_open_min := v_open_hour * 60 + v_open_minute_field;
      v_close_min := v_close_hour * 60 + v_close_minute_field;
      v_local_hour := extract(hour FROM p_scheduled_for AT TIME ZONE 'Asia/Jakarta')::int;
      v_local_minute_field := extract(minute FROM p_scheduled_for AT TIME ZONE 'Asia/Jakarta')::int;
      v_local_minute := (CASE WHEN v_local_hour = 24 THEN 0 ELSE v_local_hour END) * 60 + v_local_minute_field;
      IF v_open_min > v_close_min THEN
        IF NOT (v_local_minute >= v_open_min OR v_local_minute < v_close_min) THEN
          RAISE EXCEPTION 'Jadwal pengambilan di luar jam buka';
        END IF;
      ELSIF v_local_minute < v_open_min OR v_local_minute >= v_close_min THEN
        RAISE EXCEPTION 'Jadwal pengambilan di luar jam buka';
      END IF;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('sutha_short_' || to_char(now(), 'YYYYMMDD')));
  SELECT COALESCE(MAX(short_number), 0) + 1 INTO v_short
  FROM orders WHERE created_at::date = now()::date;

  WHILE v_found LOOP
    v_order_code := 'SC-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(md5(random()::text) from 1 for 4));
    SELECT EXISTS(SELECT 1 FROM orders WHERE order_code = v_order_code) INTO v_found;
  END LOOP;

  v_access_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_pickup_code := lpad((floor(random()*10000))::int::text, 4, '0');

  INSERT INTO orders (
    order_code, access_token, channel, order_source, customer_name, customer_phone, notes,
    table_id, total, tax_amount, order_status, payment_status, short_number,
    serving_method, payment_mode, open_bill_status, scheduled_for, release_at, pickup_code
  ) VALUES (
    v_order_code, v_access_token, 'remote', 'remote', p_customer_name, p_customer_phone, p_notes,
    NULL, 0, 0, 'pending', 'pending', v_short,
    'ambil_sendiri', 'bayar_sekarang', 'none', p_scheduled_for,
    CASE WHEN p_scheduled_for IS NULL THEN NULL ELSE p_scheduled_for - interval '20 minutes' END,
    v_pickup_code
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(COALESCE(p_items, '[]'::jsonb)) AS x(
    menu_id uuid, qty int, notes text, option_ids uuid[]
  )
  LOOP
    IF v_item.qty IS NULL OR v_item.qty < 1 THEN
      RAISE EXCEPTION 'Jumlah item tidak valid';
    END IF;
    v_calc := compute_item_price(v_item.menu_id, v_item.option_ids, NULL);
    v_price := (v_calc ->> 'price')::int;
    INSERT INTO order_items (order_id, menu_id, menu_name, base_price, price, qty, notes, modifiers)
    VALUES (
      v_order_id,
      NULLIF(v_calc ->> 'menu_id', '')::uuid,
      v_calc ->> 'name',
      (v_calc ->> 'base_price')::int,
      v_price, v_item.qty, v_item.notes, v_calc -> 'modifiers'
    );
    v_subtotal := v_subtotal + v_price * v_item.qty;
  END LOOP;

  v_tax := ROUND(v_subtotal * COALESCE(v_settings.tax_percentage, 0) / 100);
  v_total := v_subtotal + v_tax;
  UPDATE orders SET total = v_total, tax_amount = v_tax WHERE id = v_order_id;

  v_estimate := LEAST(90, COALESCE(v_settings.prep_estimate_minutes, 15) + 2 * v_active_count);
  RETURN jsonb_build_object(
    'order_code', v_order_code,
    'access_token', v_access_token,
    'short_number', v_short,
    'total', v_total,
    'tax_amount', v_tax,
    'pickup_code', v_pickup_code,
    'estimated_minutes', v_estimate
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION create_remote_order(text, text, text, jsonb, text, timestamptz, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_remote_order(text, text, text, jsonb, text, timestamptz, text) TO service_role;

-- ---- apply_payment_status: status, amount invariant, remote branches
CREATE OR REPLACE FUNCTION apply_payment_status(
  p_invoice_id text,
  p_status text,
  p_amount int,
  p_method text,
  p_paid_at timestamptz,
  p_payload jsonb
) RETURNS text AS $$
DECLARE
  v_current_status text;
  v_order_id uuid;
  v_order record;
  v_sum_price_qty numeric;
  v_expected numeric;
BEGIN
  SELECT order_id, status INTO v_order_id, v_current_status
  FROM payments WHERE transaction_id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_current_status = 'paid' THEN RETURN 'noop'; END IF;

  -- Status gagal/expired: hanya payment yang berubah, order tidak disentuh.
  IF upper(COALESCE(p_status, '')) NOT IN ('PAID', 'SETTLED') THEN
    UPDATE payments
    SET status = CASE WHEN upper(COALESCE(p_status, '')) = 'EXPIRED' THEN 'expired' ELSE 'failed' END,
        raw_payload = p_payload
    WHERE transaction_id = p_invoice_id;
    RETURN 'updated';
  END IF;

  SELECT * INTO v_order FROM orders WHERE id = v_order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;

  SELECT COALESCE(SUM(price * qty), 0) INTO v_sum_price_qty
  FROM order_items WHERE order_id = v_order_id;

  v_expected := COALESCE(v_sum_price_qty,0) + COALESCE(v_order.tax_amount,0) - COALESCE(v_order.discount_amount,0);

  IF p_amount <> v_order.total OR v_order.total <> v_expected THEN
    UPDATE payments SET status = 'amount_mismatch', raw_payload = p_payload
    WHERE transaction_id = p_invoice_id;
    RETURN 'amount_mismatch';
  END IF;

  UPDATE payments
  SET status = 'paid', amount = p_amount, raw_payload = p_payload, paid_at = p_paid_at
  WHERE transaction_id = p_invoice_id;

  -- Pembayaran terlambat pada order remote yang sudah ditutup: refund, jangan ke dapur.
  IF v_order.channel = 'remote'
     AND v_order.order_status IN ('cancelled', 'expired', 'tidak_diambil') THEN
    UPDATE payments SET status = 'refund_pending' WHERE transaction_id = p_invoice_id;
    PERFORM log_activity(NULL, 'remote_late_payment', 'order', v_order.id::text,
      jsonb_build_object('order_code', v_order.order_code, 'amount', p_amount));
    RETURN 'refund_pending';
  END IF;

  IF v_order.channel = 'remote' AND v_order.scheduled_for IS NOT NULL THEN
    UPDATE orders SET payment_status = 'paid', order_status = 'scheduled' WHERE id = v_order_id;
  ELSE
    UPDATE orders
    SET payment_status = 'paid',
        order_status = 'accepted',
        accepted_at = COALESCE(accepted_at, now())
    WHERE id = v_order_id;
  END IF;

  RETURN 'updated';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION apply_payment_status(text, text, int, text, timestamptz, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION apply_payment_status(text, text, int, text, timestamptz, jsonb) TO service_role;

-- ---- expire_stale_online_orders: sertakan remote pending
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
  WHERE (
      (order_source = 'qr_table'
       AND payment_mode IN ('bayar_sekarang', 'tunai_kasir'))
      OR (channel = 'remote' AND payment_status = 'pending')
    )
    AND payment_status = 'pending'
    AND created_at < now() - (v_timeout || ' minutes')::interval;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION expire_stale_online_orders() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION expire_stale_online_orders() TO service_role;

-- ---- release_scheduled_orders
CREATE OR REPLACE FUNCTION release_scheduled_orders()
RETURNS int AS $$
DECLARE
  v_count int;
BEGIN
  UPDATE orders
  SET order_status = 'accepted',
      accepted_at = COALESCE(accepted_at, now())
  WHERE channel = 'remote'
    AND order_status = 'scheduled'
    AND payment_status = 'paid'
    AND release_at <= now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION release_scheduled_orders() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION release_scheduled_orders() TO service_role;

-- ---- expire_unclaimed_pickups
CREATE OR REPLACE FUNCTION expire_unclaimed_pickups()
RETURNS int AS $$
DECLARE
  v_hold_minutes int;
  v_order record;
  v_count int := 0;
BEGIN
  SELECT COALESCE(pickup_hold_minutes, 30) INTO v_hold_minutes
  FROM store_settings WHERE id = 1;

  FOR v_order IN
    SELECT id, order_code FROM orders
    WHERE channel = 'remote'
      AND order_status = 'ready'
      AND ready_at IS NOT NULL
      AND ready_at < now() - (v_hold_minutes || ' minutes')::interval
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE orders
    SET order_status = 'tidak_diambil', completed_at = now()
    WHERE id = v_order.id;

    PERFORM log_activity(NULL, 'remote_unclaimed', 'order', v_order.id::text,
      jsonb_build_object(
        'order_id', v_order.id,
        'order_code', v_order.order_code,
        'hold_minutes', v_hold_minutes
      ));
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION expire_unclaimed_pickups() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION expire_unclaimed_pickups() TO service_role;

-- ---- handoff_remote_order
CREATE OR REPLACE FUNCTION handoff_remote_order(
  p_order_id uuid,
  p_pickup_code text,
  p_actor uuid
) RETURNS jsonb AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order tidak ditemukan'; END IF;
  IF v_order.channel <> 'remote' OR v_order.order_status <> 'ready' THEN
    RAISE EXCEPTION 'Order tidak siap diambil';
  END IF;
  IF p_pickup_code IS NULL
     OR v_order.pickup_code IS NULL
     OR v_order.pickup_code::text <> p_pickup_code THEN
    RAISE EXCEPTION 'Kode ambil salah';
  END IF;

  UPDATE orders
  SET order_status = 'completed', completed_at = now()
  WHERE id = p_order_id;

  PERFORM log_activity(p_actor, 'remote_handoff', 'order', p_order_id::text,
    jsonb_build_object('order_code', v_order.order_code));

  RETURN jsonb_build_object('order_id', p_order_id, 'order_code', v_order.order_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION handoff_remote_order(uuid, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION handoff_remote_order(uuid, text, uuid) TO service_role;

-- ---- cancel_remote_order
CREATE OR REPLACE FUNCTION cancel_remote_order(
  p_access_token text,
  p_reason text
) RETURNS jsonb AS $$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO v_order FROM orders WHERE access_token = p_access_token FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order tidak ditemukan'; END IF;
  IF v_order.channel <> 'remote'
     OR v_order.order_status NOT IN ('pending', 'scheduled', 'accepted') THEN
    RAISE EXCEPTION 'Pesanan sudah diproses dapur';
  END IF;

  IF v_order.payment_status = 'paid' THEN
    UPDATE payments SET status = 'refund_pending'
    WHERE order_id = v_order.id AND status = 'paid';
    PERFORM log_activity(NULL, 'remote_refund_pending', 'order', v_order.id::text,
      jsonb_build_object('order_code', v_order.order_code, 'reason', p_reason));
  END IF;

  UPDATE orders
  SET order_status = 'cancelled', completed_at = now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object('order_id', v_order.id, 'order_code', v_order.order_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION cancel_remote_order(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancel_remote_order(text, text) TO service_role;

-- ---- update_store_settings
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

  v_keys := ARRAY(
    SELECT k FROM jsonb_object_keys(p_settings) AS t(k)
    WHERE k NOT IN (
      'online_ordering_enabled', 'opening_hours', 'max_active_online_orders',
      'pickup_hold_minutes', 'prep_estimate_minutes'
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
        ELSE prep_estimate_minutes END
  WHERE id = 1;

  PERFORM log_activity(p_actor, 'remote_settings_updated', 'store_settings', '1',
    p_settings);

  SELECT * INTO v_current FROM store_settings WHERE id = 1;
  RETURN jsonb_build_object(
    'online_ordering_enabled', v_current.online_ordering_enabled,
    'opening_hours', v_current.opening_hours,
    'max_active_online_orders', v_current.max_active_online_orders,
    'pickup_hold_minutes', v_current.pickup_hold_minutes,
    'prep_estimate_minutes', v_current.prep_estimate_minutes
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION update_store_settings(jsonb, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION update_store_settings(jsonb, uuid) TO service_role;

-- ---- cron jobs (idempoten)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'release-scheduled-orders') THEN
    PERFORM cron.schedule(
      'release-scheduled-orders',
      '*/1 * * * *',
      'SELECT release_scheduled_orders()'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-unclaimed-pickups') THEN
    PERFORM cron.schedule(
      'expire-unclaimed-pickups',
      '*/5 * * * *',
      'SELECT expire_unclaimed_pickups()'
    );
  END IF;
END $$;
