import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { deviceOf, linkDevice, perksFor, usePerk } from './customers.ts';
import { menuItems, type DB } from './db.ts';
import { onlinePaymentOn, publicKeyId, razorpay, validPayment } from './payments.ts';
import { normalizePhone } from './phone.ts';
import { priceOrder, PriceError, type Coupon, type Customer, type Discount } from './pricing.ts';
import { rateLimit } from './security.ts';
import { getSettings } from './settings.ts';
import { businessDay, orderingClosedReason, type OrderType } from './time.ts';

/** Emits 'change' with an order id when an order is created or updated ('settings' when a switch flips). */
export const orderBus = new EventEmitter().setMaxListeners(0);

export { normalizePhone };

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Prices the cart in a request body with the server's menu. Throws PriceError with a message for the customer. */
function priceFrom(db: DB, b: Record<string, any>, perks: Customer, day: string) {
  if (!Array.isArray(b.lines) || !b.lines.every((l: unknown) => l && typeof l === 'object'))
    throw new PriceError('Your cart is empty.');
  const d = b.discount;
  let discount: Discount | undefined;
  if (d?.kind === 'coupon' && typeof d.code === 'string' && d.code.length <= 30)
    discount = { kind: 'coupon', code: d.code.trim().toUpperCase() };
  else if (d?.kind === 'birthday') discount = { kind: 'birthday' };
  else if (d?.kind === 'free_chai') discount = { kind: 'free_chai' };
  else if (d != null) throw new PriceError('That offer is not valid.');
  const coupon =
    discount?.kind === 'coupon'
      ? (db.prepare('SELECT * FROM coupons WHERE code = ?').get(discount.code) as Coupon | undefined)
      : undefined;
  const priced = priceOrder({
    lines: b.lines.map((l: { itemId: number; size?: 'S' | 'M' | 'L'; qty: number }) => ({
      itemId: l.itemId,
      size: l.size ?? undefined,
      qty: l.qty,
    })),
    discount,
    coupon,
    customer: perks,
    menu: new Map(menuItems(db).map((i) => [i.id, i])),
    settings: getSettings(db),
    day,
  });
  return { priced, discount };
}

/** What the customer's order page may see: never the phone number. */
function publicOrder(db: DB, id: string) {
  const order = db
    .prepare(
      `SELECT token, table_no AS "table", status, name, note, subtotal, discount, total, created_at AS createdAt,
              discount_kind AS discountKind, coupon_code AS couponCode, payment_method AS paymentMethod, stamped, device
       FROM orders WHERE id = ?`,
    )
    .get(id) as { device: string | null } | undefined;
  if (!order) return null;
  const lines = db
    .prepare('SELECT name, size, qty, unit_price AS unitPrice FROM order_items WHERE order_id = ? ORDER BY rowid')
    .all(id);
  return { ...order, lines };
}

/** Everything needed to save an order (kept as JSON while an online payment is pending). */
type NewOrder = {
  id: string;
  type: OrderType;
  table: number;
  name: string;
  phone: string;
  note: string;
  priced: ReturnType<typeof priceOrder>;
  discount: Discount | null;
  device: string | null; // null: being paid online from a browser whose card is for another number (see /pay)
  requestId?: string; // made by the customer's browser, one per checkout
};

