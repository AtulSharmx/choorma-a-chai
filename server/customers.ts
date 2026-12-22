import { createHash, randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { DB } from './db.ts';
import { inBirthdayWindow, KULHADS_FOR_REWARD, type Customer } from './pricing.ts';
import { readCookie } from './security.ts';
import { getSettings } from './settings.ts';
import { businessDay } from './time.ts';

// Customers have no passwords. Their phone's browser gets a cookie when it orders. That cookie unlocks
// the stamp card, birthday and free chai only after one of its orders was served (staff handed it
// over), so typing someone else's number on an order reveals and unlocks nothing.

const COOKIE = 'cid';
const DAY_MS = 86_400_000;
const STAMP_MIN_TOTAL = 49; // ₹
const BIRTHDAY_ASK_FROM_ORDER = 2; // never on the first order
const BIRTHDAY_SKIP_MS = 30 * DAY_MS;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

type Device = { id: string; phone: string; verified: boolean };
type CustomerRow = {
  stamps: number;
  last_stamp_day: string | null;
  birthday_day: number | null;
  birthday_month: number | null;
  birthday_skipped_at: number | null;
  birthday_used_on: string | null;
};

export function deviceOf(db: DB, req: Request): Device | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const id = hash(token);
  const phone = db.prepare('SELECT phone FROM customer_devices WHERE id = ?').pluck().get(id) as string | undefined;
  if (!phone) return null;
  const verified = !!db.prepare("SELECT 1 FROM orders WHERE device = ? AND status IN ('completed', 'delivered')").get(id);
  return { id, phone, verified };
}

/** Device id to store on a new order: keeps this browser's cookie if it is for the same phone, else issues one. */
export function linkDevice(db: DB, req: Request, res: Response, phone: string): string {
  const current = deviceOf(db, req);
  if (current?.phone === phone) return current.id;
  const token = randomBytes(24).toString('base64url');
  db.prepare('INSERT INTO customer_devices (id, phone, created_at) VALUES (?, ?, ?)').run(hash(token), phone, Date.now());
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax', // still sent when the link is opened from Instagram / WhatsApp
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 400 * DAY_MS,
  });
  return hash(token);
}

const customerRow = (db: DB, phone: string) =>
  db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone) as CustomerRow | undefined;

const usedThisBirthday = (c: CustomerRow, day: string) =>
  !!c.birthday_used_on && Date.parse(day) - Date.parse(c.birthday_used_on) < 7 * DAY_MS;

/** Free chai and the birthday offer, for pricing. Only a verified device ordering for its own phone gets them. */
export function perksFor(db: DB, device: Device | null, phone: string, day: string): Customer {
  const c = device?.verified && device.phone === phone ? customerRow(db, phone) : undefined;
  if (!c) return { freeChai: false, birthday: null };
  return {
    freeChai: c.stamps >= KULHADS_FOR_REWARD,
    birthday:
      c.birthday_day && c.birthday_month && !usedThisBirthday(c, day) ? { day: c.birthday_day, month: c.birthday_month } : null,
  };
}

/**
 * As an order is saved: the free chai uses up 7 kulhads (a new card); the birthday offer is used for this year.
 * Returns false when the card is no longer full, so one card can never give two free chais.
 * shortcut: two UPI payments prepared with the birthday offer both keep it (₹50 each), the money is already taken by
 * then; refuse the second one while preparing if anyone ever does this.
 */
export function usePerk(db: DB, phone: string, kind: string | undefined, day: string): boolean {
  if (kind === 'birthday') db.prepare('UPDATE customers SET birthday_used_on = ? WHERE phone = ?').run(day, phone);
  if (kind !== 'free_chai') return true;
  return (
    db
      .prepare('UPDATE customers SET stamps = stamps - ? WHERE phone = ? AND stamps >= ?')
      .run(KULHADS_FOR_REWARD, phone, KULHADS_FOR_REWARD).changes > 0
  );
}

/** A cancelled order gives the free chai / birthday offer back. */
export function returnPerk(db: DB, orderId: string) {
  const o = db.prepare('SELECT phone, discount_kind, business_day FROM orders WHERE id = ?').get(orderId) as
    | { phone: string; discount_kind: string | null; business_day: string }
    | undefined;
  if (o?.discount_kind === 'free_chai')
    db.prepare('UPDATE customers SET stamps = stamps + ? WHERE phone = ?').run(KULHADS_FOR_REWARD, o.phone);
  if (o?.discount_kind === 'birthday')
    db.prepare('UPDATE customers SET birthday_used_on = NULL WHERE phone = ? AND birthday_used_on = ?').run(
      o.phone,
      o.business_day,
    );
}

