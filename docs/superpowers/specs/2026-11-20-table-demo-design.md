# Table-ordering demo — design (20 Nov 2026)

## Why

The app on `main` was built for one cafe, Choorma à Chai: pickup at the counter plus home delivery within 500 m.
Atul now wants a version to **demo to other cafes and restaurants**: dine-in ordering from the table.
It is the same project with the same look, menu, logo, website, coupons, birthday offer, reports and notifications.
Only the changes below are made. It lives on the git branch `table-demo`, so `main` stays the Choorma version.

## Goals

1. **One way to order: at a table.** Remove pickup and home delivery completely, and everything that exists only for them:
   - the GPS/location check and distance;
   - the address fields;
   - the delivery fee, minimum order and free-delivery nudge;
   - cash-on-delivery rules, the new-customer COD cap, strikes, block/unblock and "Customer not found";
   - the rider slip, the Delivery ON/OFF switch and the delivery cut-off time;
   - the delivery settings and delivery wording in reports;
   - the website's pickup/delivery section;
   - the customer's free cancel before accept, which was delivery-only;
   - the out-for-delivery push;
   - the counter token screen `/screen` and its sidebar link, which were pickup-only.
2. **Tables.**
   - Owner setting `tableCount` (default 4, allowed 1–50).
   - Each table has its own QR code, which opens `/menu?table=N`.
   - The order stores its table number.
   - Live Orders cards, the kitchen slip (KOT), Order History and the customer's order page show **TABLE N** where PICKUP/DELIVERY used to be.
3. **Customer flow.**
   - Scanning a table QR remembers the table for that browser tab (sessionStorage), and the menu header shows "Table N".
   - The checkout has no Pickup/Delivery choice. It shows "Table N" with a Change link.
   - When the menu was opened without a table (website, Instagram link), the checkout asks "Which table are you at?" with one button per table. Place order stays disabled with the reason "Choose your table" until one is picked.
   - The server rejects a table outside 1..tableCount.
4. **Order steps.**
   - Internal statuses do not change: new → preparing → ready → completed (plus cancelled).
   - Staff buttons: Accept → Mark ready → **Served** (was "Collected").
   - The customer sees Received → Preparing → Served. While the order is ready it shows "Coming to your table".
   - The in-page ready alert and the ready push keep working with new text: "#22 is ready — it's coming to Table 3."
   - Nothing says "collect at the counter" any more.
5. **Payment.**
   - "Pay with UPI" (Razorpay, test mode now) is always offered whenever the Razorpay keys are set.
   - The owner's "Online payment" switch is removed from Settings and from the server.
   - "Pay at counter" stays: the customer pays when leaving, by cash or UPI. As today, a counter order counts as paid once it is closed (Served).
   - Without keys, the UPI choice shows "Not available right now", as it does today. The yellow test-mode bar stays.
6. **QR page (Settings).**
   - One printable QR card per table: "Table N · Scan to order".
   - It replaces the single "pickup or delivery within 500 m" QR.

## Phase 2 (built after phase 1 is checked): Kulhad Club stamps → points

1. **Earning points.**
   - When an order is closed as Served, the customer earns `floor(total × earnPercent / 100)` points. `total` is what they actually paid, after any discount.
   - `earnPercent` is an owner setting, default 5.
   - Points follow the bill, so splitting orders gains nothing, and the old "one per day" limit goes.
   - Orders that are never served earn nothing.
2. **Using points.**
   - 1 point = ₹1 off.
   - Points can be used once the balance reaches `minPoints`, an owner setting with default 50.
   - One order uses `min(balance, floor(subtotal / 2))` points, so points cover at most half the bill.
   - Only one discount per order: points, coupon or birthday.
   - A cancelled order gives its points back.
3. **The card.**
   - It shows progress to `minPoints`: "38 of 50 points — 12 more for ₹50 off".
   - At `minPoints` or more it becomes the gold ticket: "₹N off ready · Use points".
   - A chip next to the profile icon shows the points.
   - When the balance first crosses `minPoints`, a push goes out.
4. **The checkout.**
   - It shows "You'll earn N points on this order".
   - A suggestion card reads "Use N points (₹N off)".
5. **What it replaces.** The free Large chai and its reward-chai setting, `KULHADS_FOR_REWARD`, the `free_chai` discount and "Give FREE Large Chai". The name stays "Kulhad Club".
6. **Database.** Phase 1's database change already allows the `'points'` discount, so phase 2 only adds columns.

## Non-goals

These are not part of this work:
- table names, occupied/free tables, waiter calls, bill splitting, or running tabs;
- points expiry or tiers;
- any change to the menu, coupons, birthday offer, offer banner, notifications broadcast or menu manager;
- website changes beyond the pickup/delivery section and order wording.

## Anti-goals

The work fails if any of these happen:
- the long random order id or the phone-number privacy rules get weaker;
- an order can be placed for a table that doesn't exist;
- prices are trusted from the client;
- the Choorma version on `main` is changed.

## Data

The `orders` table is rebuilt once, because SQLite can't change a CHECK constraint.
- `type` allows `'table'`. Old rows keep `pickup`/`delivery`, and new orders are always `'table'`.
- `discount_kind` allows `'points'`.
- A new `table_no INTEGER` column holds the table number.
- The migration uses `PRAGMA defer_foreign_keys = ON`, because `order_items` references `orders`. It recreates the indexes.
- The delivery columns stay, unused.
- Settings drop the delivery keys and `onlinePayment`, and add `tableCount`.
- `getSettings` returns only known keys, so stale rows in an old database don't leak to the client.

## Approaches

- **A. A branch in this repo (picked).** `main` keeps Choorma. It is the simplest option, and fixes can move between the two branches.
- **B. A copied folder.** It duplicates everything, and fixes have to be made twice.
- **C. A delivery/table mode switch in one codebase.** It keeps all the delivery code and doubles the testing, while the request was to remove it.

## Left to the builder

- Exact copy beyond the wording above.
- CSS. The table picker reuses the existing choice cards.
- Test updates: delete the delivery tests and add table tests.
- Updating `CLAUDE.md` on this branch so it describes the table demo.
