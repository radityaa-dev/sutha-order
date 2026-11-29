# Pesan Online Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a public `/pesan` remote-pickup flow with prepaid Xendit invoices, scheduled kitchen release, pickup-code handoff, and admin controls — without changing table QR ordering or POS cashier behavior.

**Architecture:** New `channel='remote'` orders live in the same `orders` table (nullable `table_id`) and reuse the existing menu components, cart store factory, Xendit invoice endpoint, webhook, and kitchen state machine. One idempotent migration adds schema, RPCs, cron jobs, and settings. Public endpoints use shared Postgres-backed rate limiting; staff-only endpoints keep the existing RBAC.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Supabase (service role server-side + anon realtime), PostgreSQL/PLpgSQL + pg_cron, Zod, Zustand, node:test, Xendit invoice v2.

**Spec:** `docs/superpowers/specs/2026-11-29-pesan-online-design.md`

## Global Constraints

- `orders.channel ∈ ('table_qr','remote','pos')`; `table_id` is NULL for remote; `serving_method='ambil_sendiri'`.
- Remote orders must be paid online in full before kitchen entry. No cash, no open bill.
- Store timezone for all day/hour/slot logic: `Asia/Jakarta`.
- Every new migration must be idempotent (`ADD COLUMN IF NOT EXISTS`, guarded constraints, `CREATE OR REPLACE`).
- Every new RPC: `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ... FROM public, anon, authenticated`, `GRANT EXECUTE ... TO service_role`.
- Prices, taxes, totals, and release times are computed server-side; never trust client prices.
- `customer_phone` must never appear in `/api/orders/[token]`, `/queue`, or any public page.
- Run `npx tsc --noEmit` and `npm run build` after the last task; both must pass.

## Review Focus

| Input / condition | Expected behavior | Owning task / test |
|---|---|---|
| Store closed or `online_ordering_enabled=false` | `/pesan` shows clear closed message; `/api/orders/remote` returns 403; `create_remote_order` rejects | Task 4 RPC guard + Task 5 closed-state render + Task 9 manual #1 |
| Bumped IP beyond shared limit | 429 before any order is created; counter survives process restart | Task 2 `rate-limit-db.test.mts` + Task 4 `rate_limits` upsert + Task 9 manual #7 |
| `scheduled_for` earlier than now+20, off-grid, or outside open hours | Checkout slot list never offers it; RPC rejects; `release_at = scheduled_for - 20 min` on success | Task 1 `schedule.test.mts` + Task 4 RPC guard + Task 9 manual #3 |
| Late invoice payment after `online_payment_timeout_minutes` | No kitchen entry; payment becomes `refund_pending` and is logged; retry follows existing `/pay` flow | Task 4 `apply_payment_status` branch + Task 9 manual #4 |
| Ready remote order older than `pickup_hold_minutes` | Cron sets `tidak_diambil`, writes `activity_logs`, no automatic refund | Task 4 `expire_unclaimed_pickups` + Task 9 manual #6 |
| Wrong pickup code at handoff | 400; status remains `ready`; no success log entry | Task 7 `handoff.test.mts` + Task 9 manual #5 |
| Over-capacity burst of remote orders | RPC rejects with capacity error; no rows inserted | Task 4 RPC capacity guard + Task 9 manual #7 |
| Customer cancels after kitchen started | 400; order unchanged | Task 4 `cancel_remote_order` guard + Task 9 manual #8 |

---

### Task 1: Shared pure helpers and test harness

**Files:**
- Modify: `tsconfig.json` (add `"tests"` to `exclude`; already done in workspace — keep)
- Create: `lib/remote/schedule.ts`
- Create: `lib/remote/phone.ts`
- Create: `lib/remote/estimate.ts`
- Test: `tests/schedule.test.mts`, `tests/phone.test.mts`, `tests/estimate.test.mts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `WEEKDAYS = ['minggu','senin','selasa','rabu','kamis','jumat','sabtu']`
  - `LOAD_MINUTES_PER_ORDER = 2`
  - `MAX_ESTIMATE_MINUTES = 90`
  - `SLOT_MINUTES = 15`
  - `MIN_LEAD_MINUTES = 20`
  - `estimateMinutes(prepMinutes: number, activeOrders: number): number`
  - `isValidIndonesianPhone(input: string): boolean`
  - `normalizePhone(input: string): string`
  - `maskPhone(input: string): string`
  - `parseHourMinute(value: string): { hour: number; minute: number } | null`
  - `isWithinHours(date: Date, hoursJson: unknown): boolean`
  - `nextSlotIso(now: Date, minutes: number): string`
  - `isSlotIso(value: string, now: Date, hoursJson: unknown): boolean`
  - `releaseAtFor(scheduledForIso: string, minutes = 20): string`
  - `formatJakartaTime(iso: string): string` — `HH:mm` in `Asia/Jakarta`, used by kitchen target badge

- [ ] **Step 1: Write failing tests for estimate**

`tests/estimate.test.mts`:
```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { estimateMinutes } from '../lib/remote/estimate.ts'

