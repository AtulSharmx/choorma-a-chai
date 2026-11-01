import { Router } from 'express';
import webpush from 'web-push';
import { requireRole } from './auth.ts';
import { deviceOf } from './customers.ts';
import type { DB } from './db.ts';
import { rateLimit } from './security.ts';
import { getSettings, setSetting } from './settings.ts';
import { businessDay, minuteOfDayIST } from './time.ts';

const DAY_MS = 86_400_000;
const BIRTHDAY_WISH_AT = 9 * 60 + 30; // 09:30 IST

export type Message = { title: string; body: string; url: string; tag?: string };
/** Who to reach: a phone number, or one browser (device) of it. */
export type Target = { phone: string; device?: string | null };
/** A way to reach a customer. Web Push today; a WhatsApp channel can be added to CHANNELS later. */
type Channel = (db: DB, target: Target, msg: Message) => Promise<unknown>;

const pushKeys = () => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey, subject: subject || 'mailto:owner@example.com' } : null;
};

/** Tests swap `send` out; everything else goes through the real push services. */
export const pushSender = {
  send: (sub: webpush.PushSubscription, payload: string, ttl: number) =>
    webpush.sendNotification(sub, payload, { TTL: ttl, vapidDetails: pushKeys()! }),
};

type SubRow = { endpoint: string; p256dh: string; auth: string };

/** Sends to each subscription; drops the ones the push service says are gone. Returns how many got it. */
async function push(db: DB, subs: SubRow[], msg: Message, ttl: number) {
  if (!pushKeys()) return 0;
  const payload = JSON.stringify(msg);
  let sent = 0;
  // ponytail: all at once; batch these if the list ever grows into thousands.
  await Promise.all(
    subs.map(async (s) => {
      try {
        await pushSender.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, ttl);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint);
        else console.error(`Push failed (${status ?? (e as Error).message})`);
      }
    }),
  );
  return sent;
}

const webPush: Channel = (db, target, msg) => {
  const subs = target.device
    ? db.prepare('SELECT * FROM push_subscriptions WHERE device = ?').all(target.device)
    : // A whole phone number: only its browsers that had an order handed over (see customers.ts).
      db
        .prepare(
          `SELECT s.* FROM push_subscriptions s JOIN customer_devices d ON d.id = s.device
           WHERE d.phone = ? AND EXISTS (SELECT 1 FROM orders o WHERE o.device = d.id AND o.status IN ('completed', 'delivered'))`,
        )
        .all(target.phone);
  return push(db, subs as SubRow[], msg, 3600);
};

const CHANNELS: Channel[] = [webPush];

export const notify = (db: DB, target: Target, msg: Message) =>
  Promise.all(CHANNELS.map((send) => send(db, target, msg).catch((e) => console.error('Notify failed:', e.message))));

/** Ready (pickup) / Out for delivery: tell the browser that placed the order. */
export function notifyOrderStatus(db: DB, orderId: string) {
  const o = db.prepare('SELECT token, type, status, phone, device FROM orders WHERE id = ?').get(orderId) as {
    token: number;
    type: string;
    status: string;
    phone: string;
    device: string | null;
  };
  const body =
    o.status === 'ready'
      ? `#${o.token} — Your order is ready! Collect it at the counter.`
      : o.status === 'out_for_delivery'
        ? `#${o.token} — Your order is on the way!`
        : null;
  if (body && o.device) return notify(db, { phone: o.phone, device: o.device }, { title: getSettings(db).cafeName, body, url: `/order/${orderId}`, tag: orderId });
}

/** The kulhad that completes the card: tell the customer's phone the free chai is ready. */
export function notifyRewardReady(db: DB, orderId: string) {
  const phone = db.prepare('SELECT phone FROM orders WHERE id = ?').pluck().get(orderId) as string;
  return notify(db, { phone }, {
    title: getSettings(db).cafeName,
    body: 'Your FREE Large Chai is ready! Add it to your next order.',
    url: '/me',
    tag: 'kulhad-club',
  });
}

/** First day of the birthday offer, from 09:30: one wish per customer. Safe to call every few minutes. */
export async function sendBirthdayWishes(db: DB, now: number) {
  const day = businessDay(now);
  const s = getSettings(db);
  if (minuteOfDayIST(now) < BIRTHDAY_WISH_AT || s.birthdayWishesSentOn === day) return;
  setSetting(db, 'birthdayWishesSentOn', day); // first, so a crash half-way never sends twice
  const year = Number(day.slice(0, 4));
  const customers = db
    .prepare('SELECT phone, birthday_day AS d, birthday_month AS m FROM customers WHERE birthday_day IS NOT NULL')
    .all() as { phone: string; d: number; m: number }[];
  for (const c of customers) {
    const firstDay = [year, year + 1].some(
      (y) => new Date(Date.UTC(y, c.m - 1, c.d) - 3 * DAY_MS).toISOString().slice(0, 10) === day,
    );
    if (!firstDay) continue;
    const name = db.prepare('SELECT name FROM orders WHERE phone = ? ORDER BY created_at DESC LIMIT 1').pluck().get(c.phone);
    await notify(db, { phone: c.phone }, {
      title: getSettings(db).cafeName,
      body: `Happy birthday week${name ? `, ${name}` : ''}! ₹${s.birthdayDiscount} off on orders of ₹${s.birthdayMinOrder} or more, all week.`,
      url: '/menu',
    });
  }
}

// Only real browser push services, so nobody can make the server send requests anywhere else.
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
const isPushEndpoint = (v: unknown) => {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

/** Customer side: the public key, and saving this browser's subscription. */
export function pushRouter(db: DB) {
  const r = Router();
  r.get('/key', (_req, res) => {
    res.json({ key: pushKeys()?.publicKey ?? null });
  });
  r.post('/subscribe', rateLimit(30, 10 * 60_000), (req, res) => {
    const device = deviceOf(db, req);
    if (!device) return void res.status(403).json({ error: 'Place an order first.' });
    const s = req.body?.subscription;
    const ok =
      isPushEndpoint(s?.endpoint) &&
      String(s.endpoint).length < 1000 &&
      typeof s.keys?.p256dh === 'string' &&
      s.keys.p256dh.length < 200 &&
      typeof s.keys?.auth === 'string' &&
      s.keys.auth.length < 100;
    if (!ok) return void res.status(400).json({ error: 'This browser’s notifications are not supported.' });
    db.prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device`,
    ).run(s.endpoint, s.keys.p256dh, s.keys.auth, device.id, Date.now());
    res.json({ ok: true });
  });
  return r;
}

/** Owner: an offer / festival message to everyone who allowed notifications. */
export function notificationsRouter(db: DB) {
  const r = Router();
  r.use(requireRole(db, 'owner'));
  const everyone = () => db.prepare('SELECT * FROM push_subscriptions').all() as SubRow[];
  r.get('/', (_req, res) => {
    res.json({ ready: !!pushKeys(), reach: everyone().length });
  });
  r.post('/send', async (req, res) => {
    const text = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!text || text.length > 140) return void res.status(400).json({ error: 'Write a message of up to 140 characters.' });
    if (!pushKeys()) return void res.status(409).json({ error: 'Push notifications are off on this server.' });
    const subs = everyone();
    const sent = await push(db, subs, { title: getSettings(db).cafeName, body: text, url: '/menu' }, 24 * 3600);
    res.json({ sent, tried: subs.length });
  });
  return r;
}
