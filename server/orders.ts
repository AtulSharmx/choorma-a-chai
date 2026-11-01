import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { deviceOf, linkDevice, perksFor, returnPerk, usePerk } from './customers.ts';
import { menuItems, type DB } from './db.ts';
import { distanceM, formatDistance, judgeFix } from './geo.ts';
import { onlinePaymentOn, publicKeyId, razorpay, validPayment } from './payments.ts';
import { normalizePhone } from './phone.ts';
import { priceOrder, PriceError, type Coupon, type Customer, type Discount } from './pricing.ts';
import { rateLimit } from './security.ts';
import { getSettings } from './settings.ts';
import { businessDay, orderingClosedReason, type OrderType } from './time.ts';

/** Emits 'change' with an order id when an order is created or updated ('settings' when a switch flips). */
export const orderBus = new EventEmitter().setMaxListeners(0);

export { normalizePhone };

// Cash-on-delivery protection.
export const STRIKES_TO_BLOCK = 2; // "customer not found / refused" twice → no more COD
export const NEW_CUSTOMER_DELIVERIES = 2; // until this many successful deliveries…
export const NEW_CUSTOMER_COD_CAP = 300; // …a COD order can be at most this much

function codProblem(db: DB, phone: string, total: number): string | null {
  const c = db.prepare('SELECT strikes, blocked FROM customers WHERE phone = ?').get(phone) as
    | { strikes: number; blocked: number }
    | undefined;
  if (c && (c.blocked || c.strikes >= STRIKES_TO_BLOCK))
    return 'Cash on delivery is not available for this number. Please choose pickup.';
  const delivered = db.prepare("SELECT COUNT(*) FROM orders WHERE phone = ? AND status = 'delivered'").pluck().get(phone);
  if ((delivered as number) < NEW_CUSTOMER_DELIVERIES && total > NEW_CUSTOMER_COD_CAP)
    return `For your first deliveries, cash on delivery orders can be up to ₹${NEW_CUSTOMER_COD_CAP}. Please remove some items or choose pickup.`;
  return null;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Prices the cart in a request body with the server's menu. Throws PriceError with a message for the customer. */
function priceFrom(db: DB, b: Record<string, any>, type: OrderType, perks: Customer, day: string) {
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
    type,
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
      `SELECT token, type, status, name, note, subtotal, discount, delivery_fee AS deliveryFee, total, created_at AS createdAt,
              address_building AS building, address_flat AS flat, address_landmark AS landmark,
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
  name: string;
  phone: string;
  note: string;
  priced: ReturnType<typeof priceOrder>;
  discount: Discount | null;
  address: { building: string; flat: string; landmark: string } | null;
  location: { lat: number; lng: number; distance: number; accuracy: number | null } | null;
  device: string;
};

/** Saves the order with the next token of the current business day. Returns the token. */
function placeOrder(db: DB, o: NewOrder, paymentRef: string | null) {
  const now = Date.now();
  const day = businessDay(now);
  const addLine = db.prepare('INSERT INTO order_items (order_id, item_id, name, size, qty, unit_price) VALUES (?, ?, ?, ?, ?, ?)');
  return db.transaction(() => {
    const { next } = db
      .prepare('SELECT COALESCE(MAX(token), 0) + 1 AS next FROM orders WHERE business_day = ?')
      .get(day) as { next: number };
    db.prepare(
      `INSERT INTO orders (id, token, business_day, type, name, phone, note, subtotal, discount, delivery_fee, total, created_at,
                           address_building, address_flat, address_landmark, lat, lng, distance_m, location_accuracy_m,
                           discount_kind, coupon_code, device, payment_method, paid_at, payment_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      o.id, next, day, o.type, o.name, o.phone, o.note,
      o.priced.subtotal, o.priced.discount, o.priced.deliveryFee, o.priced.total, now,
      o.address?.building ?? null, o.address?.flat ?? null, o.address?.landmark ?? null,
      o.location?.lat ?? null, o.location?.lng ?? null, o.location?.distance ?? null, o.location?.accuracy ?? null,
      o.discount?.kind ?? null, o.discount?.kind === 'coupon' ? o.discount.code : null, o.device,
      paymentRef ? 'online' : null, paymentRef ? now : null, paymentRef,
    );
    for (const l of o.priced.lines) addLine.run(o.id, l.itemId, l.name, l.size, l.qty, l.unitPrice);
    usePerk(db, o.phone, o.discount?.kind, day);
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

export function ordersRouter(db: DB) {
  const r = Router();
  const limit = rateLimit(20, 10 * 60_000); // generous: guests on the cafe Wi-Fi share one IP
  // Online payments are prepared while the customer fills in the checkout (so the UPI tap opens instantly),
  // which can happen a few times per order: their own, roomier limit.
  const payLimit = rateLimit(60, 10 * 60_000);

  r.post('/', (req, res, next) => (req.body?.payment === 'online' ? payLimit : limit)(req, res, next), async (req, res) => {
    const b = req.body ?? {};
    const bad = (error: string) => void res.status(400).json({ error });

    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > 40) return bad('Please enter your name.');
    const phone = normalizePhone(b.phone);
    if (!phone) return bad('Please enter a valid 10-digit mobile number.');
    const note = text(b.note);
    if (note.length > 200) return bad('Please keep the note under 200 characters.');
    const type: OrderType = b.type;
    if (type !== 'pickup' && type !== 'delivery') return bad('Choose pickup or delivery.');

    const now = Date.now();
    const settings = getSettings(db);
    const closed = orderingClosedReason(now, settings, type);
    if (closed) return void res.status(409).json({ error: closed });

    // Delivery: address, and the location check when the customer shared their location.
    const address = { building: text(b.address?.building), flat: text(b.address?.flat), landmark: text(b.address?.landmark) };
    let location: NewOrder['location'] = null;
    if (type === 'delivery') {
      if (!address.building || address.building.length > 80) return bad('Please enter your building or PG name.');
      if (!address.flat || address.flat.length > 40) return bad('Please enter your flat or room number.');
      if (address.landmark.length > 80) return bad('Please keep the landmark short.');
      const { lat, lng, accuracy = null } = b.location ?? {};
      if (b.location != null) {
        if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180)
          return bad('Your location looks wrong. Please try again.');
        if (accuracy !== null && (typeof accuracy !== 'number' || !(accuracy >= 0 && accuracy <= 100_000)))
          return bad('Your location looks wrong. Please try again.');
        const distance = distanceM({ lat, lng }, { lat: settings.cafeLat, lng: settings.cafeLng });
        // Same rule as the phone: outside = refused; too rough to tell = order goes as "location not verified".
        const verdict = judgeFix(distance, accuracy ?? 0, settings.deliveryRadiusM);
        if (verdict === 'far')
          return bad(
            `You are about ${formatDistance(distance)} away. We deliver within ${formatDistance(settings.deliveryRadiusM)}. Please choose pickup.`,
          );
        if (verdict === 'ok') location = { lat, lng, distance, accuracy: accuracy === null ? null : Math.round(accuracy) };
      }
    }

    const day = businessDay(now);
    const device = deviceOf(db, req);
    const perkWanted = b.discount?.kind === 'free_chai' || b.discount?.kind === 'birthday';
    if (perkWanted && device?.phone !== phone)
      return bad('Free chai and the birthday offer work only with the mobile number on your stamp card.');
    let quote;
    try {
      quote = priceFrom(db, b, type, perksFor(db, device, phone, day), day);
    } catch (e) {
      if (e instanceof PriceError) return bad(e.message);
      throw e;
    }
    const { priced, discount } = quote;
    const online = b.payment === 'online';
    if (online && !onlinePaymentOn(db)) return bad('Online payment is not available right now. Please pay at the counter.');
    if (online && priced.total < 1) return bad('Nothing to pay online. Choose pay at the counter.');
    // Cash-on-delivery limits don't apply when the customer pays online.
    const cod = type === 'delivery' && !online && codProblem(db, phone, priced.total);
    if (cod) return bad(cod);

    const order: NewOrder = {
      id: randomBytes(18).toString('base64url'),
      type,
      name,
      phone,
      note,
      priced,
      discount: discount ?? null,
      address: type === 'delivery' ? address : null,
      location,
      device: linkDevice(db, req, res, phone),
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

  // Razorpay Checkout's success callback, checked with our key secret.
  r.post('/pay', limit, (req, res) => {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body ?? {};
    if (!validPayment(orderId, paymentId, signature))
      return void res.status(400).json({ error: 'We could not confirm this payment. If money was taken, please show this screen at the counter.' });
    const placed = confirmOnlinePayment(db, orderId, paymentId);
    if (!placed) return void res.status(404).json({ error: 'Payment not found.' });
    res.status(201).json(placed);
  });

  // Cart totals with a discount applied, priced by the server (no order is placed).
  r.post('/quote', limit, (req, res) => {
    const b = req.body ?? {};
    const type: OrderType = b.type === 'delivery' ? 'delivery' : 'pickup';
    const device = deviceOf(db, req);
    const day = businessDay(Date.now());
    try {
      const { priced } = priceFrom(db, b, type, perksFor(db, device, device?.phone ?? '', day), day);
      res.json({ subtotal: priced.subtotal, discount: priced.discount, deliveryFee: priced.deliveryFee, total: priced.total });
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

  // Delivery: free cancel only until the counter accepts. After that the customer must call.
  r.post('/:id/cancel', (req, res) => {
    const id = req.params.id;
    const cancelled = db.transaction(() => {
      // Paid online: needs a refund, so the customer calls the cafe instead.
      const { changes } = db
        .prepare(
          `UPDATE orders SET status = 'cancelled', closed_at = ?
           WHERE id = ? AND type = 'delivery' AND status = 'new' AND payment_method IS NOT 'online'`,
        )
        .run(Date.now(), id);
      if (changes) returnPerk(db, id);
      return changes > 0;
    })();
    if (!cancelled)
      return void res.status(409).json({ error: 'The cafe has already accepted this order. Please call the cafe to change it.' });
    orderBus.emit('change', id);
    res.json({ ok: true });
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
