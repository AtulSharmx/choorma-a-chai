# Table-ordering demo, phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the pickup + home-delivery app into a dine-in table-ordering demo: 4 tables with their own QR, no pickup or delivery anywhere, and Pay with UPI always offered.

**Architecture:**
- Orders get a new `type = 'table'` and a `table_no`. A one-time rebuild of the `orders` table loosens the CHECK constraints.
- Everything delivery-only is deleted, not hidden.
- The customer's table comes from `?table=N` in the QR link, is kept in sessionStorage, and is checked again by the server against the `tableCount` setting.

**Tech Stack:** Node 24 native TypeScript (no parameter properties, `erasableSyntaxOnly`), Express 5, better-sqlite3, React 19 + Vite 8, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-20-table-demo-design.md`

## Global Constraints

- Branch `table-demo` only. Never touch `main`. Commit only when the user asks.
- The server always recomputes prices. It never trusts prices from the client.
- The long random order id stays the only lookup. Public APIs never return phone numbers.
- Migrations are append-only. Never edit an existing entry in `MIGRATIONS`.
- Minimum 14px text and 44px touch targets. Status is shown with colour + text + icon.
- Customer copy, exactly:
  - "Table N"
  - "Which table are you at?"
  - "Choose your table"
  - "Coming to your table"
  - "#22 is ready — it's coming to Table 3."
  - "Pay at counter" with the hint "Cash or UPI, when you leave"
  - "Pay with UPI"
- Staff copy: the last step button is "Served". Cards and slips say "TABLE N".
- `tableCount` defaults to 4 and allows 1–50.
- Delete the dead code. Don't leave delivery branches behind flags.
- Do not touch the Kulhad Club, free chai, birthday, coupons, offers or menu manager in this phase. Phase 2 does points.

## Review Focus

1. **An old database** (`data/app.db`, `data/demo.db`) with pickup/delivery rows, including live `out_for_delivery` orders, must open without errors. The rows must survive with their `order_items`, and Order History must still list them. Test: Task 1, `migration keeps old orders and items`.
2. **A bad `?table=` value.** `/menu?table=7` with 4 tables, `?table=abc` or `?table=0` must be ignored, so the checkout shows the picker. The server rejects these with 400 "Please choose your table." Tests: Task 1 `rejects tables outside 1..tableCount` and Task 2 `tableFrom`.
3. **Table count lowered after a table was remembered** (the owner sets 3 while a phone remembers table 4). The checkout must show the picker, never send table 4. Test: Task 2 `validTable`.
4. **Razorpay keys missing.** `onlinePayment` must be false, Pay with UPI shows "Not available right now", and Pay at counter still places the order. Test: Task 1 `status onlinePayment follows keys only`.
5. **Reloading `/cart`** after scanning must keep the table. A new tab opened without a QR must ask for it. Test: Task 2 `tableFrom` + the manual check in Task 5.

---

### Task 1: Server — tables in, delivery out

**Files:**
- Modify: `server/db.ts`, `server/settings.ts`, `server/time.ts`, `server/pricing.ts`, `server/payments.ts`, `server/orders.ts`, `server/admin.ts`, `server/owner.ts`, `server/notify.ts`, `server/app.ts`, `server/index.ts` (only if it mentions `/screen` or delivery), `server/site.ts`
- Delete: `server/geo.ts`, `server/screen.html`, `server/delivery.test.ts`
- Test: update `server/orders.test.ts`, `server/pricing.test.ts`, `server/time.test.ts`, `server/admin.test.ts`, `server/manage.test.ts`, `server/payments.test.ts`, `server/push.test.ts`, `server/loyalty.test.ts`, `server/customerFlow.test.ts`, `server/site.test.ts`, `server/testServer.ts`

**Interfaces (produces):**
- `time.ts`: `export type OrderType = 'table'` and `orderingClosedReason(ms: number, s: Settings): string | null`. The `type` parameter and the delivery branch go.
- `settings.ts`, the `Settings` type:
  - Removes `deliveryEnabled`, `deliveryCutoffTime`, `deliveryRadiusM`, `deliveryMinOrder`, `freeDeliveryAbove`, `deliveryFee` and `onlinePayment`.
  - Keeps `cafeLat` and `cafeLng`, which the website's map links use.
  - Adds `tableCount: number` (default 4, EDITABLE `int(1, 50)`).
  - `getSettings` returns only the keys in `DEFAULT_SETTINGS`.
- `payments.ts`: `onlinePaymentOn(): boolean`, which is just "Razorpay keys are set" and takes no database.
- `pricing.ts`: `priceOrder({ lines, discount, coupon, customer, menu, settings, day })` returns `{ lines, subtotal, discount, total }`. There is no `type` and no `deliveryFee`.
- **HTTP: `POST /api/orders`**
  - Body: `{ table: number, name, phone, note?, lines, discount?, payment?: 'online' }`.
  - Responses are the same as today: 201 `{id, token}`, or 202 `{pay}` for online payment.
  - An invalid table (not an integer in 1..`tableCount`) gets 400 `{ error: 'Please choose your table.' }`.
  - The order is stored with `type='table'` and `table_no`.
- **HTTP: `POST /api/orders/quote`** takes `{ lines, discount? }` and returns `{ subtotal, discount, total }`.
- **HTTP: `GET /api/orders/:id`** returns `{ token, table, status, name, note, subtotal, discount, total, createdAt, discountKind, couponCode, paymentMethod, stamped, lines, yours }`. `table` is `table_no` and is null for old rows.
- **HTTP: removed routes.** `POST /api/orders/:id/cancel`, `GET /screen`, `GET /api/screen` and `POST /api/admin/customers/:phone/block` all return 404.
- **HTTP: `GET /api/status`**
  - Drops `deliveryClosedReason` and `delivery`.
  - Adds `tableCount`.
  - `onlinePayment` is `onlinePaymentOn()`.
- **HTTP: `GET /api/admin/live`**
  - Each order is `{ id, token, type, table, status, name, note, total, createdAt, seenAt, paymentMethod, discount, discountKind, couponCode, lines }`, with no `delivery` and no phone.
  - Live statuses are `new`, `preparing` and `ready`.
  - Drops `deliveryEnabled`.
- **HTTP: `POST /api/admin/switches`** accepts only `{ acceptingOrders }`.
- **HTTP: `POST /api/admin/orders/:id/status`**
  - Next steps are `new→preparing→ready→completed`, the same for every order type.
  - `cancelled` is allowed from any live status.
  - `not_found` and strikes go.
- **HTTP: `GET /api/admin/history`** returns `table` and drops the delivery fields.
- **HTTP: `GET /api/admin/customers`** drops `delivered`, `failed`, `strikes` and `blocked`.
- **HTTP: `GET /api/admin/reports`** drops `deliveries`. `cancelled` counts only `'cancelled'`.
- **Ready push body:** ``#${token} is ready — it's coming to Table ${table}.``. When `table` is null it is ``#${token} is ready.``. The out-for-delivery push goes.

- [ ] **Step 1: Write the failing tests**
  - In `orders.test.ts`:
    - `places a table order`: POST with `table: 3` → 201. GET returns `table === 3`, and the database row has `type === 'table'`.
    - `rejects tables outside 1..tableCount`: `0`, `5`, `'2'`, `2.5` and a missing table → 400 "Please choose your table.". After `tableCount` is set to 6, `5` → 201.
    - `cancel route is gone` → 404.
  - In `admin.test.ts`:
    - `ready → completed is the last step`.
    - `not_found is refused` → 409.
    - `/live has table and no phone`.
  - In `payments.test.ts`:
    - `status onlinePayment follows keys only`: true with the env keys set, even when the old `onlinePayment` settings row holds `false`.
  - In `manage.test.ts`:
    - `tableCount accepts 1..50 only`.
    - `getSettings ignores stale keys`: insert a row `deliveryFee` and check that `getSettings` has no `deliveryFee`.
  - In `db.test.ts` (new):
    - `migration keeps old orders and items`. Open a temp file database. Run the migrations up to the rebuild by slicing: export `MIGRATIONS` and add an optional `upTo` parameter to `openDb`, used only by tests. Insert a pickup order, a delivery `out_for_delivery` order and their items. Reopen with all migrations. Check that both orders and their items remain, that `PRAGMA foreign_key_check` returns `[]`, and that an insert with `type='table', discount_kind='points', table_no=2` works.
  - In `site.test.ts`:
    - `/screen is 404`.
    - The home page has no "delivery" or "pickup" and has "table".
- [ ] **Step 2: Run them and make sure they fail.** Run `node --test server/`. The new tests fail.
- [ ] **Step 3: Implement the interfaces above.**
  - The migration is appended as one entry. It runs inside `openDb`'s transaction:
    - `PRAGMA defer_foreign_keys = ON`;
    - `CREATE TABLE orders_new` with every current column, `type CHECK (type IN ('pickup','delivery','table'))`, `discount_kind CHECK (... 'points')`, `table_no INTEGER` and the same `payment_method` CHECK;
    - `INSERT INTO orders_new (cols) SELECT cols FROM orders`;
    - `DROP TABLE orders`;
    - `ALTER TABLE orders_new RENAME TO orders`;
    - recreate `orders_phone`, `orders_status` and `orders_device`.
  - The website (`site.ts`) replaces the pickup/delivery block with a short "Order from your table" block: scan the QR on your table, order, we bring it to you, pay at the counter or with UPI.
  - Remove the delivery tests from every test file, and delete `delivery.test.ts`.
- [ ] **Step 4: Run all tests.** Run `npm test`. tsc passes and every test passes. (tsc may still flag `web/` files until Tasks 2–3 land. Only `server/` must be clean at this point.)

### Task 2: Customer web — table instead of pickup/delivery

**Files:**
- Modify: `web/customer/Cart.tsx`, `web/customer/cart.ts`, `web/customer/Customer.tsx`, `web/customer/Menu.tsx`, `web/customer/Order.tsx`, `web/customer/Me.tsx`, `web/customer/flow.ts`, `web/styles.css` (remove dead delivery styles)
- Delete: `web/customer/location.ts`
- Test: `web/customer/flow.test.ts`

**Interfaces:**
- Consumes the Task 1 HTTP shapes.
- Produces in `flow.ts`:
  - `tableFrom(search: string): number | null`. It reads `table` from the query string, accepts only a positive integer string (`/^[1-9]\d{0,1}$/`) and otherwise returns null.
  - `validTable(t: number | null, tableCount: number): number | null`.
- The table is stored in sessionStorage under the key `'table'`. Add `loadSession` and `saveSession` to `web/storage.ts`, mirroring the existing `load`/`save` with the same try/catch.

- [ ] **Step 1: Write the failing tests** in `flow.test.ts`:
  - `tableFrom`: `'?table=3'→3`, `'?table=0'→null`, `'?table=abc'→null`, `'?table=3.5'→null`, `''→null`, `'?item=12&table=2'→2`.
  - `validTable`: `(4,4)→4`, `(4,3)→null`, `(null,4)→null`.
- [ ] **Step 2: Run `node --test web/`** and see them fail.
- [ ] **Step 3: Implement.**
  - **`Customer.tsx`:** holds `table` state, initialised from `tableFrom(location.search)` (saved to sessionStorage) or from sessionStorage, and passes it to Menu and Checkout. Do this before Menu's deep-link effect strips the query string.
  - **Menu header:** shows a "Table N" pill when a table is set.
  - **Checkout (`Cart.tsx`):**
    - Remove the "How do you want it?" choice, the location check, the address, the minimum order, the delivery fee and nudge, and every COD text.
    - With a valid table, show a "Table N · Change" row. Without one, show "Which table are you at?" with buttons 1..`status.tableCount`, reusing the `Choice` cards.
    - The order body sends `table`. The sticky button is disabled with "Choose your table" while there is no table.
    - Payment choices: "Pay at counter" (hint "Cash or UPI, when you leave") and "Pay with UPI", which is disabled with "Not available right now" when `!status.onlinePayment`.
  - **`Order.tsx`:**
    - Steps are Received → Preparing → Served. Ready shows "Coming to your table".
    - The full-screen alert text is "#22 is ready — it's coming to Table 3.".
    - Show "Table N" under the token.
    - Remove the cancel button, the address and the delivery steps.
  - **Menu tracker:** while the order is ready it shows "Coming to your table". Nothing says "collect at the counter".
  - **`Me.tsx`:** past orders show "Table N" (or nothing for old rows) instead of PICKUP/DELIVERY.
- [ ] **Step 4: Run `npm test`.** All web tests pass. `tsc --noEmit` reports no errors in `web/customer/`.

### Task 3: Admin web — tables on the board, delivery gone

**Files:**
- Modify: `web/admin/LiveOrders.tsx`, `web/admin/print.tsx`, `web/admin/Settings.tsx`, `web/admin/Customers.tsx`, `web/admin/OrderHistory.tsx`, `web/admin/Reports.tsx`, `web/admin/Admin.tsx`, `web/admin/admin.css` (remove dead styles)

**Interfaces:** consumes the Task 1 HTTP shapes. Produces none.

- [ ] **Step 1: Live Orders.**
  - Remove the Delivery on/off switch, the DELIVERY tag, the address/phone/history/Call customer block and the "Customer not found" action.
  - The card shows a big "TABLE N" where PICKUP was. Old rows without a table show their old type in capitals.
  - The last button is "Served".
  - Payment box copy:
    - "Pay at counter ₹150 · ⏱ Not paid yet · Customer pays at the counter";
    - "Paid online by UPI ₹150 · ✓ Paid · Nothing to collect";
    - the existing FREE Kulhad Club line stays.
- [ ] **Step 2: `print.tsx`.** The KOT shows "TABLE N" in large text next to the token. The rider slip goes. Reprint and Test print still work.
- [ ] **Step 3: Settings.**
  - Remove the delivery section, the delivery cut-off, the online-payment switch and their hints.
  - Add a "Tables" number field (1–50) with the hint "How many tables have a QR code".
  - The QR page shows one card per table: a QR for `${url}/menu?table=N`, "Table N" and "Scan to order", printable as separate cards.
- [ ] **Step 4: Remaining screens.**
  - Customers: remove strikes, block/unblock and delivered/failed.
  - Order History: show "Table N" and remove the address and distance details.
  - Reports: remove the delivery count and the COD wording. Payment methods read "At the counter" and "Online (UPI)".
  - `Admin.tsx`: remove the "Token screen" sidebar link and any delivery hint text.
- [ ] **Step 5: Run `npm test` and `npm run build`.** Both pass, and `tsc` is clean across the whole project.

### Task 4: Docs and helper script

**Files:** `CLAUDE.md`, `UI_GUIDE.md`, `PRINTER_SETUP.md`, `FINAL.md`, `scripts/demo.mjs`

- [ ] **Step 1: `CLAUDE.md`.** Add a short section at the top: "This branch (`table-demo`) is the table-ordering demo for other cafes." Then update sections 6, 8, 9, 10, 11 and 13 so they describe tables and no delivery, pointing to the spec. Remove the delivery section's rules.
- [ ] **Step 2: The other docs.** In `PRINTER_SETUP.md`, remove the rider slip. In `UI_GUIDE.md` and `FINAL.md`, remove the delivery and `/screen` references or mark them as Choorma-only. In `scripts/demo.mjs`, remove the "TV screen" line and print the 4 table links (`/menu?table=1..4`).
- [ ] **Step 3: Run `npm test`.** It passes.

### Task 5: Verification

- [ ] **Step 1: Migrate a copy of a real old database.** Copy `data/demo.db` (or `data/app.db`) into the scratchpad and open it with `openDb`. The order count and order_items count must match the counts before. `PRAGMA foreign_key_check` must be empty.
- [ ] **Step 2: Real browser run in production mode.**
  - On a phone viewport: open `/menu?table=3`, add items, check out, and pay at the counter.
  - On the admin: TABLE 3 card → Accept (KOT shows TABLE 3) → Mark ready (the phone alert says Table 3) → Served.
  - `/menu` without a table: the picker appears and the button reads "Choose your table".
  - Settings shows 4 table QR codes. `/screen` returns 404.
  - Pay with UPI opens Razorpay test mode.
- [ ] **Step 3: Grep for leftovers.** Search for `delivery|pickup|COD|rider|out_for_delivery|not_found|screen` in `web/` and `server/`. Every hit must be legacy-row handling or unrelated, and you must be able to say why for each one.