test('estimate adds queue load and caps at 90', () => {
  assert.equal(estimateMinutes(15, 0), 15)
  assert.equal(estimateMinutes(15, 3), 21)
  assert.equal(estimateMinutes(90, 100), 90)
})
```

- [ ] **Step 2: Implement estimate helper**

Create `lib/remote/estimate.ts` exporting `LOAD_MINUTES_PER_ORDER = 2`, `MAX_ESTIMATE_MINUTES = 90`, and `estimateMinutes(prepMinutes, activeOrders)` returning `Math.min(MAX_ESTIMATE_MINUTES, Math.max(0, prepMinutes) + LOAD_MINUTES_PER_ORDER * Math.max(0, activeOrders))`.

- [ ] **Step 3: Run estimate test**

Run: `node --test "tests/estimate.test.mts"`. Expected: PASS.

- [ ] **Step 4: Write failing phone tests**

`tests/phone.test.mts`:
```ts
test('normalizes Indonesian mobile numbers', () => {
  assert.equal(normalizePhone('0812-3456-7890'), '081234567890')
  assert.equal(normalizePhone('+62 812 3456 7890'), '081234567890')
  assert.equal(normalizePhone('6281234567890'), '081234567890')
})
test('accepts 08xx and rejects invalid numbers', () => {
  assert.equal(isValidIndonesianPhone('081234567890'), true)
  assert.equal(isValidIndonesianPhone('08123456789'), false)
  assert.equal(isValidIndonesianPhone('02112345678'), false)
  assert.equal(isValidIndonesianPhone('0812abc456789'), false)
})
test('masks phone for staff who lack PII permission', () => {
  assert.equal(maskPhone('081234567890'), '********7890')
})
```
Run: `node --test "tests/phone.test.mts"`. Expected: FAIL.

- [ ] **Step 5: Implement phone helpers**

`lib/remote/phone.ts`: strip spaces, dashes, parentheses, strip leading `+62`/`62`, replace leading `0` with nothing then re-prefix `0`; accept only `^0[1-9]\d{8,11}$` (10–13 digits total), returning boolean; mask keeps last 4 chars and prefixes `********`.

- [ ] **Step 6: Run phone tests**

Run: `node --test "tests/phone.test.mts"`. Expected: PASS.

- [ ] **Step 7: Write failing schedule tests**

`tests/schedule.test.mts`:
```ts
test('parses Indonesian store hours', () => {
  assert.deepEqual(parseHourMinute('08:30'), { hour: 8, minute: 30 })
  assert.equal(parseHourMinute('24:00'), null)
})
test('checks minutes against per-day hours in Asia/Jakarta', () => {
  const hours = { senin: { open: '08:00', close: '21:00' }, minggu: { open: '09:00', close: '18:00' } }
  assert.equal(isWithinHours(new Date('2026-11-30T01:00:00.000Z'), hours), true)  // Senin 08:00 WIB
  assert.equal(isWithinHours(new Date('2026-11-30T00:59:00.000Z'), hours), false) // 07:59 WIB
})
test('slot is at least 20 minutes away and aligned to 15 minutes', () => {
  assert.equal(isSlotIso('2026-11-30T01:30:00.000Z', new Date('2026-11-30T01:05:00.000Z'), {}), true)
  assert.equal(isSlotIso('2026-11-30T01:15:00.000Z', new Date('2026-11-30T01:05:00.000Z'), {}), false)
})
test('release is 20 minutes before scheduled time', () => {
  assert.equal(releaseAtFor('2026-11-30T01:30:00.000Z'), '2026-11-30T01:10:00.000Z')
})
test('formats target time in Jakarta timezone', () => {
  assert.equal(formatJakartaTime('2026-11-30T01:30:00.000Z'), '08:30')
})
```
Run: `node --test "tests/schedule.test.mts"`. Expected: FAIL.

- [ ] **Step 8: Implement schedule helpers**

`lib/remote/schedule.ts`: export constants above; `parseHourMinute` accepts `^([01]\d|2[0-3]):([0-5]\d)$`; `isWithinHours` formats `date` with `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false })` (map weekday via `WEEKDAYS`; handle `24:00` from Intl as `00:00` next-day by treating close `24:00` as always open until midnight). **Missing or empty `hoursJson` means unrestricted (open)** — the admin form may not have been filled yet, and failing closed would take ordering offline on a fresh install. A day present with `open`/`close` restricts to that window. `nextSlotIso(now, minutes)` computes Jakarta-local slot, rounds up to next 15-minute boundary after the lead time. `isSlotIso` requires exact ISO equality with a slot generated from `now + 20 min` or later, minute ∈ {0,15,30,45}, seconds/ms zero, and `isWithinHours`. `releaseAtFor` subtracts 20 minutes and returns ISO.

- [ ] **Step 9: Run schedule tests**

Run: `node --test "tests/schedule.test.mts"`. Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add tsconfig.json lib/remote/ tests/
git commit -m "feat(remote): add shared schedule, phone, and estimate helpers"
```

---

### Task 2: Persistent shared rate limiting and Turnstile verification

**Files:**
- Create: `lib/rate-limit-db.ts`
- Create: `lib/turnstile.ts`
- Test: `tests/rate-limit-db.test.mts`, `tests/turnstile.test.mts`, `tests/_helpers/mock-admin.ts`

**Interfaces:**
- Consumes: `adminClient` from `lib/supabase/admin.ts`.
- Produces:
  - `checkRateLimit(options: { key: string; limit: number; windowMs: number; nowMs?: number; rpc?: Function }): Promise<{ allowed: boolean; remaining: number }>`
  - `verifyTurnstile(token: string | undefined, remoteIp?: string): Promise<{ ok: boolean; skipped: boolean }>`

- [ ] **Step 1: Write failing rate-limit tests**

