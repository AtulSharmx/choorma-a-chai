import { Router } from 'express';
import { withLines } from './admin.ts';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';
import { KULHADS_FOR_REWARD } from './pricing.ts';
import { businessDay } from './time.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** The number without +91, 0, spaces or dashes in front or between (orders keep 10 digits). */
const lastTen = (v: unknown) => String(v).replace(/\D/g, '').slice(-10);

/** Order History, Customers and Reports: owner only. */
export function ownerRouter(db: DB) {
  const r = Router();
  const owner = requireRole(db, 'owner');

  // ---------- Order History: by business day, token or phone ----------
  r.get('/history', owner, (req, res) => {
    const { day, token, phone } = req.query;
    const d = typeof day === 'string' && DAY.test(day) ? day : null;
    const t = token ? (/^\d{1,9}$/.test(String(token)) ? Number(token) : -1) : null; // not a token: finds nothing
    const p = phone ? (/\d{3}/.test(String(phone)) ? `%${lastTen(phone)}%` : '-') : null;
    const orders = db
      .prepare(
        `SELECT id, token, business_day AS day, type, table_no AS "table", status, name, phone, note, total, discount,
                payment_method AS paymentMethod, discount_kind AS discountKind, coupon_code AS couponCode, created_at AS createdAt
         FROM orders
         WHERE (@d IS NULL OR business_day = @d) AND (@t IS NULL OR token = @t) AND (@p IS NULL OR phone LIKE @p)
         ORDER BY created_at DESC LIMIT 100`,
      )
      .all({ d, t, p }) as { id: string }[];
    res.json(withLines(db, orders));
  });

  // ---------- Customers ----------
  r.get('/customers', owner, (req, res) => {
    const q = lastTen(req.query.q ?? '');
    const rows = db
      .prepare(
        `SELECT o.phone,
                (SELECT name FROM orders WHERE phone = o.phone ORDER BY created_at DESC LIMIT 1) AS name,
                COUNT(*) FILTER (WHERE o.status = 'completed') AS visits,
                MAX(o.created_at) AS lastOrderAt,
                COALESCE(c.stamps, 0) AS stamps,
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
    const DONE = "business_day BETWEEN ? AND ? AND status = 'completed'";

    const totals = db
      .prepare(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS sales, COALESCE(SUM(discount), 0) AS discounts
         FROM orders WHERE ${DONE}`,
      )
      .get(...range);
    const cancelled = db
      .prepare("SELECT COUNT(*) FROM orders WHERE business_day BETWEEN ? AND ? AND status = 'cancelled'")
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
