import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUP_CODE, startTestServer } from './testServer.ts';

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-29T20:00:00+05:30') });

async function setup() {
  const s = await startTestServer();
  await s.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await s.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  const chai = s.db.prepare("SELECT id FROM items WHERE name = 'Elaichi Chai'").pluck().get();
  const order = async () => {
    const r = await s.call('/api/orders', {
      table: 2,
      name: 'Asha',
      phone: '9876543210',
      note: 'less sugar',
      lines: [{ itemId: chai, size: 'M', qty: 2 }],
    });
    return r.body as { id: string; token: number };
  };
  const live = async () => (await s.call('/api/admin/live')).body;
  const move = async (id: string, status: string) => (await s.call(`/api/admin/orders/${id}/status`, { status })).status;
  return { ...s, order, live, move };
}

test('Live Orders needs a staff login', async () => {
  const s = await startTestServer();
  assert.equal((await s.call('/api/admin/live')).status, 401);
  assert.equal((await s.call('/api/admin/orders/x/status', { status: 'preparing' })).status, 401);
  assert.equal((await s.call('/api/admin/switches', { acceptingOrders: false })).status, 401);
});

test('counter flow: accept → ready → served, one step at a time', async () => {
  const { call, order, live, move } = await setup();
  const a = await order();
  const b = await order();

  const board = await live();
  assert.deepEqual(board.orders.map((o: { token: number }) => o.token), [1, 2]);
  assert.equal(board.businessDay, '2026-10-29');
  assert.deepEqual(board.orders[0].lines, [{ name: 'Elaichi Chai', size: 'M', qty: 2 }]);
  assert.equal(board.orders[0].note, 'less sugar');
  assert.equal(board.orders[0].seenAt, null);
  assert.ok(!JSON.stringify(board).includes('9876543210'));

  await call(`/api/admin/orders/${a.id}/seen`, {});
  assert.ok((await live()).orders[0].seenAt);

  assert.equal(await move(a.id, 'ready'), 409); // can't skip a step
  assert.equal(await move(a.id, 'preparing'), 200);
  assert.equal(await move(a.id, 'preparing'), 409); // second click from another screen
  assert.equal((await call(`/api/orders/${a.id}`)).body.status, 'preparing'); // customer sees it

  assert.equal(await move(a.id, 'ready'), 200);
  assert.equal(await move(a.id, 'completed'), 200);
  assert.deepEqual((await live()).orders.map((o: { token: number }) => o.token), [2]);

  assert.equal(await move(b.id, 'cancelled'), 200);
  assert.equal(await move(a.id, 'cancelled'), 409); // already served
  assert.equal((await live()).orders.length, 0);
  assert.equal(await move('nope', 'preparing'), 404);
});

test('ready → completed is the last step', async () => {
  const { order, move, live } = await setup();
  const { id } = await order();
  assert.equal(await move(id, 'preparing'), 200);
  assert.equal(await move(id, 'ready'), 200);
  assert.equal(await move(id, 'out_for_delivery'), 409);
  assert.equal(await move(id, 'completed'), 200);
  for (const to of ['delivered', 'ready', 'cancelled']) assert.equal(await move(id, to), 409, to);
  assert.equal((await live()).orders.length, 0);
});

test('not_found is refused', async () => {
  const { db, order, move } = await setup();
  const { id } = await order();
  db.prepare("UPDATE orders SET type = 'delivery', status = 'out_for_delivery' WHERE id = ?").run(id); // an old delivery row
  assert.equal(await move(id, 'not_found'), 409);
  assert.equal(db.prepare('SELECT COUNT(*) FROM customers').pluck().get(), 0); // no strike
});

test('/live has table and no phone', async () => {
  const { order, live } = await setup();
  await order();
  const board = await live();
  assert.deepEqual(Object.keys(board.orders[0]).sort(), [
    'couponCode', 'createdAt', 'discount', 'discountKind', 'id', 'lines', 'name', 'note', 'paymentMethod', 'seenAt', 'status',
    'table', 'token', 'total', 'type',
  ]);
  assert.deepEqual([board.orders[0].type, board.orders[0].table], ['table', 2]);
  assert.equal('deliveryEnabled' in board, false);
  assert.ok(!JSON.stringify(board).includes('9876543210'));
});

test('mark paid: cash or UPI, and undo', async () => {
  const { call, order, live } = await setup();
  const { id } = await order();
  const pay = async (method: unknown) => (await call(`/api/admin/orders/${id}/paid`, { method })).status;
  assert.equal(await pay('cash'), 200);
  assert.equal((await live()).orders[0].paymentMethod, 'cash');
  assert.equal(await pay('upi'), 200);
  assert.equal((await live()).orders[0].paymentMethod, 'upi');
  assert.equal(await pay('card'), 400);
  assert.equal(await pay(null), 200);
  assert.equal((await live()).orders[0].paymentMethod, null);
});

test('Accepting orders switch', async () => {
  const { call, order, live } = await setup();
  assert.equal((await call('/api/admin/switches', { acceptingOrders: 'no' })).status, 400);
  assert.equal((await call('/api/admin/switches', { deliveryEnabled: false })).status, 400);
  assert.equal((await call('/api/admin/switches', { acceptingOrders: false })).status, 200);
  assert.equal((await live()).acceptingOrders, false);
  assert.equal((await call('/api/status')).body.closedReason, 'We are not taking orders right now.');
  assert.equal(await order().then((o) => o.id), undefined);
  await call('/api/admin/switches', { acceptingOrders: true });
  assert.ok((await order()).id);
});

test("today's strip: order count for staff, sales only for the owner", async () => {
  const { call, order, live, move } = await setup();
  const a = await order();
  const b = await order();
  await move(a.id, 'preparing');
  await move(a.id, 'ready');
  await move(a.id, 'completed');
  await move(b.id, 'cancelled');
  await order();
  assert.deepEqual((await live()).today, { orders: 2 }); // cancelled doesn't count; staff sees no money
  await call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  assert.deepEqual((await live()).today, { orders: 2, sales: 60 }); // only the collected order is a sale
});

test('open Live Orders screens hear about new orders', async () => {
  const { base, cookie, order } = await setup();
  const res = await fetch(`${base}/api/admin/events`, { headers: { cookie: cookie() } });
  const reader = res.body!.getReader();
  const { id } = await order();
  assert.equal(new TextDecoder().decode((await reader.read()).value), `data: "${id}"\n\n`);
  await reader.cancel();
});
