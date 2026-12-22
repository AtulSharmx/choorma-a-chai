import { Router } from 'express';
import { requireRole } from './auth.ts';
import type { DB } from './db.ts';
import { getSettings, setSetting } from './settings.ts';

const CODE = /^[A-Z0-9]{3,20}$/;
// A day that exists: '2026-02-31' has the right shape but would never match a business day.
const realDate = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Offers & Coupons: owner only. */
export function offersRouter(db: DB) {
  const r = Router();
  r.use(requireRole(db, 'owner'));

  r.get('/', (_req, res) => {
    res.json({
      banner: getSettings(db).offerBanner,
      coupons: db
        .prepare(
          `SELECT code, kind, value, min_order AS minOrder, expires_on AS expiresOn, active,
                  (SELECT COUNT(*) FROM orders WHERE coupon_code = code AND status != 'cancelled') AS uses
           FROM coupons ORDER BY code`,
        )
        .all(),
    });
  });

  r.post('/banner', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : null;
    if (text === null || text.length > 140) return void res.status(400).json({ error: 'Keep the banner under 140 characters.' });
    setSetting(db, 'offerBanner', text);
    res.json({ ok: true });
  });

  // Add, or replace a coupon with the same code.
  r.post('/coupons', (req, res) => {
    const b = req.body ?? {};
    const code = typeof b.code === 'string' ? b.code.trim().toUpperCase() : '';
    const bad = (error: string) => void res.status(400).json({ error });
    if (!CODE.test(code)) return bad('Code: 3 to 20 letters or numbers, no spaces.');
    if (b.kind !== 'flat' && b.kind !== 'percent') return bad('Choose ₹ off or % off.');
    if (!isInt(b.value, 1, b.kind === 'percent' ? 100 : 5000)) return bad('Enter how much off (a whole number).');
    if (!isInt(b.minOrder, 0, 100_000)) return bad('Enter the minimum order (0 for none).');
    if (b.expiresOn !== null && !realDate(b.expiresOn))
      return bad('Choose an expiry date, or leave it empty.');
    if (typeof b.active !== 'boolean') return bad('Bad active value.');
    db.prepare(
      `INSERT INTO coupons (code, kind, value, min_order, expires_on, active) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (code) DO UPDATE SET kind = excluded.kind, value = excluded.value, min_order = excluded.min_order,
         expires_on = excluded.expires_on, active = excluded.active`,
    ).run(code, b.kind, b.value, b.minOrder, b.expiresOn, b.active ? 1 : 0);
    res.json({ ok: true });
  });

  r.post('/coupons/:code/delete', (req, res) => {
    db.prepare('DELETE FROM coupons WHERE code = ?').run(req.params.code.toUpperCase());
    res.json({ ok: true });
  });

  return r;
}
