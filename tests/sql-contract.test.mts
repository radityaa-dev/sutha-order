import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migrationUrl = new URL('../supabase/migrations/021_remote_pickup.sql', import.meta.url)

function readSql(): string {
  return readFileSync(migrationUrl, 'utf8')
}

const requiredRpcs = [
  'create_remote_order',
  'consume_rate_limit',
  'release_scheduled_orders',
  'expire_unclaimed_pickups',
  'handoff_remote_order',
  'cancel_remote_order',
  'update_store_settings',
]

test('migration declares required RPCs and grants', () => {
  const sql = readSql()
  for (const name of requiredRpcs) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION ${name}\\(`), name)
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION ${name}\\(`), name)
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION ${name}\\(`), name)
  }
  assert.match(sql, /SECURITY DEFINER SET search_path = public, pg_temp/)
  assert.match(sql, /- interval '20 minutes'/)
  assert.match(sql, /ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY/)
})

test('schema expands orders, settings, constraints, and indexes', () => {
  const sql = readSql()
  for (const column of [
    'channel text NOT NULL DEFAULT \'table_qr\'',
    'customer_phone text',
    'scheduled_for timestamptz',
    'release_at timestamptz',
    'pickup_code char(4)',
    'online_ordering_enabled boolean NOT NULL DEFAULT true',
    'opening_hours jsonb NOT NULL DEFAULT',
    'max_active_online_orders int NOT NULL DEFAULT 20',
    'pickup_hold_minutes int NOT NULL DEFAULT 30',
    'prep_estimate_minutes int NOT NULL DEFAULT 15',
  ]) {
    assert.ok(sql.includes(`ADD COLUMN IF NOT EXISTS ${column}`), column)
  }
  assert.match(sql, /'scheduled',\s*'tidak_diambil'/)
  assert.match(sql, /CHECK \(order_source IN \('qr_table', 'pos_cashier', 'remote'\)\)/)
  for (const index of ['idx_orders_channel_status', 'idx_orders_release_at', 'idx_orders_pickup_code']) {
    assert.match(sql, new RegExp(`CREATE INDEX IF NOT EXISTS ${index}`), index)
  }
  assert.match(sql, /WHERE channel = 'table_qr' AND order_source <> 'qr_table'/)
})

test('rate limit table has RLS and authoritative function', () => {
  const sql = readSql()
  assert.match(sql, /CREATE TABLE IF NOT EXISTS rate_limits \([\s\S]*?key text PRIMARY KEY,[\s\S]*?count int NOT NULL,[\s\S]*?window_start timestamptz NOT NULL/)
  assert.match(sql, /ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;/)
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\(p_key\)\)/)
  assert.match(sql, /now\(\) - interval '1 day'/)
  assert.match(sql, /'allowed',[\s\S]*?'remaining'/)
})

test('create_remote_order signature and authoritative checks', () => {
  const sql = readSql()
  assert.match(
    sql,
    /CREATE OR REPLACE FUNCTION create_remote_order\(\s*p_customer_name text,\s*p_customer_phone text,\s*p_notes text,\s*p_items jsonb,\s*p_pickup_mode text,\s*p_scheduled_for timestamptz,\s*p_client_key text\s*\)/,
  )
  assert.match(sql, /FROM store_settings WHERE id = 1 FOR UPDATE/)
  assert.match(sql, /'Pemesanan online dinonaktifkan'/)
  assert.match(sql, /'Toko tutup'/)
  assert.match(sql, /'remote_rpc:' \|\| COALESCE\(p_client_key, 'unknown'\)/)
  assert.match(sql, /'Terlalu banyak permintaan'/)
  assert.match(sql, /'Kapasitas pesanan online penuh'/)
  assert.match(sql, /date_part\('minute', p_scheduled_for AT TIME ZONE 'Asia\/Jakarta'\)::int % 15 <> 0/)
  assert.match(sql, /date_part\('second', p_scheduled_for\)::int <> 0/)
  assert.match(sql, /p_scheduled_for >= now\(\) \+ interval '20 minutes'/)
  assert.match(sql, /CASE WHEN p_scheduled_for IS NULL THEN NULL ELSE p_scheduled_for - interval '20 minutes' END/)
  assert.match(sql, /lpad\(\(floor\(random\(\)\*10000\)\)::int::text, 4, '0'\)/)
  assert.match(sql, /compute_item_price\(/)
  assert.match(sql, /'estimated_minutes'/)
})

test('jsonb text is cast before flowing into typed columns', () => {
  const sql = readSql()
  // order_items.menu_id is uuid; compute_item_price returns jsonb, so ->> yields text.
  assert.match(sql, /NULLIF\(v_calc ->> 'menu_id', ''\)::uuid/)
  assert.match(sql, /\(v_calc ->> 'base_price'\)::int/)
  assert.match(sql, /\(v_calc ->> 'price'\)::int/)
  assert.doesNotMatch(sql, /VALUES\s*\(\s*v_order_id,\s*v_calc ->>/)
})

test('opening hours mirror the TypeScript helper', () => {
  const sql = readSql()
  assert.match(sql, /jsonb_typeof\(v_hours\) <> 'object'/)
  assert.match(sql, /v_hours <> '\{}'::jsonb/)
  assert.match(sql, /v_open_min > v_close_min/)
  assert.match(sql, /v_local_minute >= v_open_min OR v_local_minute < v_close_min/)
  assert.match(sql, /'Jadwal pengambilan di luar jam buka'/)
})

test('apply_payment_status honours status, amount invariant, and remote branches', () => {
  const sql = readSql()
  assert.match(
    sql,
    /CREATE OR REPLACE FUNCTION apply_payment_status\(\s*p_invoice_id text,\s*p_status text,\s*p_amount int,\s*p_method text,\s*p_paid_at timestamptz,\s*p_payload jsonb\s*\)/,
  )
  assert.match(sql, /upper\(COALESCE\(p_status, ''\)\) NOT IN \('PAID', 'SETTLED'\)/)
  assert.match(sql, /COALESCE\(v_sum_price_qty,0\) \+ COALESCE\(v_order\.tax_amount,0\) - COALESCE\(v_order\.discount_amount,0\)/)
  assert.match(sql, /p_amount <> v_order\.total OR v_order\.total <> v_expected/)
  assert.match(sql, /'refund_pending'/)
  assert.match(sql, /'remote_late_payment'/)
  assert.match(sql, /order_status = 'scheduled'/)
  assert.match(sql, /channel = 'remote'/)
  assert.match(sql, /accepted_at = COALESCE\(accepted_at, now\(\)\)/)
})

test('channel trigger keeps POS and QR orders in sync', () => {
  const sql = readSql()
  assert.match(sql, /CREATE OR REPLACE FUNCTION orders_sync_channel\(\)/)
  assert.match(sql, /BEFORE INSERT OR UPDATE OF order_source ON orders/)
  assert.match(sql, /WHEN NEW\.channel = 'remote' THEN 'remote'/)
  assert.match(sql, /WHEN NEW\.order_source = 'pos_cashier' THEN 'pos'/)
  assert.match(sql, /WHEN NEW\.order_source = 'remote' THEN 'remote'/)
  assert.match(sql, /ELSE 'table_qr'/)
})

test('lifecycle RPCs and cron jobs', () => {
  const sql = readSql()
  assert.match(sql, /CREATE OR REPLACE FUNCTION release_scheduled_orders\(\)\s*RETURNS int/)
  assert.match(sql, /release_at <= now\(\)/)
  assert.match(sql, /CREATE OR REPLACE FUNCTION expire_unclaimed_pickups\(\)\s*RETURNS int/)
  assert.match(sql, /'remote_unclaimed'/)
  assert.match(sql, /'tidak_diambil'/)
  assert.match(sql, /CREATE OR REPLACE FUNCTION handoff_remote_order\(\s*p_order_id uuid,\s*p_pickup_code text,\s*p_actor uuid\s*\)/)
  assert.match(sql, /'Kode ambil salah'/)
  assert.match(sql, /'remote_handoff'/)
  assert.match(sql, /CREATE OR REPLACE FUNCTION cancel_remote_order\(\s*p_access_token text,\s*p_reason text\s*\)/)
  assert.match(sql, /'Pesanan sudah diproses dapur'/)
  assert.match(sql, /'remote_refund_pending'/)
  assert.match(sql, /CREATE OR REPLACE FUNCTION update_store_settings\(\s*p_settings jsonb,\s*p_actor uuid\s*\)/)
  assert.match(sql, /'remote_settings_updated'/)
  assert.match(sql, /CREATE OR REPLACE FUNCTION expire_stale_online_orders\(\)\s*RETURNS int/)
  assert.match(sql, /channel = 'remote'/)
  assert.match(sql, /IF NOT EXISTS \(\s*SELECT 1 FROM cron\.job WHERE jobname = 'release-scheduled-orders'/)
  assert.match(sql, /IF NOT EXISTS \(\s*SELECT 1 FROM cron\.job WHERE jobname = 'expire-unclaimed-pickups'/)
  assert.match(sql, /'\*\/1 \* \* \* \*'/)
  assert.match(sql, /'\*\/5 \* \* \* \*'/)
})