`tests/rate-limit-db.test.mts`:
```ts
test('allows up to limit then denies within window', async () => {
  const calls: any[] = []
  const rpc = async (args: any) => { calls.push(args); return { data: { allowed: calls.length <= 3 }, error: null } }
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, false)
  assert.equal(calls[0].p_window_seconds, 60)
})
test('fails open when the RPC is unavailable', async () => {
  const rpc = async () => ({ data: null, error: new Error('offline') })
  assert.equal((await checkRateLimit({ key: 'ip:1', limit: 3, windowMs: 60_000, rpc })).allowed, true)
})
```
Run: `node --test "tests/rate-limit-db.test.mts"`. Expected: FAIL.

- [ ] **Step 2: Implement `checkRateLimit`**

`lib/rate-limit-db.ts`: call injected `rpc ?? adminClient.rpc('consume_rate_limit', { p_key: key, p_limit: limit, p_window_seconds: Math.ceil(windowMs/1000) })`. Return `{allowed: true, remaining: limit}` on error or missing data with `console.error('[rate-limit] ...')` (fail-open). Never throw.

- [ ] **Step 3: Run rate-limit tests**

Run: `node --test "tests/rate-limit-db.test.mts"`. Expected: PASS.

- [ ] **Step 4: Write failing Turnstile tests**

`tests/turnstile.test.mts`:
```ts
test('skips verification when secret is absent', async () => {
  delete process.env.TURNSTILE_SECRET_KEY
  assert.deepEqual(await verifyTurnstile(undefined), { ok: true, skipped: true })
})
test('rejects missing token when secret is configured', async () => {
  process.env.TURNSTILE_SECRET_KEY = 'secret'
  const res = await verifyTurnstile(undefined)
  assert.equal(res.ok, false)
  assert.equal(res.skipped, false)
  delete process.env.TURNSTILE_SECRET_KEY
})
```
Run: `node --test "tests/turnstile.test.mts"`. Expected: FAIL.

- [ ] **Step 5: Implement `verifyTurnstile`**

`lib/turnstile.ts`: if no `TURNSTILE_SECRET_KEY`, return `{ok:true, skipped:true}`; if no token, return `{ok:false, skipped:false}`; POST `https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret`, `response`, optional `remoteip`; return `{ok: data.success === true, skipped:false}`. Catch network errors → `{ok:false,skipped:false}`.

- [ ] **Step 6: Run Turnstile tests**

