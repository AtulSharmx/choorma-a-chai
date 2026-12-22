import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { openDb } from './db.ts';
import type { MenuItem } from './pricing.ts';
import { getSettings } from './settings.ts';
import { SETUP_CODE, startTestServer } from './testServer.ts';

const at = (ist: string) => Date.parse(`${ist}:00+05:30`);
const NOW = at('2026-10-29T20:00'); // a Thursday
mock.timers.enable({ apis: ['Date'], now: NOW });

async function setup() {
  mock.timers.setTime(NOW);
  const s = await startTestServer();
  const counter = s.client();
  const owner = s.client();
  await counter.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await counter.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name) as number;
  const order = async (o: object = {}) =>
    (
      await s.call('/api/orders', {
        table: 1,
        name: 'Asha',
        phone: '9876543210',
        lines: [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }],
        ...o,
      })
    ).body as { id: string; token: number };
  const move = async (id: string, ...statuses: string[]) => {
    for (const st of statuses) assert.equal((await counter.call(`/api/admin/orders/${id}/status`, { status: st })).status, 200);
  };
  const menu = async () => (await s.call('/api/menu')).body as MenuItem[];
  // After jumping the clock, staff log in again (sessions time out when idle).
  const relogin = async () => {
    await counter.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
    await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  };
  return { ...s, counter, owner, item, order, move, menu, relogin };
}

test('menu: counter switches items sold out but sees no prices and cannot edit', async () => {
  const { counter, item, menu } = await setup();
  const { items } = (await counter.call('/api/admin/menu')).body;
  assert.deepEqual(Object.keys(items[0]).sort(), ['categoryId', 'id', 'name', 'soldOut']);
  assert.equal((await counter.call(`/api/admin/menu/items/${item('Oreo Shake')}/sold-out`, { soldOut: true })).status, 200);
  assert.equal((await menu()).find((i) => i.name === 'Oreo Shake')!.sold_out, 1);
  assert.equal((await counter.call('/api/admin/menu/items', { name: 'X' })).status, 403);
  assert.equal((await counter.call('/api/admin/menu/categories', { name: 'X' })).status, 403);
});

test('menu: owner adds, edits, moves and deletes items and categories', async () => {
  const { owner, item, menu, order, db } = await setup();
  const cat = (await owner.call('/api/admin/menu/categories', { name: 'Specials' })).body.id;
  assert.equal((await owner.call('/api/admin/menu/categories', { name: 'specials' })).status, 409);

  const add = (b: object) => owner.call('/api/admin/menu/items', { categoryId: cat, name: 'Masala Chai', diet: 'veg', sizes: { s: 20, m: 30, l: 40 }, ...b });
  assert.match((await add({ sizes: { s: 0, m: 30, l: 40 } })).body.error, /whole rupees/);
  assert.match((await add({ name: ' ' })).body.error, /name/);
  assert.equal((await add({ diet: 'meat' })).status, 400);
  assert.equal((await add({ categoryId: 999 })).status, 400);
  const masala = (await add({})).body.id;
  const toast = (await add({ name: 'Bun Maska', sizes: undefined, price: 40, diet: null })).body.id;
  let m = await menu();
  assert.deepEqual(m.filter((i) => i.category === 'Specials').map((i) => i.name), ['Masala Chai', 'Bun Maska']);
  assert.deepEqual([m.find((i) => i.id === masala)!.price_m, m.find((i) => i.id === masala)!.diet], [30, 'veg']);

  await owner.call(`/api/admin/menu/items/${toast}/move`, { dir: -1 });
  m = await menu();
  assert.deepEqual(m.filter((i) => i.category === 'Specials').map((i) => i.name), ['Bun Maska', 'Masala Chai']);

  // Clear the "to confirm" flag while fixing the name.
  const mint = item('Mint Mojito');
  await owner.call(`/api/admin/menu/items/${mint}`, { categoryId: db.prepare('SELECT category_id FROM items WHERE id = ?').pluck().get(mint), name: 'Mint Mojito', price: 89, diet: null, toConfirm: false });
  assert.equal(db.prepare('SELECT to_confirm FROM items WHERE id = ?').pluck().get(mint), 0);

  const o = await order({ lines: [{ itemId: masala, size: 'L', qty: 1 }] });
  assert.match((await owner.call(`/api/admin/menu/categories/${cat}/delete`, {})).body.error, /items first/);
  await owner.call(`/api/admin/menu/items/${masala}/delete`, {});
  await owner.call(`/api/admin/menu/items/${toast}/delete`, {});
  assert.equal((await owner.call(`/api/admin/menu/categories/${cat}/delete`, {})).status, 200);
  const past = (await owner.call('/api/admin/history?day=2026-10-29')).body.find((x: { id: string }) => x.id === o.id);
  assert.deepEqual(past.lines, [{ name: 'Masala Chai', size: 'L', qty: 1 }]); // old orders keep their items
});

