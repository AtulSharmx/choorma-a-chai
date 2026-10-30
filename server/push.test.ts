import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import { pushSender, sendBirthdayWishes } from './notify.ts';
import { SETUP_CODE, startTestServer } from './testServer.ts';

const keys = webpush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = keys.publicKey;
process.env.VAPID_PRIVATE_KEY = keys.privateKey;

// Record pushes instead of sending them.
let sent: { endpoint: string; body: string; url: string }[] = [];
let failWith: number | null = null;
pushSender.send = async (sub, payload) => {
  if (failWith) throw Object.assign(new Error('push service said no'), { statusCode: failWith });
  const { body, url } = JSON.parse(payload);
  sent.push({ endpoint: sub.endpoint, body, url });
  return {} as webpush.SendResult;
};

const at = (ist: string) => Date.parse(`${ist}:00+05:30`);
mock.timers.enable({ apis: ['Date'], now: at('2026-10-29T20:00') });

const sub = (id: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  keys: { p256dh: 'BPublicKeyOfTheBrowser', auth: 'authsecret' },
});

async function setup() {
  sent = [];
  failWith = null;
  mock.timers.setTime(at('2026-10-29T20:00'));
  const s = await startTestServer();
  const staff = s.client();
  const owner = s.client();
  await staff.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await staff.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name);
  const customer = () => {
    const c = s.client();
    const order = async (o: object = {}) =>
      (await c.call('/api/orders', { type: 'pickup', name: 'Asha', phone: '9123456789', lines: [{ itemId: item('Tandoori Burger'), qty: 1 }], ...o })).body as {
        id: string;
        token: number;
      };
    const subscribe = (id: string) => c.call('/api/push/subscribe', { subscription: sub(id) });
    return { ...c, order, subscribe };
  };
  const move = async (id: string, ...statuses: string[]) => {
    for (const st of statuses) assert.equal((await staff.call(`/api/admin/orders/${id}/status`, { status: st })).status, 200);
  };
  return { ...s, staff, owner, customer, move };
}

test('public key; subscribing needs an order from this browser and a real push service', async () => {
  const { call, db, customer } = await setup();
  assert.equal((await call('/api/push/key')).body.key, keys.publicKey);
  const c = customer();
  assert.equal((await c.subscribe('a')).status, 403);
  await c.order();
  for (const endpoint of ['https://evil.example.com/x', 'http://fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com.evil.com/x'])
    assert.equal((await c.call('/api/push/subscribe', { subscription: { ...sub('x'), endpoint } })).status, 400, endpoint);
  assert.equal((await c.subscribe('a')).status, 200);
  assert.equal((await c.subscribe('a')).status, 200); // again is fine
  assert.equal(db.prepare('SELECT COUNT(*) FROM push_subscriptions').pluck().get(), 1);
});

test('push on Ready and on Out for delivery, only to the browser that ordered', async () => {
  const { customer, move } = await setup();
  const c = customer();
  const stranger = customer(); // same phone number, another browser
  const a = await c.order();
  await stranger.order();
  await c.subscribe('mine');
  await stranger.subscribe('theirs');

  await move(a.id, 'preparing');
  assert.equal(sent.length, 0);
  await move(a.id, 'ready');
  assert.deepEqual(sent, [
    { endpoint: sub('mine').endpoint, body: `#${a.token} — Your order is ready! Collect it at the counter.`, url: `/order/${a.id}` },
  ]);

  sent = [];
  const d = await c.order({
    type: 'delivery',
    address: { building: 'Sunrise PG', flat: '204' },
  });
  await move(d.id, 'preparing', 'out_for_delivery');
  assert.deepEqual(sent.map((p) => [p.endpoint, p.body]), [[sub('mine').endpoint, `#${d.token} — Your order is on the way!`]]);
});

test('the kulhad that completes the card sends "Your FREE Large Chai is ready"', async () => {
  const { db, customer, move } = await setup();
  const c = customer();
  const a = await c.order();
  await c.subscribe('mine');
  await move(a.id, 'preparing', 'ready', 'completed'); // kulhad 1: no reward push
  assert.deepEqual(sent.map((p) => p.url), [`/order/${a.id}`]);

  db.prepare("UPDATE customers SET stamps = 6, last_stamp_day = NULL WHERE phone = '9123456789'").run();
  sent = [];
  const b = await c.order();
  await move(b.id, 'preparing', 'ready', 'completed'); // kulhad 7
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent.at(-1), {
    endpoint: sub('mine').endpoint,
    body: 'Your FREE Large Chai is ready! Add it to your next order.',
    url: '/me',
  });
});

test('subscriptions the push service says are gone get removed', async () => {
  const { db, customer, move } = await setup();
  const c = customer();
  const a = await c.order();
  await c.subscribe('old');
  failWith = 410;
  await move(a.id, 'preparing', 'ready');
  await new Promise((r) => setImmediate(r));
  assert.equal(db.prepare('SELECT COUNT(*) FROM push_subscriptions').pluck().get(), 0);
});

test('owner message to everyone who allowed notifications', async () => {
  const { staff, owner, customer } = await setup();
  for (const id of ['one', 'two']) {
    const c = customer();
    await c.order();
    await c.subscribe(id);
  }
  assert.equal((await staff.call('/api/admin/notifications')).status, 403);
  assert.deepEqual((await owner.call('/api/admin/notifications')).body, { ready: true, reach: 2 });
  assert.equal((await owner.call('/api/admin/notifications/send', { message: '  ' })).status, 400);
  assert.equal((await owner.call('/api/admin/notifications/send', { message: 'x'.repeat(141) })).status, 400);
  const r = await owner.call('/api/admin/notifications/send', { message: 'Diwali: Kesar Chai L for ₹40 today' });
  assert.deepEqual(r.body, { sent: 2, tried: 2 });
  assert.deepEqual(sent.map((p) => p.body), ['Diwali: Kesar Chai L for ₹40 today', 'Diwali: Kesar Chai L for ₹40 today']);
});

test('birthday wish: once, from 09:30 on the first day of the birthday week, to collected-order browsers only', async () => {
  const { db, customer, move } = await setup();
  mock.timers.setTime(at('2026-10-29T09:00'));
  const c = customer();
  const a = await c.order();
  await move(a.id, 'preparing', 'ready', 'completed');
  await c.subscribe('mine');
  const stranger = customer();
  await stranger.order();
  await stranger.subscribe('theirs');
  db.prepare("UPDATE customers SET birthday_day = 1, birthday_month = 11 WHERE phone = '9123456789'").run(); // week starts 29 Oct
  db.prepare("INSERT INTO customers (phone, birthday_day, birthday_month) VALUES ('9000000001', 5, 11)").run();
  sent = [];

  await sendBirthdayWishes(db, at('2026-10-29T09:00'));
  assert.equal(sent.length, 0); // too early
  await sendBirthdayWishes(db, at('2026-10-29T09:35'));
  assert.deepEqual(sent.map((p) => [p.endpoint, p.body]), [
    [sub('mine').endpoint, 'Happy birthday week, Asha! ₹50 off on orders of ₹149 or more, all week.'],
  ]);
  await sendBirthdayWishes(db, at('2026-10-29T09:40'));
  assert.equal(sent.length, 1); // once a day
});