/** Saves the order with the next token of the current business day. Returns the token. */
function placeOrder(db: DB, o: NewOrder, paymentRef: string | null) {
  const now = Date.now();
  const day = businessDay(now);
  const addLine = db.prepare('INSERT INTO order_items (order_id, item_id, name, size, qty, unit_price) VALUES (?, ?, ?, ?, ?, ?)');
  return db.transaction(() => {
    // The perk may be gone: a UPI payment was prepared with it, then it was spent on another order. The money is
    // taken, so the order still goes through; the free chai was ₹0, so leaving it out changes nothing to pay.
    if (!usePerk(db, o.phone, o.discount?.kind, day) && o.discount?.kind === 'free_chai')
      o = { ...o, discount: null, priced: { ...o.priced, lines: o.priced.lines.filter((l) => l.unitPrice > 0) } };
    const { next } = db
      .prepare('SELECT COALESCE(MAX(token), 0) + 1 AS next FROM orders WHERE business_day = ?')
      .get(day) as { next: number };
    db.prepare(
      `INSERT INTO orders (id, token, business_day, type, table_no, name, phone, note, subtotal, discount, total, created_at,
                           discount_kind, coupon_code, device, payment_method, paid_at, payment_ref, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      o.id, next, day, o.type, o.table, o.name, o.phone, o.note,
      o.priced.subtotal, o.priced.discount, o.priced.total, now,
      o.discount?.kind ?? null, o.discount?.kind === 'coupon' ? o.discount.code : null, o.device,
      paymentRef ? 'online' : null, paymentRef ? now : null, paymentRef, paymentRef ? null : (o.requestId ?? null),
    );
    for (const l of o.priced.lines) addLine.run(o.id, l.itemId, l.name, l.size, l.qty, l.unitPrice);
    return next;
  })();
}

/** A Razorpay payment succeeded (checkout callback or webhook, maybe both): place its order once. */
export function confirmOnlinePayment(db: DB, razorpayOrderId: string, paymentId: string) {
  const row = db.prepare('SELECT order_json, paid_at FROM online_payments WHERE razorpay_order_id = ?').get(razorpayOrderId) as
    | { order_json: string; paid_at: number | null }
    | undefined;
  if (!row) return null;
  const order = JSON.parse(row.order_json) as NewOrder;
  const created = db.transaction(() => {
    const { changes } = db
      .prepare('UPDATE online_payments SET paid_at = ?, razorpay_payment_id = ? WHERE razorpay_order_id = ? AND paid_at IS NULL')
      .run(Date.now(), paymentId, razorpayOrderId);
    if (changes) placeOrder(db, order, paymentId);
    return changes > 0;
  })();
  if (created) orderBus.emit('change', order.id);
  const token = db.prepare('SELECT token FROM orders WHERE id = ?').pluck().get(order.id) as number;
  return { id: order.id, token };
}

/**
 * The order belongs to the browser that placed it. Again on a second try: the first answer may have been lost, and the
 * cookie with it. Call only for someone who has proved the order is theirs (its request key, or Razorpay's signature).
 */
function linkOrder(db: DB, req: Request, res: Response, id: string) {
  const o = db.prepare('SELECT phone, device FROM orders WHERE id = ?').get(id) as { phone: string; device: string | null };
  if (o.device && o.device === deviceOf(db, req)?.id) return;
  db.prepare('UPDATE orders SET device = ? WHERE id = ?').run(linkDevice(db, req, res, o.phone), id);
}

const hasOrdered = (db: DB, device: string) => !!db.prepare('SELECT 1 FROM orders WHERE device = ?').get(device);

export function ordersRouter(db: DB) {
  const r = Router();
  const limit = rateLimit(40, 10 * 60_000); // generous: guests on the cafe Wi-Fi share one IP
  // Online payments are prepared while the customer fills in the checkout (so the UPI tap opens instantly),
  // which can happen a few times per order: their own, roomier limit.
  const payLimit = rateLimit(60, 10 * 60_000);
  // Every + or − with an offer on asks for a new total. That must never use up the tries for placing the order.
  const quoteLimit = rateLimit(300, 10 * 60_000);

  r.post('/', (req, res, next) => (req.body?.payment === 'online' ? payLimit : limit)(req, res, next), async (req, res) => {
    const b = req.body ?? {};
    const bad = (error: string) => void res.status(400).json({ error });

    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name) return bad('Please enter your name.');
    if (name.length > 40) return bad('Please keep your name under 40 characters.');
    const phone = normalizePhone(b.phone);
    if (!phone) return bad('Please enter a valid 10-digit mobile number.');
    const note = text(b.note);
    if (note.length > 200) return bad('Please keep the note under 200 characters.');
    // The phone lost our first answer and sent the order again: give the same answer, don't cook it twice.
    // The key is long and random, so nobody can use it to look up someone else's order.
    const requestId = b.requestId;
    if (requestId !== undefined && !(typeof requestId === 'string' && /^[\w-]{20,64}$/.test(requestId))) return bad('Bad request.');
    const already = requestId && db.prepare('SELECT id, token FROM orders WHERE request_id = ?').get(requestId);
    if (already) {
      linkOrder(db, req, res, (already as { id: string }).id);
      return void res.status(201).json(already);
    }

    const settings = getSettings(db);
    const table = b.table;
    if (!Number.isInteger(table) || table < 1 || table > settings.tableCount) return bad('Please scan the QR code on your table.');

    const now = Date.now();
    const closed = orderingClosedReason(now, settings);
    if (closed) return void res.status(409).json({ error: closed });

    const day = businessDay(now);
    const device = deviceOf(db, req);
    const perkWanted = b.discount?.kind === 'free_chai' || b.discount?.kind === 'birthday';
    if (perkWanted && device?.phone !== phone)
      return bad('Free chai and the birthday offer work only with the mobile number on your stamp card.');
    let quote;
    try {
      quote = priceFrom(db, b, perksFor(db, device, phone, day), day);
    } catch (e) {
      if (e instanceof PriceError) return bad(e.message);
      throw e;
    }
    const { priced, discount } = quote;
    // What the phone shows is never used as the price, but the customer must agree to the price that is.
    if (b.total !== undefined && b.total !== priced.total)
      return void res.status(409).json({ error: 'Prices have changed. Please check the new total.' });
    const online = b.payment === 'online';
    if (online && !onlinePaymentOn()) return bad('Online payment is not available right now. Please pay at the counter.');
    if (online && priced.total < 1) return bad('Nothing to pay online. Choose pay at the counter.');

    const order: NewOrder = {
      id: randomBytes(18).toString('base64url'),
      type: 'table',
      table,
      name,
      phone,
      note,
      priced,
      discount: discount ?? null,
      // Preparing a payment is not ordering yet: a mistyped number must not replace the card of a phone that has ordered.
      // Any other phone is linked now: the page may be gone by the time the payment is confirmed (webhook).
      device: online && device && device.phone !== phone && hasOrdered(db, device.id) ? null : linkDevice(db, req, res, phone),
      requestId,
    };
    if (!online) {
      const token = placeOrder(db, order, null);
      orderBus.emit('change', order.id);
      return void res.status(201).json({ id: order.id, token });
    }

    // Online: the order reaches the counter only after Razorpay says it's paid (POST /pay or the webhook).
    let rzp;
    try {
      rzp = await razorpay.createOrder(priced.total * 100, order.id);
    } catch (e) {
      console.error('Razorpay order failed:', (e as Error).message);
      return void res.status(502).json({ error: 'Online payment is not working right now. Please pay at the counter.' });
    }
    db.prepare('INSERT INTO online_payments (razorpay_order_id, order_json, amount, created_at) VALUES (?, ?, ?, ?)').run(
      rzp.id,
      JSON.stringify(order),
      priced.total,
      now,
    );
    res.status(202).json({ pay: { keyId: publicKeyId(), orderId: rzp.id, amount: rzp.amount, name: settings.cafeName } });
  });

  // Razorpay Checkout's success callback, checked with our key secret. No rate limit: the money is already
  // taken, and without Razorpay's signature nothing happens.
  r.post('/pay', (req, res) => {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body ?? {};
    if (!validPayment(orderId, paymentId, signature))
      return void res.status(400).json({ error: 'We could not confirm this payment. If money was taken, please show this screen at the counter.' });
    const placed = confirmOnlinePayment(db, orderId, paymentId);
    if (!placed) return void res.status(404).json({ error: 'Payment not found.' });
    linkOrder(db, req, res, placed.id);
    res.status(201).json(placed);
  });

  // Cart totals with a discount applied, priced by the server (no order is placed).
  r.post('/quote', quoteLimit, (req, res) => {
    const device = deviceOf(db, req);
    const day = businessDay(Date.now());
    try {
      const { priced } = priceFrom(db, req.body ?? {}, perksFor(db, device, device?.phone ?? '', day), day);
      res.json({ subtotal: priced.subtotal, discount: priced.discount, total: priced.total });
    } catch (e) {
      if (e instanceof PriceError) return void res.status(400).json({ error: e.message });
      throw e;
    }
  });

  r.get('/:id', (req, res) => {
    const order = publicOrder(db, req.params.id);
    if (!order) return void res.status(404).json({ error: 'Order not found.' });
    const { device, ...rest } = order;
    res.json({ ...rest, yours: !!device && device === deviceOf(db, req)?.id });
  });

  // Live status for the customer's order page.
  r.get('/:id/events', (req, res) => {
    const id = req.params.id;
    const statusOf = () => db.prepare('SELECT status FROM orders WHERE id = ?').pluck().get(id) as string | undefined;
    if (!statusOf()) return void res.status(404).json({ error: 'Order not found.' });
    eventStream(req, res, (send) => {
      const onChange = (changed: string) => changed === id && send({ status: statusOf() });
      send({ status: statusOf() });
      orderBus.on('change', onChange);
      return () => orderBus.off('change', onChange);
    });
  });

  return r;
}

/** Server-Sent Events stream. `listen` gets a send function and returns its cleanup. */
export function eventStream(req: Request, res: Response, listen: (send: (data: unknown) => void) => () => void) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders(); // open the stream now, not on the first event
  const stop = listen((data) => res.write(`data: ${JSON.stringify(data)}\n\n`));
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000); // keeps proxies from closing it
  req.on('close', () => {
    stop();
    clearInterval(ping);
  });
}