/**
 * On served: one kulhad (stamp) for ₹49 or more, at most one per phone per business day.
 * Returns true when this kulhad just completed the card (the free chai unlocks).
 */
export function awardStamp(db: DB, orderId: string): boolean {
  const o = db.prepare('SELECT phone, total, business_day FROM orders WHERE id = ?').get(orderId) as {
    phone: string;
    total: number;
    business_day: string;
  };
  if (o.total < STAMP_MIN_TOTAL) return false;
  // The orders themselves are asked too: last_stamp_day alone forgets, when an order left from yesterday is served today.
  if (db.prepare('SELECT 1 FROM orders WHERE phone = ? AND business_day = ? AND stamped = 1').get(o.phone, o.business_day)) return false;
  db.prepare('INSERT INTO customers (phone) VALUES (?) ON CONFLICT (phone) DO NOTHING').run(o.phone);
  const { changes } = db
    .prepare('UPDATE customers SET stamps = stamps + 1, last_stamp_day = ? WHERE phone = ? AND last_stamp_day IS NOT ?')
    .run(o.business_day, o.phone, o.business_day);
  if (!changes) return false;
  db.prepare('UPDATE orders SET stamped = 1 WHERE id = ?').run(orderId);
  return db.prepare('SELECT stamps FROM customers WHERE phone = ?').pluck().get(o.phone) === KULHADS_FOR_REWARD;
}

/** "My stamps" for the customer's own browser. */
export function meRouter(db: DB) {
  const r = Router();

  r.get('/', (req, res) => {
    const device = deviceOf(db, req);
    if (!device) return void res.json({ known: false, orders: [] });
    // This browser's own orders only, never everything placed with the number.
    const orders = db
      .prepare(
        `SELECT id, token, table_no AS "table", status, total, name, created_at AS createdAt FROM orders
         WHERE device = ? ORDER BY created_at DESC LIMIT 10`,
      )
      .all(device.id) as { name: string }[];
    // phoneLast4: lets "My account" tell the customer whether the number they typed is the one this phone ordered with.
    const base = { known: true, name: orders[0]?.name ?? '', phoneLast4: device.phone.slice(-4), orders: orders.map(({ name: _, ...o }) => o) };
    if (!device.verified) return void res.json({ ...base, verified: false });

    const c = customerRow(db, device.phone) ?? ({ stamps: 0 } as CustomerRow);
    const day = businessDay(Date.now());
    const s = getSettings(db);
    const placed = db
      .prepare("SELECT COUNT(*) FROM orders WHERE phone = ? AND status != 'cancelled'")
      .pluck()
      .get(device.phone) as number;
    const { birthday } = perksFor(db, device, device.phone, day);
    res.json({
      ...base,
      verified: true,
      phone: `${device.phone.slice(0, 2)}••••••${device.phone.slice(-2)}`,
      stamps: c.stamps,
      freeChai: c.stamps >= KULHADS_FOR_REWARD,
      birthday: c.birthday_day ? { day: c.birthday_day, month: c.birthday_month } : null,
      askBirthday:
        !c.birthday_day &&
        placed >= BIRTHDAY_ASK_FROM_ORDER &&
        (!c.birthday_skipped_at || Date.now() - c.birthday_skipped_at >= BIRTHDAY_SKIP_MS),
      birthdayOffer:
        birthday && s.birthdayDiscount > 0 && inBirthdayWindow(day, birthday) ? { amount: s.birthdayDiscount, minOrder: s.birthdayMinOrder } : null,
    });
  });

  // Day + month only. Set once by the customer; the owner can change it (stops "birthday every week").
  r.post('/birthday', (req, res) => {
    const device = deviceOf(db, req);
    if (!device?.verified)
      return void res.status(403).json({ error: 'Your card opens after your first order is served.' });
    db.prepare('INSERT INTO customers (phone) VALUES (?) ON CONFLICT (phone) DO NOTHING').run(device.phone);
    const { day, month, skip } = req.body ?? {};
    if (skip === true) {
      db.prepare('UPDATE customers SET birthday_skipped_at = ? WHERE phone = ?').run(Date.now(), device.phone);
      return void res.json({ ok: true });
    }
    const daysInMonth = Number.isInteger(month) ? new Date(Date.UTC(2024, month, 0)).getUTCDate() : 0; // 2024: Feb 29 is fine
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > daysInMonth)
      return void res.status(400).json({ error: 'Please choose a valid date.' });
    const { changes } = db
      .prepare('UPDATE customers SET birthday_day = ?, birthday_month = ? WHERE phone = ? AND birthday_day IS NULL')
      .run(day, month, device.phone);
    if (!changes)
      return void res.status(409).json({ error: 'Your birthday is already saved. Ask the cafe if it needs a change.' });
    res.json({ ok: true });
  });

  return r;
}
