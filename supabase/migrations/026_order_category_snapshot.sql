-- ============================================================
-- 026_order_category_snapshot.sql
-- Mengisi order_items.category_name sejak baris dibuat.
--
-- Empat RPC diperbarui; TANDA TANGAN PARAMETER TIDAK BERUBAH
-- (REVOKE/GRANT identik dengan definisi sebelumnya):
--   compute_item_price      (011) — tambah kunci 'category_name'
--   create_pos_order        (017)
--   create_qr_order         (020)
--   create_remote_order     (021)
--
-- Jalankan setelah 025 (kolom category_name harus ada).
-- ============================================================

-- ------------------------------------------------------------
-- compute_item_price: tambah 'category_name' pada hasil.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION compute_item_price(
  p_menu_id uuid,
  p_option_ids uuid[],
  p_bundle_id uuid
) RETURNS jsonb AS $$
DECLARE
  v_menu record;
  v_bundle record;
  v_price int := 0;
  v_name text;
  v_base int := 0;
  v_category text := 'Tanpa kategori';
  v_modifiers jsonb := '[]'::jsonb;
  v_group record;
  v_opt record;
  v_selected_count int;
  v_selected_option_ids uuid[];
BEGIN
  -- Kasus BUNDLE
  IF p_bundle_id IS NOT NULL THEN
    SELECT * INTO v_bundle FROM bundles WHERE id = p_bundle_id AND is_active = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak tersedia'; END IF;
    RETURN jsonb_build_object(
      'price', v_bundle.price,
      'name', v_bundle.name,
      'base_price', v_bundle.price,
      'modifiers', '[]'::jsonb,
      'menu_id', NULL,
      'bundle_id', v_bundle.id,
      'category_name', 'Paket Bundle'
    );
  END IF;

  -- Kasus MENU (dengan modifier)
  IF p_menu_id IS NULL THEN
    RAISE EXCEPTION 'Item tidak memiliki menu maupun bundle';
  END IF;

  SELECT * INTO v_menu FROM menus WHERE id = p_menu_id AND is_available = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Menu tidak tersedia'; END IF;

  SELECT c.name INTO v_category
  FROM categories c
  WHERE c.id = v_menu.category_id;
  v_category := COALESCE(v_category, 'Tanpa kategori');

  v_price := v_menu.price;
  v_base := v_menu.price;
  v_name := v_menu.name;
  v_selected_option_ids := COALESCE(p_option_ids, ARRAY[]::uuid[]);

  FOR v_group IN
    SELECT mg.* FROM modifier_groups mg
    JOIN menu_modifier_groups mmg ON mg.id = mmg.group_id
    WHERE mmg.menu_id = p_menu_id
  LOOP
    SELECT count(*) INTO v_selected_count
    FROM modifier_options
    WHERE id = ANY(v_selected_option_ids) AND group_id = v_group.id AND is_available = true;

    IF v_group.is_required AND v_selected_count < COALESCE(v_group.min_select, 1) THEN
      RAISE EXCEPTION 'Menu % wajib memilih %', v_menu.name, v_group.name;
    END IF;
    IF v_group.max_select IS NOT NULL AND v_selected_count > v_group.max_select THEN
      RAISE EXCEPTION 'Menu % melebihi batas pilihan %', v_menu.name, v_group.name;
    END IF;

    FOR v_opt IN SELECT * FROM modifier_options
      WHERE id = ANY(v_selected_option_ids) AND group_id = v_group.id
    LOOP
      v_price := v_price + v_opt.price_delta;
      v_modifiers := v_modifiers || jsonb_build_object(
        'group_name', v_group.name,
        'option_name', v_opt.name,
        'price_delta', v_opt.price_delta
      );
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'price', v_price,
    'name', v_name,
    'base_price', v_base,
    'modifiers', v_modifiers,
    'menu_id', v_menu.id,
    'bundle_id', NULL,
    'category_name', v_category
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION compute_item_price(uuid, uuid[], uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION compute_item_price(uuid, uuid[], uuid) TO service_role;

-- ------------------------------------------------------------
-- create_pos_order: tulis category_name dari compute_item_price.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_pos_order(
    p_created_by uuid,
    p_table_id uuid,
    p_customer_name text,
    p_notes text,
    p_items jsonb,
    p_payment_mode text DEFAULT 'bayar_sekarang',
    p_serving_method text DEFAULT 'ambil_sendiri',
    p_settle_now boolean DEFAULT false,
    p_method text DEFAULT NULL,
    p_cash_received numeric DEFAULT NULL,
    p_discount_amount numeric DEFAULT 0,
    p_discount_reason text DEFAULT NULL,
    p_discount_approved_by uuid DEFAULT NULL
) RETURNS jsonb AS $$
DECLARE
    v_order_id uuid;
    v_order_code text;
    v_short int;
    v_item record;
    v_calc jsonb;
    v_price int;
    v_base int;
    v_total int := 0;
    v_tax_amount int := 0;
    v_item_total int;
    v_change numeric := 0;
    v_shift_id uuid;
    v_method text;
    v_found boolean := true;
    v_settle_payment_id uuid;
BEGIN
    IF p_settle_now AND p_method IS NOT NULL AND p_method <> 'xendit_online' THEN
        v_shift_id := get_active_shift(p_created_by);
        IF v_shift_id IS NULL THEN
            RAISE EXCEPTION 'Kasir tidak memiliki shift aktif. Buka shift terlebih dahulu.';
        END IF;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('sutha_short_' || to_char(now(), 'YYYYMMDD')));
    SELECT COALESCE(MAX(short_number), 0) + 1 INTO v_short
    FROM orders WHERE created_at::date = now()::date;

    WHILE v_found LOOP
        v_order_code := 'SC-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(md5(random()::text) from 1 for 4));
        SELECT EXISTS(SELECT 1 FROM orders WHERE order_code = v_order_code) INTO v_found;
    END LOOP;

    INSERT INTO orders (
        order_code, access_token, table_id, customer_name, notes,
        total, order_status, payment_status, short_number, order_source,
        serving_method, payment_mode, open_bill_status,
        discount_amount, discount_reason, discount_approved_by,
        created_by, accepted_at
    ) VALUES (
        v_order_code,
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        p_table_id, p_customer_name, p_notes,
        0,
        CASE WHEN p_payment_mode = 'open_bill' THEN 'accepted' ELSE 'pending' END,
        CASE WHEN p_payment_mode = 'open_bill' THEN 'pending' ELSE 'pending' END,
        v_short, 'pos_cashier', p_serving_method, p_payment_mode,
        CASE WHEN p_payment_mode = 'open_bill' THEN 'approved' ELSE 'none' END,
        COALESCE(p_discount_amount, 0), p_discount_reason, p_discount_approved_by,
        p_created_by,
        CASE WHEN p_payment_mode = 'open_bill' THEN now() ELSE NULL END
    )
    RETURNING id INTO v_order_id;

    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
        menu_id uuid, bundle_id uuid, qty int, notes text, option_ids uuid[]
    )
    LOOP
        v_calc := compute_item_price(
            NULLIF(v_item.menu_id::text, '')::uuid,
            COALESCE(v_item.option_ids, ARRAY[]::uuid[]),
            NULLIF(v_item.bundle_id::text, '')::uuid
        );
        v_price := (v_calc->>'price')::int;
        v_base := (v_calc->>'base_price')::int;

        INSERT INTO order_items (order_id, menu_id, bundle_id, menu_name, base_price, price, qty, notes, modifiers, category_name)
        VALUES (
            v_order_id,
            NULLIF(v_calc->>'menu_id', '')::uuid,
            NULLIF(v_calc->>'bundle_id', '')::uuid,
            v_calc->>'name',
            v_base,
            v_price,
            v_item.qty,
            v_item.notes,
            v_calc->'modifiers',
            v_calc->>'category_name'
        );

        v_item_total := v_price * v_item.qty;
        v_total := v_total + v_item_total;
    END LOOP;

    -- Terapkan diskon
    v_total := GREATEST(v_total - COALESCE(p_discount_amount, 0), 0);

    -- Hitung pajak 10%
    v_tax_amount := calculate_tax(v_total);

    UPDATE orders SET total = v_total + v_tax_amount, tax_amount = v_tax_amount WHERE id = v_order_id;

    IF p_settle_now THEN
        v_method := COALESCE(p_method, 'cash');
        if v_method = 'cash' then
            v_change := COALESCE(p_cash_received, 0) - (v_total + v_tax_amount);
        else
            v_change := 0;
        end if;

        INSERT INTO payments (order_id, transaction_id, amount, status, method, shift_id, confirmed_by, cash_received, change_amount, paid_at)
        VALUES (
            v_order_id,
            'POS-' || v_order_code || '-' || to_char(now(), 'HHMMSS'),
            v_total + v_tax_amount, 'paid', v_method, v_shift_id, p_created_by,
            CASE WHEN v_method = 'cash' THEN p_cash_received ELSE NULL END,
            CASE WHEN v_method = 'cash' THEN v_change ELSE NULL END,
            now()
        ) RETURNING id INTO v_settle_payment_id;

        UPDATE orders SET payment_status = 'paid', order_status = 'accepted', accepted_at = now()
        WHERE id = v_order_id;
    END IF;

    RETURN jsonb_build_object(
        'order_id', v_order_id,
        'order_code', v_order_code,
        'short_number', v_short,
        'total', v_total + v_tax_amount,
        'tax_amount', v_tax_amount,
        'change_amount', v_change,
        'open_bill_status', CASE WHEN p_payment_mode = 'open_bill' THEN 'approved' ELSE 'none' END
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION create_pos_order(uuid, uuid, text, text, jsonb, text, text, boolean, text, numeric, numeric, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_pos_order(uuid, uuid, text, text, jsonb, text, text, boolean, text, numeric, numeric, text, uuid) TO service_role;

-- ------------------------------------------------------------
-- create_qr_order: snapshot kategori per item.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_qr_order(
  p_table_token text,
  p_customer_name text,
  p_notes text,
  p_items jsonb,
  p_serving_method text DEFAULT 'ambil_sendiri',
  p_payment_mode text DEFAULT 'bayar_sekarang'
) RETURNS jsonb AS $$
DECLARE
  v_table_id uuid;
  v_order_id uuid;
  v_order_code text;
  v_access_token text;
  v_short int;
  v_item record;
  v_menu record;
  v_opt record;
  v_group record;
  v_total_amount int := 0;
  v_tax_amount int := 0;
  v_item_price int;
  v_category_name text;
  v_item_modifiers jsonb := '[]';
  v_selected_count int;
  v_found boolean := true;
  v_selected_option_ids uuid[];
BEGIN
  -- Customer TIDAK boleh membuat open bill.
  IF p_payment_mode NOT IN ('bayar_sekarang', 'tunai_kasir') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak tersedia untuk pemesanan meja';
  END IF;

  -- Penyajian customer: makan di tempat atau bungkus.
  IF p_serving_method NOT IN ('ambil_sendiri', 'antar_meja', 'antar_gedung') THEN
    RAISE EXCEPTION 'Jenis penyajian tidak valid';
  END IF;

  SELECT id INTO v_table_id FROM tables WHERE token = p_table_token AND is_active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meja tidak ditemukan'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('sutha_short_' || to_char(now(), 'YYYYMMDD')));
  SELECT COALESCE(MAX(short_number), 0) + 1 INTO v_short
  FROM orders WHERE created_at::date = now()::date;

  WHILE v_found LOOP
    v_order_code := 'SC-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(md5(random()::text) from 1 for 4));
    SELECT EXISTS(SELECT 1 FROM orders WHERE order_code = v_order_code) INTO v_found;
  END LOOP;

  v_access_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  INSERT INTO orders (
    order_code, access_token, table_id, customer_name, notes,
    total, tax_amount, order_status, payment_status, short_number, order_source,
    serving_method, payment_mode, open_bill_status
  ) VALUES (
    v_order_code, v_access_token, v_table_id, p_customer_name, p_notes,
    0, 0,
    CASE WHEN p_payment_mode = 'tunai_kasir' THEN 'menunggu_bayar_tunai' ELSE 'pending' END,
    'pending', v_short, 'qr_table',
    p_serving_method, p_payment_mode, 'none'
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
    menu_id uuid, qty int, notes text, option_ids uuid[]
  )
  LOOP
    SELECT * INTO v_menu FROM menus WHERE id = v_item.menu_id AND is_available = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Menu tidak tersedia'; END IF;

    SELECT c.name INTO v_category_name
    FROM categories c
    WHERE c.id = v_menu.category_id;
    v_category_name := COALESCE(v_category_name, 'Tanpa kategori');

    v_item_price := v_menu.price;
    v_item_modifiers := '[]'::jsonb;
    v_selected_option_ids := COALESCE(v_item.option_ids, '{}'::uuid[]);

    FOR v_group IN
      SELECT mg.* FROM modifier_groups mg
      JOIN menu_modifier_groups mmg ON mg.id = mmg.group_id
      WHERE mmg.menu_id = v_item.menu_id
    LOOP
      SELECT count(*) INTO v_selected_count
      FROM modifier_options
      WHERE id = ANY(v_selected_option_ids) AND group_id = v_group.id AND is_available = true;

      IF v_group.is_required AND v_selected_count < COALESCE(v_group.min_select, 1) THEN
        RAISE EXCEPTION 'Menu % wajib memilih %', v_menu.name, v_group.name;
      END IF;
      IF v_group.max_select IS NOT NULL AND v_selected_count > v_group.max_select THEN
        RAISE EXCEPTION 'Menu % melebihi batas pilihan %', v_menu.name, v_group.name;
      END IF;

      FOR v_opt IN SELECT * FROM modifier_options
        WHERE id = ANY(v_selected_option_ids) AND group_id = v_group.id
      LOOP
        v_item_price := v_item_price + v_opt.price_delta;
        v_item_modifiers := v_item_modifiers || jsonb_build_object(
          'group_name', v_group.name,
          'option_name', v_opt.name,
          'price_delta', v_opt.price_delta
        );
      END LOOP;
    END LOOP;

    INSERT INTO order_items (order_id, menu_id, menu_name, base_price, price, qty, notes, modifiers, category_name)
    VALUES (v_order_id, v_menu.id, v_menu.name, v_menu.price, v_item_price, v_item.qty, v_item.notes, v_item_modifiers, v_category_name);

    v_total_amount := v_total_amount + (v_item_price * v_item.qty);
  END LOOP;

  -- Pajak dari store_settings (default 0)
  SELECT COALESCE(tax_percentage, 0) INTO v_tax_amount FROM store_settings WHERE id = 1;
  v_tax_amount := ROUND(v_total_amount * v_tax_amount / 100);

  UPDATE orders SET total = v_total_amount + v_tax_amount, tax_amount = v_tax_amount WHERE id = v_order_id;

  RETURN jsonb_build_object(
    'order_code', v_order_code,
    'access_token', v_access_token,
    'short_number', v_short,
    'payment_mode', p_payment_mode,
    'total', v_total_amount + v_tax_amount,
    'tax_amount', v_tax_amount
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION create_qr_order(text, text, text, jsonb, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION create_qr_order(text, text, text, jsonb, text, text) TO service_role;

-- ------------------------------------------------------------
-- create_remote_order: snapshot kategori per item.
-- ------------------------------------------------------------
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
    INSERT INTO order_items (order_id, menu_id, menu_name, base_price, price, qty, notes, modifiers, category_name)
    VALUES (
      v_order_id,
      NULLIF(v_calc ->> 'menu_id', '')::uuid,
      v_calc ->> 'name',
      (v_calc ->> 'base_price')::int,
      v_price, v_item.qty, v_item.notes, v_calc -> 'modifiers', v_calc ->> 'category_name'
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
