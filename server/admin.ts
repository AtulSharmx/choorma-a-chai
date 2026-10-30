import { Router } from 'express';
import { requireRole } from './auth.ts';
import { awardStamp, returnPerk } from './customers.ts';
import type { DB } from './db.ts';
import { notifyOrderStatus, notifyRewardReady } from './notify.ts';
import { eventStream, orderBus } from './orders.ts';
import { getSettings, setSetting } from './settings.ts';
import { businessDay, type OrderType } from './time.ts';

const LIVE = "status IN ('new', 'preparing', 'ready', 'out_for_delivery')";
// The one next step for each live status. Cancel / Reject is allowed from any live status.
const NEXT: Record<OrderType, Record<string, string>> = {
  pickup: { new: 'preparing', preparing: 'ready', ready: 'completed' },
  delivery: { new: 'preparing', preparing: 'out_for_delivery', out_for_delivery: 'delivered' },
};
const STAMP: Record<string, string> = {
  preparing: 'accepted_at',
  ready: 'ready_at',
  out_for_delivery: 'ready_at',
  completed: 'closed_at',
  delivered: 'closed_at',
  not_found: 'closed_at',
  cancelled: 'closed_at',
};

/** Adds each order's items (name, size, qty — no prices; `free: true` marks the Kulhad Club chai). */
export function withLines<T extends { id: string }>(db: DB, orders: T[]) {
  if (!orders.length) return [];
  const lines = db
    .prepare(
      `SELECT order_id AS orderId, name, size, qty, unit_price = 0 AS free FROM order_items
       WHERE order_id IN (${orders.map(() => '?').join(', ')}) ORDER BY rowid`,
    )
    .all(...orders.map((o) => o.id)) as { orderId: string; free: number }[];
  return orders.map((o) => ({
    ...o,
    lines: lines.filter((l) => l.orderId === o.id).map(({ orderId: _, free, ...l }) => (free ? { ...l, free: true } : l)),
  }));
}