Run: `node --test "tests/turnstile.test.mts"`. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/rate-limit-db.ts lib/turnstile.ts tests/
git commit -m "feat(remote): add shared rate limit client and Turnstile verification"
```

---

### Task 3: Public remote checkout API and closed-store gating

**Files:**
- Modify: `lib/order-schema.ts` (append `remoteOrderSchema`)
- Create: `app/api/orders/remote/route.ts`
- Test: `tests/remote-route.test.mts`

**Interfaces:**
- Consumes: `checkRateLimit`, `verifyTurnstile`, `isSlotIso`, `isValidIndonesianPhone`, `adminClient`.
- Produces:
  - `remoteOrderSchema` with fields `{ name, phone, notes?, pickupMode: 'asap'|'scheduled', scheduledFor?, turnstileToken? }`
  - `POST /api/orders/remote` returns `{ access_token, order_code, short_number, total, tax_amount, pickup_code, estimated_minutes? }`.

- [ ] **Step 1: Write failing route validation tests**

`tests/remote-route.test.mts`:
```ts
test('remote schema requires Indonesian phone and agreed policy', () => {
  const base = { name: 'Budi', phone: '081234567890', items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }], pickupMode: 'asap', agreed: true }
  assert.equal(remoteOrderSchema.safeParse(base).success, true)
  assert.equal(remoteOrderSchema.safeParse({ ...base, phone: '123' }).success, false)
  assert.equal(remoteOrderSchema.safeParse({ ...base, agreed: false }).success, false)
  assert.equal(remoteOrderSchema.safeParse({ ...base, pickupMode: 'scheduled' }).success, false)
})
test('schedule requires a valid slot', () => {
  const slot = { name: 'Budi', phone: '081234567890', items: [{ menuId: '00000000-0000-0000-0000-000000000001', qty: 1 }], pickupMode: 'scheduled', agreed: true }
  assert.equal(remoteOrderSchema.safeParse({ ...slot, scheduledFor: 'nope' }).success, false)
})
```
Run: `node --test "tests/remote-route.test.mts"`. Expected: FAIL.

- [ ] **Step 2: Implement remote schema**

Append to `lib/order-schema.ts`: `remoteOrderSchema = z.object({...})` reusing the same `items` shape as `orderSchema`, `name: z.string().trim().min(1).max(100)`, `phone: z.string().min(8).max(20).refine(isValidIndonesianPhone)`, `notes: z.string().max(200).optional()`, `pickupMode: z.enum(['asap','scheduled'])`, `scheduledFor: z.string().datetime().optional()`, `agreed: z.literal(true)`, `turnstileToken: z.string().optional()`), `.refine(v => v.pickupMode !== 'scheduled' || !!v.scheduledFor)`.

- [ ] **Step 3: Run schema tests**

Run: `node --test "tests/remote-route.test.mts"`. Expected: PASS.

- [ ] **Step 4: Implement POST route**
**

`app/api/orders/remote/route.ts`: check `checkRateLimit({key: 'remote:'+getClientIp(req), limit: 5, windowMs: 60_000})` → 429; parse schema → 400; `verifyTurnstile` → 403; call `adminClient.rpc('create_remote_order', { p_customer_name, p_customer_phone, p_notes, p_items, p_pickup_mode, p_scheduled_for, p_client_key: getClientIp(req) })`; map RPC error containing `Toko tutup`, `nonaktif`, `Terlalu banyak permintaan` to 403/403/429, `Kapasitas` to 409, other errors to 400 with generic message; return `NextResponse.json(result)`. Log error server-side without echoing SQL.

- [ ] **Step 5: Commit**

```bash
git add lib/order-schema.ts app/api/orders/remote/route.ts tests/remote-route.test.mts
git commit -m "feat(remote): add public remote order endpoint"
```

---

### Task 4: Migration — schema, settings, RPCs, cron

**Files:**
- Create: `supabase/migrations/021_remote_pickup.sql`
- Test: `tests/sql-contract.test.mts`

**Interfaces:**
- Consumes: existing schema from migrations 001–020.
- Produces: RPCs `create_remote_order`, `consume_rate_limit`, `release_scheduled_orders`, `expire_unclaimed_pickups`, `handoff_remote_order`, `cancel_remote_order`, `update_store_settings`; view/select rules for `orders`.

- [ ] **Step 1: Write contract tests**

`tests/sql-contract.test.mts` reads the migration file and asserts required statements exist:
```ts
test('migration declares required RPCs and grants', () => {
  const sql = readFileSync(new URL('../supabase/migrations/021_remote_pickup.sql', import.meta.url), 'utf8')
  for (const name of ['create_remote_order', 'consume_rate_limit', 'release_scheduled_orders',
    'expire_unclaimed_pickups', 'handoff_remote_order', 'cancel_remote_order', 'update_store_settings']) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION ${name}\\(`))
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION ${name}\\(`))
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION ${name}\\(`))
  }
  assert.match(sql, /SECURITY DEFINER SET search_path = public, pg_temp/)
  assert.match(sql, /- interval '20 minutes'/)
  assert.match(sql, /ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY/)
})
```
Run: `node --test "tests/sql-contract.test.mts"`. Expected: FAIL.

- [ ] **Step 2: Write migration header, schema, and settings**

Create `supabase/migrations/021_remote_pickup.sql` with:
- `ALTER TABLE orders ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'table_qr'` + guarded CHECK for `('table_qr','remote','pos')`; `UPDATE orders SET channel = CASE WHEN order_source='pos_cashier' THEN 'pos' WHEN order_source='remote' THEN 'remote' ELSE 'table_qr' END WHERE channel = 'table_qr' AND order_source <> 'qr_table'`.
- `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone text`, `scheduled_for timestamptz`, `release_at timestamptz`, `pickup_code char(4)`; expanded `order_source` CHECK to include `'remote'`; expanded `order_status` CHECK to include `'scheduled','tidak_diambil'`.
- Indexes: `idx_orders_channel_status`, `idx_orders_release_at` (partial on `order_status='scheduled'`), `idx_orders_pickup_code`.
- `store_settings` columns with defaults: `online_ordering_enabled bool DEFAULT true`, `opening_hours jsonb DEFAULT '{"senin":{"open":"08:00","close":"21:00"}, ... "minggu":{"open":"09:00","close":"18:00"}}'::jsonb`, `max_active_online_orders int DEFAULT 20`, `pickup_hold_minutes int DEFAULT 30`, `prep_estimate_minutes int DEFAULT 15`; add CHECKs for positive numbers.

- [ ] **Step 3: Add `consume_rate_limit` RPC**

Table `rate_limits (key text PRIMARY KEY, count int NOT NULL, window_start timestamptz NOT NULL)`; `ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;` with no policies (service role bypasses; anon/authenticated get nothing). RPC `(p_key text, p_limit int, p_window_seconds int) RETURNS jsonb`: advisory xact lock on `hashtext(p_key)`, upsert resetting when `window_start` older than window, increment, return `{allowed, remaining}` without leaking other keys. Add `DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'` inside the same function (cheap bounded cleanup, runs on traffic).

- [ ] **Step 4: Add `create_remote_order` RPC**

Signature `(p_customer_name text, p_customer_phone text, p_notes text, p_items jsonb, p_pickup_mode text, p_scheduled_for timestamptz, p_client_key text) RETURNS jsonb`. Logic:
1. Read `store_settings` row 1 with `FOR UPDATE` (serialize capacity checks). Reject when `online_ordering_enabled=false` (`RAISE EXCEPTION 'Pemesanan online dinonaktifkan'`) or now outside `opening_hours` using `to_char(now() AT TIME ZONE 'Asia/Jakarta', 'Dy')` lowercased mapped via a CASE and `open/close` comparison (`RAISE EXCEPTION 'Toko tutup'`). Empty/NULL `opening_hours` means unrestricted.
2. Enforce shared per-client limit inside the RPC: upsert into `rate_limits` for key `'remote_rpc:' || p_client_key` with limit 5 per 60 s; reject with `RAISE EXCEPTION 'Terlalu banyak permintaan'` when exceeded. This is the authoritative limit — the HTTP layer only pre-checks.
3. Count active remote orders: `order_status IN ('pending','paid','accepted','preparing','ready','scheduled') AND payment_status <> 'expired' AND channel='remote'`; reject when `>= max_active_online_orders` (`'Kapasitas pesanan online penuh'`).
4. Validate `p_pickup_mode ∈ ('asap','scheduled')`; for scheduled, require `p_scheduled_for >= now() + interval '20 minutes'`, 15-minute alignment (`date_part('minute', p_scheduled_for AT TIME ZONE 'Asia/Jakarta') % 15 = 0`, seconds = 0), and within hours; else require NULL.
5. Reuse `pg_advisory_xact_lock(hashtext('sutha_short_' || to_char(now(),'YYYYMMDD')))` + `MAX(short_number)+1`; generate `order_code`, `access_token` as in migration 020; generate `pickup_code := lpad(floor(random()*10000)::int::text, 4, '0')`.
6. Insert order with `channel='remote'`, `order_source='remote'`, `table_id=NULL`, `serving_method='ambil_sendiri'`, `payment_mode='bayar_sekarang'`, `order_status='pending'`, `payment_status='pending'`, `customer_phone`, `scheduled_for`, `release_at = CASE WHEN p_scheduled_for IS NULL THEN NULL ELSE p_scheduled_for - interval '20 minutes' END`.
7. Price items via `compute_item_price(menu_id, option_ids, NULL)`, add `store_settings.tax_percentage`, update `total`/`tax_amount`. Return `{order_code, access_token, short_number, total, tax_amount, pickup_code, estimated_minutes}` where estimate repeats `prep_estimate_minutes + 2*active_count` capped at 90.

- [ ] **Step 5: Override `apply_payment_status` for remote orders**

Recreate signature `(text,text,int,text,timestamptz,jsonb) RETURNS text` based on migration 013, branching by `orders.channel` and honouring `p_status`:
- Amount invariant becomes `total = SUM(price*qty) + COALESCE(tax_amount,0) - COALESCE(discount_amount,0)`. Migration 013 compared against `SUM(price*qty)` alone, which rejects every taxed order — remote orders cannot work until this is corrected, and the correction is also the right invariant for table orders written by `create_qr_order`.
- `p_status` not in `('PAID','SETTLED')` (case-insensitive) → update `payments.status` only (map `EXPIRED`→`expired`, else `failed`); never mark the order paid. This fixes the current function ignoring `p_status`.
- `channel='remote'` and order already expired/cancelled → `payments.status='refund_pending'`, log `remote_late_payment`, return `'refund_pending'`.
- `channel='remote'` + `scheduled_for IS NOT NULL` → `payment_status='paid'`, `order_status='scheduled'`, `accepted_at` stays NULL.
- `channel='remote'` + ASAP → `payment_status='paid'`, `order_status='accepted'`, `accepted_at=COALESCE(accepted_at, now())`.
- Table/POS channels keep migration 013 transitions (`pending → accepted`) and only gain the corrected amount comparison.

- [ ] **Step 6: Keep `channel` in sync without touching existing RPCs**

Add a `BEFORE INSERT OR UPDATE OF order_source` trigger `orders_sync_channel()` that sets `NEW.channel := CASE NEW.order_source WHEN 'pos_cashier' THEN 'pos' WHEN 'remote' THEN 'remote' ELSE 'table_qr' END` unless `NEW.channel = 'remote'` (explicit remote wins). This makes new POS/QR orders correct with zero edits to `create_pos_order` / `create_qr_order`, satisfying the "don't change POS flow" constraint.

- [ ] **Step 6: Add lifecycle RPCs**

- `release_scheduled_orders() RETURNS int`: `UPDATE orders SET order_status='accepted', accepted_at=COALESCE(accepted_at, now()) WHERE channel='remote' AND order_status='scheduled' AND payment_status='paid' AND release_at <= now()`.
- `expire_unclaimed_pickups() RETURNS int`: select ready remote orders with `ready_at < now() - (pickup_hold_minutes || ' minutes')::interval`; set `order_status='tidak_diambil'`, `completed_at=now()`, log `remote_unclaimed` with `{order_id,order_code,hold_minutes}`; no payment change.
- `handoff_remote_order(p_order_id uuid, p_pickup_code text, p_actor uuid) RETURNS jsonb`: lock order; require `channel='remote'`, `order_status='ready'`, `pickup_code=p_pickup_code` (constant-ish comparison acceptable here); set `completed_at`, `order_status='completed'`, log `remote_handoff` with actor; return order_code.
- `cancel_remote_order(p_access_token text, p_reason text) RETURNS jsonb`: allow `pending`, `scheduled`, `accepted` only; when paid, set `payments.status='refund_pending'` and log `remote_refund_pending`; set `order_status='cancelled'`.
- `update_store_settings(p_settings jsonb, p_actor uuid) RETURNS jsonb`: whitelist only the five remote fields; validate ranges and hour shape; update row 1; log `remote_settings_updated`.

- [ ] **Step 7: Add cron jobs**

Idempotently schedule (check `cron.job`) three jobs at `*/1 * * * *` for release, `*/5 * * * *` for expiry, and extend the existing `expire-stale-online-orders` job's RPC to also expire remote pending orders by replacing `expire_stale_online_orders()` with a version that includes `channel='remote' AND payment_status='pending'`.

- [ ] **Step 8: Run contract test**

Run: `node --test "tests/sql-contract.test.mts"`. Expected: PASS. This does not apply the migration; user applies manually.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/021_remote_pickup.sql tests/sql-contract.test.mts
git commit -m "feat(remote): add schema, RPCs, and cron for remote pickup"
```

---

### Task 5: Public `/pesan` page and reusable cart

**Files:**
- Create: `app/pesan/actions.ts`
- Create: `app/pesan/page.tsx`
- Create: `components/customer/cart-lines.tsx`
- Modify: `lib/store.ts`, `lib/cart-ui.ts`, `components/customer/item-sheet.tsx`, `components/customer/cart-button.tsx`, `components/customer/cart-sheet.tsx`, `components/customer/customer-tabbar.tsx`, `middleware.ts`

**Interfaces:**
- Consumes: `getPublishedMenus` pattern from `app/m/[token]/actions.ts`; `createCartStore`.
- Produces: `useRemoteCartStore` from `lib/store.ts`; `useRemoteCartUi` from `lib/cart-ui.ts`; `getRemoteMenuState()` returning `{menus, open, enabled, minutes, activeOrders, holdMinutes, hours}`; `CartLines` component.
- [ ] **Step 1: Refactor cart store into a factory**

In `lib/store.ts`, extract `createCartStore(key)` returning the existing persist store with `name: key`; export `useCartStore = createCartStore('sutha-cart')` and `useRemoteCartStore = createCartStore('sutha-cart-remote')` with identical item interface and behavior. In `lib/cart-ui.ts`, similarly export `useRemoteCartUi`.

- [ ] **Step 2: Parameterize item sheet and cart button**

`ItemSheet({ menu, children, store })` where `store` defaults to `useCartStore`; `CartButton({ store?, ui? })` with same defaults. Existing callers unchanged; new `/pesan` passes `useRemoteCartStore`/`useRemoteCartUi`.

- [ ] **Step 3: Extract shared cart lines**

Create `components/customer/cart-lines.tsx` containing the existing item list markup from `cart-sheet.tsx` lines 91–139 as `CartLines({items, updateQty, removeItem})`. Replace that block in `cart-sheet.tsx` with `<CartLines ... />`; behavior unchanged.

- [ ] **Step 4: Add server action for public page**

`app/pesan/actions.ts`: query `store_settings` id=1 via `adminClient`; count active remote orders (`channel='remote'` and `order_status IN ('pending','paid','accepted','preparing','ready','scheduled')`); return `getRemoteMenuState()` = `{ menus, open, enabled, minutes, activeOrders, holdMinutes, hours }` where `open = online_ordering_enabled && isWithinHours(new Date(), opening_hours)`, `enabled = online_ordering_enabled`, `minutes = prep_estimate_minutes`, `holdMinutes = pickup_hold_minutes`, `hours = opening_hours`. Menu query is a copy of the `getPublishedMenus` query — do not import the table action.

- [ ] **Step 5: Build the public page**

`app/pesan/page.tsx`: `dynamic='force-dynamic'`, header label exactly `Pesan Online - ambil di Sutha Corner`, badge `Buka`/`Tutup`, explanation when closed/disabled with no checkout button; when open render `MenuBrowser`, `CartButton` (remote store), `RemoteCartSheet`, `CustomerTabBar active="menu" menuHref="/pesan"`. Add `/pesan: ['*']` to `middleware.ts` ROUTE_ACCESS.

Page-load rate limit: read `x-forwarded-for` via `headers()`, call `checkRateLimit({key:'pesan:'+ip, limit:30, windowMs:60_000})`; when denied render a plain "Terlalu banyak permintaan, coba lagi sebentar." screen instead of the menu (no checkout). Fail-open behavior comes from `checkRateLimit`.

- [ ] **Step 6: Add `menuHref` override to CustomerTabBar**

`CustomerTabBar({..., menuHref?})`: default to existing `/m/${tableToken}` behavior; `/pesan` passes `menuHref="/pesan"`.

- [ ] **Step 7: Verify menu table flow unchanged**

Run: `npx tsc --noEmit`. Expected: PASS. Manually confirm `app/m/[token]/page.tsx` still renders `CartSheet token={token}` with default store.

- [ ] **Step 8: Commit**

```bash
git add app/pesan components/customer lib/store.ts lib/cart-ui.ts middleware.ts
git commit -m "feat(remote): add public ordering page and isolated cart"
```

---

### Task 6: Remote checkout sheet, status page, and cancellation

**Files:**
- Create: `components/customer/remote-cart-sheet.tsx`
- Create: `app/api/orders/[token]/cancel/route.ts`
- Modify: `app/order/[token]/page.tsx`, `components/customer/order-status-client.tsx`, `components/customer/customer-tabbar.tsx`, `lib/types.ts`

**Interfaces:**
- Consumes: `remoteOrderSchema`, `"asap"` estimate, `useRemoteCartStore`, `CartLines`, existing `PayButton`.
- Produces: status page knows `channel`, `scheduled_for`, `release_at`, `pickup_code` from `/api/orders/[token]`.

- [ ] **Step 1: Build remote checkout sheet**

`RemoteCartSheet({ minutes, activeOrders, holdMinutes, turnstileSiteKey })`: fields name, phone, notes, pickupMode radio, scheduled slot `<select>` generated from `now + 20 min` in 15-minute increments for the next 7 days (using `nextSlotIso`/`isSlotIso`), policy text (`Tidak ada refund setelah pesanan diproses dapur. Pesanan ditahan ${holdMinutes} menit setelah siap.`), `Checkbox agreed`, Turnstile widget when `turnstileSiteKey` set (script from `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`, render into ref, token in state). Submit POST to `/api/orders/remote`, then `window.location.assign('/order/'+data.access_token)`. Show estimate `${estimateMinutes(minutes, activeOrders)} menit` for ASAP.

- [ ] **Step 2: Add cancel endpoint**

`app/api/orders/[token]/cancel/route.ts`: POST, rate-limit via `checkRateLimit`, call RPC `cancel_remote_order(p_access_token, p_reason)`; 400 for invalid state, 404 missing token; return `{success:true}`.

- [ ] **Step 3: Let `/pay` serve remote orders**

`app/api/orders/[token]/pay/route.ts` currently selects `*, order_items(*), tables(is_active)` and rejects when `!order.tables?.is_active`. Remote orders have `table_id = NULL`, so every remote invoice would fail. Change the guard to:

```ts
const isRemote = order.channel === 'remote'
if (!isRemote && !order.tables?.is_active) {
  return NextResponse.json({ error: 'Meja tidak aktif. Hubungi kasir.' }, { status: 400 })
}
```

Add `channel` to the select. Everything else (3-attempt cap, `invoice_duration: 1800`, redirect URLs, pending-invoice reuse) stays identical.

- [ ] **Step 4: Extend public order API**

In `app/api/orders/[token]/route.ts` add `channel, scheduled_for, release_at, pickup_code` to SELECT. Do not select `customer_phone`. In `app/order/[token]/page.tsx`, pass `remoteHref='/pesan'` when `tables` is null.

- [ ] **Step 5: Extend status client**

`order-status-client.tsx`: for `channel==='remote'` show `PICKUP` badge, pickup code 4 digits, scheduled time, `Menunggu jadwal` step before `accepted`, and `Batalkan pesanan` button when status ∈ `pending|scheduled|accepted`. Cancellation calls new endpoint; on success refresh. `handleBackToMenu` navigates `/pesan` when `remoteHref` provided. Update `lib/types.ts` union with `scheduled`, `tidak_diambil` and new fields.

- [ ] **Step 6: Verify typecheck**

Run: `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add components/customer app/api/orders app/order lib/types.ts
git commit -m "feat(remote): add checkout, status, and cancellation UI"
```

---

### Task 7: Staff surfaces — kitchen, queue, cashier handoff

**Files:**
- Modify: `app/dashboard/kitchen/page.tsx`, `app/queue/page.tsx`, `app/admin/(dashboard)/orders/page.tsx`, `app/api/admin/orders/route.ts`, `components/admin/order-actions.tsx`
- Create: `app/api/admin/orders/handoff/route.ts`
- Test: `tests/handoff.test.mts`

**Interfaces:**
- Consumes: `handoff_remote_order` RPC, `maskPhone`, requireFeature('pos','full') for handoff, requireFeature('orders','view') for list.
- Produces: staff list query with `channel`, `pickup_code`, `customer_phone_masked`, `scheduled_for` and `target_time`.

- [ ] **Step 1: Write failing handoff contract test**

`tests/handoff.test.mts` reads `app/api/admin/orders/handoff/route.ts` and asserts:
```ts
const src = readFileSync(new URL('../app/api/admin/orders/handoff/route.ts', import.meta.url), 'utf8')
assert.match(src, /p_pickup_code/)
assert.match(src, /status: 400/)
assert.match(src, /requireFeature\('pos', 'full'\)/)
assert.doesNotMatch(src, /customer_phone/)
```
Run: `node --test "tests/handoff.test.mts"`. Expected: FAIL (file missing).

- [ ] **Step 2: Implement handoff route**

`app/api/admin/orders/handoff/route.ts`: POST with `{orderId, pickupCode}`; `requireFeature('pos','full')`; validate 4-digit string; call RPC `handoff_remote_order(p_order_id, p_pickup_code, p_actor)`; return `{success:true, order_code}` or 400 `Kode ambil salah` / 404. Never echo phone.

- [ ] **Step 3: Run handoff test**

Run: `node --test "tests/handoff.test.mts"`. Expected: PASS.

- [ ] **Step 4: Kitchen badge, target time, and the `accepted` gap**

`app/dashboard/kitchen/page.tsx`: select `channel, scheduled_for, release_at` additionally; in card header show `Badge` "PICKUP" when `channel==='remote'`; show target time `scheduled_for` (remote) or `accepted_at+30m` (table) formatted with `formatJakartaTime`; sort by target time ascending; keep the overdue marker on `accepted_at` and the existing transitions unchanged.

Also fix the pre-existing mismatch that would hide every prepaid order: `apply_payment_status` (migration 013) sets `order_status='accepted'`, but the kitchen query only asks for `['paid','preparing','ready']`, so paid QR orders never appear. Add `'accepted'` to that `.in(...)` list, render it with the same "Menunggu" badge as `paid`, and give it the same "Mulai masak" action. In `app/api/admin/orders/route.ts` add `accepted: ['preparing']` to `validTransitions`; in `components/admin/order-actions.tsx` add `case 'accepted'` returning the same action as `paid`. These are additive and leave POS behaviour untouched.

- [ ] **Step 5: Public queue privacy fix**

`app/queue/page.tsx`: select only `short_number, order_code`; remove `customer_name` state and `initials()` rendering; include remote orders by dropping `.neq('payment_status','paid')` (keep `order_status='ready'`, `serving_method='ambil_sendiri'`); add `channel` to the select and render a `PICKUP` label for remote rows. Note the realtime filter string must stay a valid PostgREST filter — keep `filter: "order_status=eq.ready,serving_method=eq.ambil_sendiri"` unchanged. This fixes the existing wrong filter and removes PII from the public screen.

- [ ] **Step 6: Cashier column, filter, search, and Serahkan**

`app/admin/(dashboard)/orders/page.tsx`: add Channel column + filter buttons (`Semua`/`QR Meja`/`Online`/`Kasir`) and search input; `app/api/admin/orders/route.ts` accepts `?channel=&q=` where `q` matches `short_number::text`, `pickup_code`, or last 4 of `customer_phone` using `.or(...)`. After fetching, redact phone server-side using `can(user.role, 'approval', 'full')` (import `can` from `lib/permissions`, `getSessionUser` already called by `requireFeature('orders','view')` — call `getSessionUser()` once and pass the role through): when false, replace `customer_phone` with `maskPhone(value)` and never send the raw value. `components/admin/order-actions.tsx`: for ready remote orders show `Serahkan` button opening a dialog for the 4-digit code → POST handoff route.

Also fix the same `accepted` gap in the legacy admin list: `app/admin/(dashboard)/orders/page.tsx` filters `payment_status==='paid'` and hides `completed|cancelled`, which already includes `accepted`; verify by inspection and leave as is. `app/admin/(dashboard)/orders/actions.ts` needs `accepted: ['preparing']` in its `validTransitions` map so the legacy screen can also advance an accepted order.

- [ ] **Step 7: Commit**

```bash
git add app/dashboard/kitchen app/queue app/admin app/api/admin/orders components/admin tests/handoff.test.mts
git commit -m "feat(remote): add pickup badges, handoff, and queue privacy fix"
```

---

### Task 8: Admin settings and channel-filtered reports

**Files:**
- Create: `app/dashboard/(dashboard)/settings/page.tsx`, `layout.tsx`, `actions.ts`
- Modify: `lib/permissions.ts`, `components/admin/sidebar.tsx`, `components/admin/topbar.tsx`, `middleware.ts`, `app/dashboard/(dashboard)/reports/actions.ts`, `app/dashboard/(dashboard)/reports/page.tsx`

**Interfaces:**
- Consumes: `update_store_settings` RPC; `getSalesReport(range, date, channel?)`.
- Produces: admin-only settings page at `/dashboard/settings`; channel-aware report API.

- [ ] **Step 1: Add route + nav**

`middleware.ts` add `'/dashboard/settings': ['admin']`. `lib/permissions.ts` NAV_GROUPS adding `{ feature:'catalog', name:'Pengaturan Pesan Online', href:'/dashboard/settings', level:'full' }`. `components/admin/sidebar.tsx` ICONS add a Lucide `SettingsIcon`; `components/admin/topbar.tsx` PAGE_TITLES add label.

- [ ] **Step 2: Add settings server action**

`app/dashboard/(dashboard)/settings/actions.ts`: `getRemoteSettings()` (requireFeature('catalog','full'), select 5 fields from store_settings), `saveRemoteSettings(input)` validates with zod (booleans, positive ints, hours object shape) then calls RPC `update_store_settings(p_settings, p_actor)`.

- [ ] **Step 3: Build settings page**

`app/dashboard/(dashboard)/settings/page.tsx`: client form with `Switch` for `Tutup sementara pesan online` (inverted `online_ordering_enabled`), 7 day rows with open/close time inputs, number inputs for kapasitas/estimasi/batas tahan, save button + toast. Layout guards `catalog/full` via `guardPage`.

- [ ] **Step 4: Add report channel filter**

`getSalesReport(range, date, channel?)`: add `channel` to SELECT; when `channel` provided, apply `.eq('channel', channel)` to orders and to `order_items` nested query via `.eq('orders.channel', channel)`; add `channelCounts` to return value. `ReportsPage`: channel `<select>` with `Semua/QR Meja/Online/Kasir`, pass to action, show breakdown chips from `channelCounts`.

- [ ] **Step 5: Verify typecheck**

Run: `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/dashboard middleware.ts lib/permissions.ts components/admin app/api
git commit -m "feat(remote): add admin settings and channel-filtered reports"
```

---

### Task 9: Final verification, env docs, and manual test matrix

**Files:**
- Modify: `.env.example`
- Modify: `README.md` (short section)
- Test: all `tests/*.test.mts`

**Interfaces:**
- Consumes: all prior tasks.
- Produces: documented env keys and a signed-off test matrix.

- [ ] **Step 1: Document env**

Add to `.env.example`:
```
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
```
README: migration `021_remote_pickup.sql` must be applied manually; Turnstile optional in dev, required when secret set.

- [ ] **Step 2: Run unit tests**

Run: `node --test "tests/*.test.mts"`. Expected: all PASS.

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`. Expected: PASS with no output.

- [ ] **Step 4: Run production build**

Run: `npm run build`. Expected: PASS.

- [ ] **Step 5: Manual test matrix (user applies migration first)**

Record result of each scenario:
1. Store closed / toggle off → `/pesan` shows Tutup, POST `/api/orders/remote` returns 403.
2. ASAP order → invoice → Xendit webhook → `order_status='accepted'` in kitchen with PICKUP badge.
3. Scheduled order → paid → `scheduled` → cron `release_scheduled_orders()` at `release_at` → `accepted` in kitchen.
4. Late payment after timeout → no kitchen entry, `payments.status='refund_pending'`, activity log present.
5. Handoff with wrong code → 400, order stays `ready`.
6. Ready > `pickup_hold_minutes` → cron sets `tidak_diambil`, activity log, payment still paid.
7. Burst beyond `max_active_online_orders` → RPC rejects, no order rows; rate limit returns 429 after 5/min.
8. Cancel while `accepted` → allowed, payment `refund_pending`; cancel while `preparing` → 400 and unchanged.

- [ ] **Step 6: Commit and report**

```bash
git add .env.example README.md
git commit -m "docs(remote): document env and migration steps"
```
Final message lists changed files, migration path, commands run + results, and manual test outcomes.
