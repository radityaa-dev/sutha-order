-- ============================================================
-- 020_customer_cash_payment.sql
-- FASE: Wireframe pelanggan — hilangkan open bill dari customer,
-- tambah pembayaran tunai di kasir yang BUKAN open bill.
-- ============================================================

-- Perluas payment_mode: 'tunai_kasir' = customer bayar tunai ke kasir.
-- 'open_bill' sengaja TIDAK dihapus dari constraint karena masih dipakai POS kasir.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_mode_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_mode_check
  CHECK (payment_mode IN ('bayar_sekarang', 'open_bill', 'tunai_kasir'));

-- Status order baru untuk tunai: 'menunggu_bayar_tunai'
-- (tidak masuk dapur sampai kasir melunasi).
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_order_status_check;
DO $$
BEGIN
  -- Beberapa instalasi tidak punya constraint ini; cek dulu sebelum menambah.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_order_status_check' AND conrelid = 'orders'::regclass
  ) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_order_status_check
      CHECK (order_status IN (
        'pending', 'paid', 'accepted', 'preparing', 'ready', 'completed',
        'cancelled', 'expired', 'menunggu_bayar_tunai'
      ));
  END IF;
END $$;

-- ------------------------------------------------------------
-- create_qr_order: customer hanya boleh bayar_sekarang / tunai_kasir.
-- Menolak open_bill (khusus POS kasir).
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

    INSERT INTO order_items (order_id, menu_id, menu_name, base_price, price, qty, notes, modifiers)
    VALUES (v_order_id, v_menu.id, v_menu.name, v_menu.price, v_item_price, v_item.qty, v_item.notes, v_item_modifiers);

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
-- append_open_bill_items: TOLAK order dari customer (qr_table).
-- Fungsi ini khusus open bill POS kasir.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION append_open_bill_items(
  p_order_token text DEFAULT NULL,
  p_order_id uuid DEFAULT NULL,
  p_items jsonb DEFAULT NULL,
  p_created_by uuid DEFAULT NULL
) RETURNS jsonb AS $$
DECLARE
  v_order record;
BEGIN
  IF p_order_token IS NOT NULL THEN
    SELECT * INTO v_order FROM orders WHERE access_token = p_order_token FOR UPDATE;
  ELSE
    SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  END IF;

  IF NOT FOUND THEN RAISE EXCEPTION 'Order tidak ditemukan'; END IF;

  -- Customer tidak boleh menambah item lewat jalur open bill.
  IF v_order.order_source = 'qr_table' THEN
    RAISE EXCEPTION 'Penambahan item hanya tersedia untuk pesanan kasir';
  END IF;

  IF v_order.payment_mode <> 'open_bill' THEN
    RAISE EXCEPTION 'Bukan order open bill';
  END IF;
  IF v_order.open_bill_status <> 'approved' THEN
    RAISE EXCEPTION 'Open bill belum disetujui';
  END IF;
  IF v_order.payment_status = 'paid' THEN
    RAISE EXCEPTION 'Open bill sudah lunas';
  END IF;

  -- Item ditambahkan via RPC compute_item_price
  DECLARE v_item record; v_calc jsonb; v_price int;
  BEGIN
    FOR v_item IN SELECT * FROM jsonb_to_recordset(COALESCE(p_items, '[]'::jsonb)) AS x(
      menu_id uuid, bundle_id uuid, qty int, notes text, option_ids uuid[]
    )
    LOOP
      v_calc := compute_item_price(
        NULLIF(v_item.menu_id::text, '')::uuid,
        COALESCE(v_item.option_ids, ARRAY[]::uuid[]),
        NULLIF(v_item.bundle_id::text, '')::uuid
      );
      v_price := (v_calc->>'price')::int;

      INSERT INTO order_items (order_id, menu_id, bundle_id, menu_name, base_price, price, qty, notes, modifiers)
      VALUES (
        v_order.id, v_calc->>'menu_id', v_calc->>'bundle_id', v_calc->>'name',
        (v_calc->>'base_price')::int, v_price, v_item.qty, v_item.notes, v_calc->'modifiers'
      );
    END LOOP;
  END;

  UPDATE orders
  SET total = GREATEST((SELECT COALESCE(SUM(price * qty), 0) FROM order_items WHERE order_id = v_order.id) - COALESCE(discount_amount, 0), 0),
      order_status = 'accepted',
      accepted_at = COALESCE(accepted_at, now())
  WHERE id = v_order.id;

  RETURN jsonb_build_object('order_id', v_order.id, 'status', 'approved');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION append_open_bill_items(text, uuid, jsonb, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION append_open_bill_items(text, uuid, jsonb, uuid) TO service_role;

-- ------------------------------------------------------------
-- Expire: bayar_sekarang dan tunai_kasir yang belum lunas > timeout.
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
  WHERE order_source = 'qr_table'
    AND payment_mode IN ('bayar_sekarang', 'tunai_kasir')
    AND payment_status = 'pending'
    AND created_at < now() - (v_timeout || ' minutes')::interval;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION expire_stale_online_orders() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION expire_stale_online_orders() TO service_role;