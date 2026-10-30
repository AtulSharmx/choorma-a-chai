import { Router } from 'express';
import { withLines } from './admin.ts';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';
import { KULHADS_FOR_REWARD } from './pricing.ts';
import { businessDay } from './time.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Order History, Customers and Reports: owner only. */
export function ownerRouter(db: DB) {
  const r = Router();
  const owner = requireRole(db, 'owner');

  // ---------- Order History: by business day, token or phone ----------
  r.get('/history', owner, (req, res) => {
    const { day, token, phone } = req.query;
    const d = typeof day === 'string' && DAY.test(day) ? day : null;
    const t = typeof token === 'string' && /^\d{1,5}$/.test(token) ? Number(token) : null;
    const p = typeof phone === 'string' && /^\d{3,10}$/.test(phone) ? `%${phone}%` : null;
    const orders = db
      .prepare(
        `SELECT id, token, business_day AS day, type, status, name, phone, note, total, discount, delivery_fee AS deliveryFee,
                payment_method AS paymentMethod, discount_kind AS discountKind, coupon_code AS couponCode,
                created_at AS createdAt, address_building AS building, address_flat AS flat, address_landmark AS landmark,
                lat, lng, distance_m AS distanceM, location_accuracy_m AS accuracyM
         FROM orders
         WHERE (@d IS NULL OR business_day = @d) AND (@t IS NULL OR token = @t) AND (@p IS NULL OR phone LIKE @p)
         ORDER BY created_at DESC LIMIT 100`,
      )
      .all({ d, t, p }) as { id: string }[];
    res.json(withLines(db, orders));
  });

  // ---------- Customers ----------
  r.get('/customers', owner, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.replace(/\D/g, '').slice(0, 10) : '';
    const rows = db
      .prepare(
        `SELECT o.phone,
                (SELECT name FROM orders WHERE phone = o.phone ORDER BY created_at DESC LIMIT 1) AS name,
                COUNT(*) FILTER (WHERE o.status IN ('completed', 'delivered')) AS visits,
                COUNT(*) FILTER (WHERE o.status = 'delivered') AS delivered,
                COUNT(*) FILTER (WHERE o.status = 'not_found') AS failed,
                MAX(o.created_at) AS lastOrderAt,
                COALESCE(c.stamps, 0) AS stamps, COALESCE(c.strikes, 0) AS strikes, COALESCE(c.blocked, 0) AS blocked,
                c.birthday_day AS birthdayDay, c.birthday_month AS birthdayMonth
         FROM orders o LEFT JOIN customers c ON c.phone = o.phone
         WHERE o.phone LIKE ?
         GROUP BY o.phone ORDER BY lastOrderAt DESC LIMIT 50`,
      )
      .all(`%${q}%`);
    res.json(rows);
  });

  const ensureCustomer = (phone: string) =>
    db.prepare('INSERT INTO customers (phone) VALUES (?) ON CONFLICT (phone) DO NOTHING').run(phone);
  const knownPhone = (phone: string) => /^\d{10}$/.test(phone) && !!db.prepare('SELECT 1 FROM orders WHERE phone = ?').get(phone);

  // Block = no cash on delivery for this number. Unblock also clears its strikes.
  r.post('/customers/:phone/block', owner, (req, res) => {
    const phone = String(req.params.phone);
    if (!knownPhone(phone)) return void res.status(404).json({ error: 'Customer not found.' });
    if (typeof req.body?.blocked !== 'boolean') return void res.status(400).json({ error: 'Bad value.' });
    ensureCustomer(phone);
    if (req.body.blocked) db.prepare('UPDATE customers SET blocked = 1 WHERE phone = ?').run(phone);
    else db.prepare('UPDATE customers SET blocked = 0, strikes = 0 WHERE phone = ?').run(phone);
    res.json({ ok: true });
  });

  // Free chai handed over at the counter: uses up a full card.
  r.post('/customers/:phone/redeem', owner, (req, res) => {
    const { changes } = db
      .prepare('UPDATE customers SET stamps = stamps - ? WHERE phone = ? AND stamps >= ?')
      .run(KULHADS_FOR_REWARD, req.params.phone, KULHADS_FOR_REWARD);
    if (!changes) return void res.status(409).json({ error: `This customer does not have ${KULHADS_FOR_REWARD} kulhads yet.` });
    res.json({ ok: true });
  });

  // The owner can set or correct a birthday (customers can only set it once themselves).
  r.post('/customers/:phone/birthday', owner, (req, res) => {
    const phone = String(req.params.phone);
    if (!knownPhone(phone)) return void res.status(404).json({ error: 'Customer not found.' });
    const { day, month } = req.body ?? {};
    const clear = day === null && month === null;
    const days = Number.isInteger(month) ? new Date(Date.UTC(2024, month, 0)).getUTCDate() : 0;
    if (!clear && !(Number.isInteger(day) && day >= 1 && day <= days && month >= 1 && month <= 12))
      return void res.status(400).json({ error: 'Please choose a valid date.' });
    ensureCustomer(phone);
    db.prepare('UPDATE customers SET birthday_day = ?, birthday_month = ? WHERE phone = ?').run(day, month, phone);
    res.json({ ok: true });
  });

  // ---------- Reports: today / this week (from Monday) / this month, by business day ----------
  r.get('/reports', owner, (req, res) => {
    const today = businessDay(Date.now());
    const t = new Date(today);
    const from =
      req.query.period === 'month'
        ? `${today.slice(0, 8)}01`
        : req.query.period === 'week'
          ? new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10)
          : today;
    const range = [from, today];
    const DONE = "business_day BETWEEN ? AND ? AND status IN ('completed', 'delivered')";

    const totals = db
      .prepare(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales, COALESCE(SUM(discount), 0) AS discounts,
                COUNT(*) FILTER (WHERE type = 'delivery') AS deliveries
         FROM orders WHERE ${DONE}`,
      )
      .get(...range);
    const cancelled = db
      .prepare("SELECT COUNT(*) FROM orders WHERE business_day BETWEEN ? AND ? AND status IN ('cancelled', 'not_found')")
      .pluck()
      .get(...range);
    const payments = db
      .prepare(
        `SELECT COALESCE(payment_method, 'unpaid') AS method, COUNT(*) AS orders, SUM(total) AS amount
         FROM orders WHERE ${DONE} GROUP BY method ORDER BY amount DESC`,
      )
      .all(...range);
    const bestSellers = db
      .prepare(
        `SELECT i.name, i.size, SUM(i.qty) AS qty, SUM(i.qty * i.unit_price) AS amount
         FROM order_items i JOIN orders o ON o.id = i.order_id
         WHERE ${DONE.replaceAll('business_day', 'o.business_day').replaceAll('status', 'o.status')}
         GROUP BY i.name, i.size ORDER BY qty DESC, amount DESC LIMIT 10`,
      )
      .all(...range);
    // Hour of day in India time (UTC + 5:30), when the order was placed.
    const hours = db
      .prepare(
        `SELECT CAST(((created_at / 1000 + 19800) % 86400) / 3600 AS INTEGER) AS hour, COUNT(*) AS orders
         FROM orders WHERE ${DONE} GROUP BY hour`,
      )
      .all(...range);
    res.json({ from, to: today, ...(totals as object), cancelled, payments, bestSellers, hours });
  });

  return r;
}