/** Live Orders screen API: counter and owner. */
export function adminRouter(db: DB) {
  const r = Router();
  r.use(requireRole(db, 'owner', 'counter'));

  r.get('/live', (_req, res) => {
    const day = businessDay(Date.now());
    // The day's numbers for the strip above the board. Money (sales) is for the owner only, like Reports.
    const today = db
      .prepare(
        `SELECT COUNT(*) FILTER (WHERE status NOT IN ('cancelled', 'not_found')) AS orders,
                COALESCE(SUM(total) FILTER (WHERE status IN ('completed', 'delivered')), 0) AS sales
         FROM orders WHERE business_day = ?`,
      )
      .get(day) as { orders: number; sales: number };
    const orders = db
      .prepare(
        `SELECT id, token, type, status, name, note, total, created_at AS createdAt, seen_at AS seenAt,
                payment_method AS paymentMethod, discount, discount_kind AS discountKind, coupon_code AS couponCode, phone, address_building AS building, address_flat AS flat,
                address_landmark AS landmark, lat, lng, distance_m AS distanceM, location_accuracy_m AS accuracyM
         FROM orders WHERE ${LIVE} ORDER BY created_at`,
      )
      .all() as { id: string; type: OrderType; phone: string; [k: string]: unknown }[];
    // Fake-order protection: how this number's past deliveries went.
    const history = db.prepare(
      `SELECT COUNT(*) FILTER (WHERE status = 'delivered') AS delivered, COUNT(*) FILTER (WHERE status = 'not_found') AS failed
       FROM orders WHERE phone = ? AND type = 'delivery'`,
    );
    res.json({
      orders: withLines(db, orders).map(({ phone, building, flat, landmark, lat, lng, distanceM, accuracyM, ...o }) => ({
        ...o,
        // Phone and address only for delivery orders.
        delivery:
          o.type === 'delivery'
            ? { phone, building, flat, landmark, lat, lng, distanceM, accuracyM, ...(history.get(phone) as object) }
            : null,
      })),
      acceptingOrders: getSettings(db).acceptingOrders,
      deliveryEnabled: getSettings(db).deliveryEnabled,
      businessDay: day,
      today: res.locals.role === 'owner' ? today : { orders: today.orders },
    });
  });

  r.post('/orders/:id/status', (req, res) => {
    const id = req.params.id;
    const o = db.prepare('SELECT status, type, phone FROM orders WHERE id = ?').get(id) as
      | { status: string; type: OrderType; phone: string }
      | undefined;
    if (!o) return void res.status(404).json({ error: 'Order not found.' });
    const to = req.body?.status;
    const allowed =
      to === NEXT[o.type][o.status] ||
      (to === 'cancelled' && o.status in NEXT[o.type]) ||
      (to === 'not_found' && o.status === 'out_for_delivery');
    if (!allowed)
      return void res.status(409).json({ error: 'Someone already updated this order. The screen is up to date now.' });
    const now = Date.now();
    let unlocked = false; // this order's kulhad completed the customer's card
    db.transaction(() => {
      db.prepare(`UPDATE orders SET status = ?, ${STAMP[to]} = ?, seen_at = COALESCE(seen_at, ?) WHERE id = ?`).run(
        to,
        now,
        now,
        id,
      );
      // Customer not found / refused = 1 strike. Two strikes switch off cash on delivery (see orders.ts).
      if (to === 'not_found')
        db.prepare(
          'INSERT INTO customers (phone, strikes) VALUES (?, 1) ON CONFLICT (phone) DO UPDATE SET strikes = strikes + 1',
        ).run(o.phone);
      // Kulhads only once it's handed over; the one that completes the card unlocks the free chai.
      if (to === 'completed' || to === 'delivered') unlocked = awardStamp(db, id);
      if (to === 'cancelled') returnPerk(db, id);
    })();
    orderBus.emit('change', id);
    if (to === 'ready' || to === 'out_for_delivery') void notifyOrderStatus(db, id); // push, in the background
    if (unlocked) void notifyRewardReady(db, id);
    res.json({ ok: true });
  });

  r.post('/orders/:id/seen', (req, res) => {
    const { changes } = db.prepare('UPDATE orders SET seen_at = COALESCE(seen_at, ?) WHERE id = ?').run(Date.now(), req.params.id);
    if (!changes) return void res.status(404).json({ error: 'Order not found.' });
    orderBus.emit('change', req.params.id);
    res.json({ ok: true });
  });

  // Paid — Cash / Paid — UPI; null un-marks a mistake.
  r.post('/orders/:id/paid', (req, res) => {
    const method = req.body?.method;
    if (!['cash', 'upi', null].includes(method)) return void res.status(400).json({ error: 'Choose Cash or UPI.' });
    const current = db.prepare('SELECT payment_method FROM orders WHERE id = ?').get(req.params.id) as
      | { payment_method: string | null }
      | undefined;
    if (!current) return void res.status(404).json({ error: 'Order not found.' });
    if (current.payment_method === 'online') return void res.status(409).json({ error: 'This order was paid online.' });
    db.prepare('UPDATE orders SET payment_method = ?, paid_at = ? WHERE id = ?').run(method, method && Date.now(), req.params.id);
    orderBus.emit('change', req.params.id);
    res.json({ ok: true });
  });

  // Top-bar switches: { acceptingOrders } and/or { deliveryEnabled }.
  r.post('/switches', (req, res) => {
    const b = req.body ?? {};
    const keys = (['acceptingOrders', 'deliveryEnabled'] as const).filter((k) => k in b);
    if (!keys.length || keys.some((k) => typeof b[k] !== 'boolean'))
      return void res.status(400).json({ error: 'Bad switch value.' });
    for (const k of keys) setSetting(db, k, b[k]);
    orderBus.emit('change', 'settings');
    res.json({ ok: true });
  });

  // Tells open Live Orders screens to refresh. Sends only ids, never order details.
  r.get('/events', (req, res) =>
    eventStream(req, res, (send) => {
      orderBus.on('change', send);
      return () => orderBus.off('change', send);
    }),
  );

  return r;
}