test('menu photo: any photo becomes a small WebP; replacing removes the old file', async () => {
  const { owner, item, base, menu } = await setup();
  const upload = (body: Buffer, type = 'image/jpeg') =>
    fetch(`${base}/api/admin/menu/items/${item('Plain Maggie')}/photo`, {
      method: 'POST',
      headers: { 'content-type': type, cookie: owner.cookie() },
      body: new Uint8Array(body),
    });
  const jpg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#c8682c' } }).jpeg().toBuffer();

  const first = await (await upload(jpg)).json();
  assert.match(first.photo, /^\/uploads\/[\w-]+\.webp$/);
  const file = await fetch(base + first.photo);
  assert.equal(file.headers.get('content-type'), 'image/webp');
  const meta = await sharp(new Uint8Array(await file.arrayBuffer())).metadata();
  assert.deepEqual([meta.format as string, meta.width, meta.height], ['webp', 480, 480]);
  assert.equal((await menu()).find((i) => i.name === 'Plain Maggie')!.photo, first.photo);

  assert.equal((await upload(Buffer.from('not a photo'), 'image/png')).status, 400);
  const second = await (await upload(jpg)).json();
  assert.notEqual(second.photo, first.photo);
  assert.equal((await fetch(base + first.photo)).status, 404);
  await owner.call(`/api/admin/menu/items/${item('Plain Maggie')}/photo/delete`, {});
  assert.equal((await menu()).find((i) => i.name === 'Plain Maggie')!.photo, null);
  assert.equal((await fetch(base + second.photo)).status, 404);
});

test('settings: owner only, checked, and customers see the change', async () => {
  const { owner, counter, call } = await setup();
  assert.equal((await counter.call('/api/admin/settings')).status, 403);
  const save = (b: object) => owner.call('/api/admin/settings', b);
  assert.equal((await save({ openTime: '25:00' })).status, 400);
  assert.equal((await save({ acceptingOrders: false })).status, 400); // that's the Live Orders switch
  assert.equal((await save({ secret: 1 })).status, 400);
  assert.equal((await save({ deliveryFee: 25 })).status, 400); // delivery and the online payment switch are gone
  assert.equal((await save({ onlinePayment: true })).status, 400);
  const r = await save({ tableCount: 6, cafePhone: ' +91 99999 00000 ', weeklyOffDay: 2, closeTime: '01:00', lastOrderTime: '00:45' });
  assert.equal(r.status, 200);
  const status = (await call('/api/status')).body;
  assert.deepEqual([status.tableCount, status.cafe.phone, status.closeTime], [6, '+91 99999 00000', '01:00']);
  assert.equal('delivery' in status || 'deliveryClosedReason' in status, false);
  assert.equal((await owner.call('/api/admin/settings')).body.weeklyOffDay, 2);
});

test('tableCount accepts 1..50 only', async () => {
  const { owner, call } = await setup();
  assert.equal((await call('/api/status')).body.tableCount, 2); // default
  for (const n of [0, 51, 2.5, '6', null])
    assert.equal((await owner.call('/api/admin/settings', { tableCount: n })).status, 400, String(n));
  for (const n of [1, 50]) assert.equal((await owner.call('/api/admin/settings', { tableCount: n })).status, 200, String(n));
  assert.equal((await call('/api/status')).body.tableCount, 50);
});

test('getSettings ignores stale keys', () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO settings (key, value) VALUES ('deliveryFee', '20')").run(); // from before tables
  assert.equal('deliveryFee' in getSettings(db), false);
});

