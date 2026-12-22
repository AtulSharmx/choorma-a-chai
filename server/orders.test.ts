import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, orderBus } from './orders.ts';
import { startTestServer } from './testServer.ts';

const at = (ist: string) => Date.parse(`${ist}:00+05:30`);
const EVENING = at('2026-10-29T20:00');
mock.timers.enable({ apis: ['Date'], now: EVENING });

async function setup() {
  mock.timers.setTime(EVENING);
  const s = await startTestServer();
  const item = (name: string) => (s.db.prepare('SELECT id FROM items WHERE name = ?').get(name) as { id: number }).id;
  const order = (o: object = {}) =>
    s.call('/api/orders', {
      table: 1,
      name: 'Asha',
      phone: '98765 43210',
      lines: [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }],
      ...o,
    });
  return { ...s, item, order };
}

test('table order: server prices it, gives a token and a long private id', async () => {
  const { db, call, item, order } = await setup();
  const a = await order({
    note: '  less sugar ',
    lines: [
      { itemId: item('Elaichi Chai'), size: 'M', qty: 2, price: 1 }, // client prices are ignored
      { itemId: item('Oreo Shake'), qty: 1, unitPrice: 0 },
    ],
  });
  assert.equal(a.status, 201);
  assert.equal(a.body.token, 1);
  assert.match(a.body.id, /^[\w-]{24}$/);
  assert.equal((await order()).body.token, 2);

  const view = await call(`/api/orders/${a.body.id}`);
  assert.equal(view.status, 200);
  assert.equal(view.body.status, 'new');
  assert.equal(view.body.note, 'less sugar');
  assert.equal(view.body.total, 2 * 30 + 109);
  assert.deepEqual(view.body.lines, [
    { name: 'Elaichi Chai', size: 'M', qty: 2, unitPrice: 30 },
    { name: 'Oreo Shake', size: null, qty: 1, unitPrice: 109 },
  ]);
  assert.ok(!JSON.stringify(view.body).includes('43210')); // phone is never sent back
  assert.equal(db.prepare('SELECT phone FROM orders WHERE id = ?').pluck().get(a.body.id), '9876543210');
  assert.equal((await call('/api/orders/1')).status, 404); // token numbers can't be used to look orders up
});

test('tokens follow the business day: 1 AM continues the night, 8 AM starts at #1', async () => {
  const { order } = await setup();
  assert.equal((await order()).body.token, 1);
  mock.timers.setTime(at('2026-10-30T01:00'));
  assert.equal((await order()).body.token, 2);
  mock.timers.setTime(at('2026-10-30T08:30'));
  assert.equal((await order()).body.token, 1);
});

test('no orders when closed', async () => {
  const { db, call, order } = await setup();
  mock.timers.setTime(at('2026-10-30T03:00'));
  const late = await order();
  assert.equal(late.status, 409);
  assert.equal(late.body.error, 'We take orders from 8:00 AM to 1:45 AM.');
  assert.equal((await call('/api/status')).body.closedReason, late.body.error);

  mock.timers.setTime(EVENING);
  assert.equal((await call('/api/status')).body.closedReason, null);
  db.prepare("INSERT INTO settings (key, value) VALUES ('acceptingOrders', 'false')").run();
  assert.equal((await order()).status, 409);
});

test('bad orders are rejected with a clear message', async () => {
  const { db, item, order } = await setup();
  const error = async (o: object) => {
    const r = await order(o);
    assert.equal(r.status, 400);
    return r.body.error;
  };
  assert.match(await error({ name: '  ' }), /name/);
  assert.match(await error({ phone: '12345' }), /mobile/);
  assert.match(await error({ note: 'x'.repeat(201) }), /note/);
  assert.match(await error({ lines: [] }), /empty/);
  assert.match(await error({ lines: 'chai' }), /empty/);
  assert.match(await error({ lines: [{ itemId: 9999, qty: 1 }] }), /no longer on the menu/);
  assert.match(await error({ lines: [{ itemId: item('Rose Chai'), qty: 1 }] }), /size/);
  db.prepare("UPDATE items SET sold_out = 1 WHERE name = 'Elaichi Chai'").run();
  assert.match(await error({}), /sold out/);
});

test('places a table order', async () => {
  const { db, call, order } = await setup();
  const a = await order({ table: 2 });
  assert.equal(a.status, 201);
  const view = await call(`/api/orders/${a.body.id}`);
  assert.equal(view.body.table, 2);
  assert.deepEqual(Object.keys(view.body).sort(), [
    'couponCode', 'createdAt', 'discount', 'discountKind', 'lines', 'name', 'note', 'paymentMethod', 'stamped', 'status',
    'subtotal', 'table', 'token', 'total', 'yours',
  ]);
  assert.equal(db.prepare('SELECT type FROM orders WHERE id = ?').pluck().get(a.body.id), 'table');
});

test('rejects tables outside 1..tableCount', async () => {
  const { db, order } = await setup();
  for (const table of [0, 3, '2', 2.5, undefined]) {
    const r = await order({ table });
    assert.deepEqual([r.status, r.body.error], [400, 'Please scan the QR code on your table.'], String(table));
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('tableCount', '6')").run();
  assert.equal((await order({ table: 5 })).status, 201);
});

test('cancel route is gone', async () => {
  const { call, order } = await setup();
  const { id } = (await order()).body;
  assert.equal((await call(`/api/orders/${id}/cancel`, {})).status, 404);
});

test('order page gets live status updates', async () => {
  const { db, base, order } = await setup();
  const { id } = (await order()).body;
  const res = await fetch(`${base}/api/orders/${id}/events`);
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  const reader = res.body!.getReader();
  const next = async () => new TextDecoder().decode((await reader.read()).value);
  assert.equal(await next(), 'data: {"status":"new"}\n\n');
  db.prepare("UPDATE orders SET status = 'ready' WHERE id = ?").run(id);
  orderBus.emit('change', id);
  assert.equal(await next(), 'data: {"status":"ready"}\n\n');
  await reader.cancel();
  assert.equal((await fetch(`${base}/api/orders/nope/events`)).status, 404);
});

test('phone numbers', () => {
  for (const p of ['9876543210', '98765 43210', '+91 98765-43210', '919876543210', '09876543210', '9198765432'])
    assert.ok(normalizePhone(p), p);
  assert.equal(normalizePhone('+91 98765-43210'), '9876543210');
  for (const p of ['12345', '5876543210', '98765432100', '', 9876543210]) assert.equal(normalizePhone(p), null, String(p));
});

test('sizes are S, M or L only: words every object knows are refused, not priced', async () => {
  const { item, order } = await setup();
  for (const size of ['toString', 'constructor', '__proto__', 'XL', 5]) {
    const r = await order({ lines: [{ itemId: item('Elaichi Chai'), size, qty: 1 }] });
    assert.equal(r.status, 400, String(size));
    assert.match(r.body.error, /choose a valid size/);
  }
});

test('a name that is too long says so', async () => {
  const { order } = await setup();
  assert.match((await order({ name: 'A'.repeat(41) })).body.error, /under 40 characters/);
});

test('sending the same order twice (the first answer got lost) places it once', async () => {
  const { db, order } = await setup();
  const requestId = 'a1b2c3d4e5f6a7b8c9d0';
  const first = await order({ requestId });
  const again = await order({ requestId });
  assert.equal(first.status, 201);
  assert.deepEqual([again.status, again.body], [201, first.body]);
  assert.equal(db.prepare('SELECT COUNT(*) FROM orders').pluck().get(), 1);
  assert.equal((await order({ requestId: 'zzzzzzzzzzzzzzzzzzzz' })).body.token, 2); // a new checkout is a new order
  assert.equal((await order({ requestId: 'short' })).status, 400); // guessable keys are refused
});

test('checking an offer again and again never uses up the order limit', async () => {
  const { call, item, order } = await setup();
  const quote = () => call('/api/orders/quote', { lines: [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }] });
  for (let i = 0; i < 60; i++) assert.equal((await quote()).status, 200, `quote ${i}`);
  assert.equal((await order()).status, 201);
});

test('a price that changed while the menu was open is shown first, never charged silently', async () => {
  const { call, item } = await setup();
  const order = { table: 1, name: 'Asha', phone: '9876543210', lines: [{ itemId: item('Desi Ghee Choorma'), qty: 1 }] };
  const stale = await call('/api/orders', { ...order, total: 40 }); // the phone still shows the old ₹40
  assert.equal(stale.status, 409);
  assert.match(stale.body.error, /Prices have changed/);
  assert.equal((await call('/api/orders', { ...order, total: 50 })).status, 201);
  assert.equal((await call('/api/orders', order)).status, 201); // a page from before this check
});