test('passwords: owner changes either one; whoever used the old one is logged out', async () => {
  const { owner, counter, client } = await setup();
  assert.equal((await counter.call('/api/auth/password', { role: 'counter', password: 'new-counter-1' })).status, 403);
  assert.equal((await owner.call('/api/auth/password', { role: 'counter', password: 'short' })).status, 400);
  assert.match((await owner.call('/api/auth/password', { role: 'counter', password: 'owner-pass-1' })).body.error, /different/);
  assert.equal((await owner.call('/api/auth/password', { role: 'counter', password: 'new-counter-1' })).status, 200);
  assert.equal((await counter.call('/api/admin/live')).status, 401);
  const fresh = client();
  assert.equal((await fresh.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' })).status, 401);
  assert.equal((await fresh.call('/api/auth/login', { role: 'counter', password: 'new-counter-1' })).status, 200);
  assert.equal((await owner.call('/api/auth/password', { role: 'owner', password: 'new-owner-1' })).status, 200);
  assert.equal((await owner.call('/api/admin/settings')).status, 200); // the owner who changed it stays in
});

test('order history: by business day, token or phone (owner only)', async () => {
  const { owner, counter, order, relogin } = await setup();
  await order();
  mock.timers.setTime(at('2026-10-30T01:00')); // still the 29th's business day
  await order({ phone: '9123456789' });
  mock.timers.setTime(at('2026-10-30T10:00'));
  await order();
  await relogin();
  const history = async (q: string) => (await owner.call(`/api/admin/history?${q}`)).body as { token: number; day: string; phone: string; table: number }[];
  assert.equal((await counter.call('/api/admin/history')).status, 403);
  const [last] = await history('');
  assert.equal(last.table, 1);
  assert.equal('deliveryFee' in last || 'building' in last, false);
  assert.deepEqual((await history('day=2026-10-29')).map((o) => o.token), [2, 1]);
  assert.deepEqual((await history('day=2026-10-29&token=2')).map((o) => o.phone), ['9123456789']);
  assert.equal((await history('phone=43210')).length, 2);
  assert.equal((await history('')).length, 3);
});

test('customers: search, redeem free chai, birthday', async () => {
  const { owner, counter, order, move, db } = await setup();
  const a = await order();
  await move(a.id, 'preparing', 'ready', 'completed');
  await order({ phone: '9123456789', name: 'Ravi' });
  assert.equal((await counter.call('/api/admin/customers')).status, 403);
  const list = (await owner.call('/api/admin/customers?q=98765')).body;
  assert.equal(list.length, 1);
  assert.deepEqual(
    [list[0].phone, list[0].name, list[0].visits, list[0].stamps],
    ['9876543210', 'Asha', 1, 1],
  );
  assert.deepEqual(Object.keys(list[0]).filter((k) => ['delivered', 'failed', 'strikes', 'blocked'].includes(k)), []);
  assert.equal((await owner.call('/api/admin/customers/9123456789/block', { blocked: true })).status, 404); // no more blocking

  assert.match((await owner.call('/api/admin/customers/9876543210/redeem', {})).body.error, /7 kulhads/);
  db.prepare("UPDATE customers SET stamps = 8 WHERE phone = '9876543210'").run();
  assert.equal((await owner.call('/api/admin/customers/9876543210/redeem', {})).status, 200);
  assert.equal(db.prepare("SELECT stamps FROM customers WHERE phone = '9876543210'").pluck().get(), 1);

  assert.equal((await owner.call('/api/admin/customers/9876543210/birthday', { day: 31, month: 2 })).status, 400);
  assert.equal((await owner.call('/api/admin/customers/9876543210/birthday', { day: 5, month: 11 })).status, 200);
  assert.equal((await owner.call('/api/admin/customers/9876543210/birthday', { day: null, month: null })).status, 200);
  assert.equal((await owner.call('/api/admin/customers/9000000000/birthday', { day: 1, month: 1 })).status, 404);
});

test('reports: today, this week (from Monday), this month — by business day', async () => {
  const { owner, order, move, item, counter, relogin } = await setup();
  const sold = async (when: string, lines: object[], pay: string | null, status = 'completed') => {
    mock.timers.setTime(at(when));
    await relogin();
    const o = await order({ lines });
    if (status === 'cancelled') return move(o.id, 'cancelled');
    await move(o.id, 'preparing', 'ready', 'completed');
    if (pay) await counter.call(`/api/admin/orders/${o.id}/paid`, { method: pay });
  };
  const chai = [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }]; // ₹60
  await sold('2026-10-01T12:00', [{ itemId: item('Tandoori Burger'), qty: 1 }], 'cash'); // earlier this month
  await sold('2026-10-26T20:00', chai, 'cash'); // Monday
  await sold('2026-10-29T20:00', [{ itemId: item('Dry Fruit Choorma'), qty: 1 }, { itemId: item('Tandoori Burger'), qty: 1 }], 'upi');
  await sold('2026-10-29T21:00', chai, null, 'cancelled');
  await sold('2026-10-30T01:00', chai, null); // after midnight: still Thursday's business day

  mock.timers.setTime(at('2026-10-30T01:30'));
  await relogin();
  const report = async (period: string) => (await owner.call(`/api/admin/reports?period=${period}`)).body;
  const today = await report('today');
  assert.deepEqual([today.from, today.orders, today.sales, today.cancelled], ['2026-10-29', 2, 209, 1]);
  assert.equal('deliveries' in today, false);
  assert.deepEqual(today.payments, [
    { method: 'upi', orders: 1, amount: 149 },
    { method: 'unpaid', orders: 1, amount: 60 },
  ]);
  assert.deepEqual(today.hours, [
    { hour: 1, orders: 1 },
    { hour: 20, orders: 1 },
  ]);
  assert.deepEqual(today.bestSellers[0], { name: 'Elaichi Chai', size: 'M', qty: 2, amount: 60 });

  const week = await report('week');
  assert.deepEqual([week.from, week.orders, week.sales], ['2026-10-26', 3, 269]);
  const month = await report('month');
  assert.deepEqual([month.from, month.orders, month.sales], ['2026-10-01', 4, 348]);
  assert.equal((await counter.call('/api/admin/reports?period=today')).status, 403);
});

test('settings: hours that would keep the cafe closed or mix up the day are refused', async () => {
  const { owner, db } = await setup();
  const save = async (o: object) => (await owner.call('/api/admin/settings', o)).status;
  assert.equal(await save({ openTime: '08:00', closeTime: '22:00', lastOrderTime: '23:00' }), 400); // orders after closing
  assert.equal(await save({ openTime: '08:00', closeTime: '02:00', lastOrderTime: '08:00' }), 400); // would take orders at 3 AM, while closed
  assert.equal(await save({ openTime: '07:00' }), 400); // tokens and reports start their day at 8 AM
  assert.equal(await save({ openTime: '18:00', closeTime: '10:00', lastOrderTime: '09:30' }), 400); // #1 twice in one night
  assert.equal(await save({ openTime: '09:00', closeTime: '22:00', lastOrderTime: '21:30' }), 200);
  assert.equal(await save({ lastOrderTime: '22:30' }), 400); // checked against the saved hours too
  assert.equal(await save({ toString: 'x' }), 400);
  assert.equal(getSettings(db).lastOrderTime, '21:30');
});

test('search: +91 or 0 in front of a number still finds it; a token nobody has finds nothing', async () => {
  const { owner, order } = await setup();
  await order();
  for (const q of ['919876543210', '09876543210', '98765']) {
    assert.equal((await owner.call(`/api/admin/customers?q=${q}`)).body.length, 1, q);
    assert.equal((await owner.call(`/api/admin/history?phone=${q}`)).body.length, 1, q);
  }
  assert.equal((await owner.call('/api/admin/history?token=123456')).body.length, 0);
  assert.equal((await owner.call('/api/admin/history?phone=ab')).body.length, 0);
});

test('a photo that is too big says so', async () => {
  const { owner, item, base } = await setup();
  const res = await fetch(`${base}/api/admin/menu/items/${item('Vanilla Shake')}/photo`, {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg', cookie: owner.cookie() },
    body: Buffer.alloc(13 * 1024 * 1024),
  });
  assert.equal(res.status, 413);
  assert.match(((await res.json()) as { error: string }).error, /too big/);
});
