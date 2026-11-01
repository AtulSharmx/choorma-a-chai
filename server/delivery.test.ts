import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, formatDistance } from './geo.ts';
import { SETUP_CODE, startTestServer } from './testServer.ts';

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-29T20:00:00+05:30') });

const CAFE = { lat: 28.395836, lng: 77.041351 };
const NEAR = { lat: CAFE.lat + 0.002, lng: CAFE.lng }; // ~222 m
const FAR = { lat: CAFE.lat + 0.006, lng: CAFE.lng }; // ~667 m

async function setup() {
  const s = await startTestServer();
  await s.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await s.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name);
  const burger = [{ itemId: item('Tandoori Burger'), qty: 1 }]; // ₹79
  const deliver = (o: object = {}) =>
    s.call('/api/orders', {
      type: 'delivery',
      name: 'Ravi',
      phone: '9123456789',
      address: { building: 'Sunrise PG', flat: '204', landmark: 'near Genpact' },
      location: NEAR,
      lines: burger,
      ...o,
    });
  const move = async (id: string, status: string) => (await s.call(`/api/admin/orders/${id}/status`, { status })).status;
  const deliverAll = async (id: string) => {
    for (const st of ['preparing', 'out_for_delivery', 'delivered']) assert.equal(await move(id, st), 200);
  };
  const strikes = () => s.db.prepare("SELECT strikes FROM customers WHERE phone = '9123456789'").pluck().get();
  return { ...s, item, deliver, move, deliverAll, strikes };
}

test('distance is straight-line from the cafe', () => {
  assert.equal(distanceM(CAFE, { lat: CAFE.lat + 0.0045, lng: CAFE.lng }), 500);
  assert.equal(distanceM(CAFE, CAFE), 0);
  assert.deepEqual([formatDistance(430), formatDistance(1240)], ['430 m', '1.2 km']);
});

test('delivery: minimum ₹79, ₹20 fee below ₹149, free from ₹149', async () => {
  const { call, item, deliver } = await setup();
  const small = await deliver({ lines: [{ itemId: item('Classic Cold Coffee'), qty: 1 }] }); // ₹59
  assert.equal(small.status, 400);
  assert.match(small.body.error, /Minimum order for delivery is ₹79/);

  const a = await deliver();
  assert.equal(a.status, 201);
  const view = (await call(`/api/orders/${a.body.id}`)).body;
  assert.deepEqual([view.type, view.deliveryFee, view.total, view.building, view.flat], ['delivery', 20, 99, 'Sunrise PG', '204']);
  assert.ok(!('phone' in view));

  const free = await deliver({ lines: [{ itemId: item('Dry Fruit Choorma'), qty: 1 }, { itemId: item('Tandoori Burger'), qty: 1 }] });
  assert.equal((await call(`/api/orders/${free.body.id}`)).body.deliveryFee, 0);
});

test('location: inside the radius is verified, outside is refused, none is flagged', async () => {
  const { call, deliver } = await setup();
  const far = await deliver({ location: FAR });
  assert.equal(far.status, 400);
  assert.equal(far.body.error, 'You are about 667 m away. We deliver within 500 m. Please choose pickup.');
  assert.match((await deliver({ location: { lat: 'x', lng: 1 } })).body.error, /location/);
  assert.match((await deliver({ address: { flat: '1' } })).body.error, /building/);
  assert.match((await deliver({ address: { building: 'PG' } })).body.error, /flat/);

  await deliver();
  await deliver({ location: undefined });
  const [near, unknown] = (await call('/api/admin/live')).body.orders;
  assert.equal(near.delivery.distanceM, 222);
  assert.equal(unknown.delivery.distanceM, null); // "Location not verified"
});

test('GPS accuracy: saved for the counter; too rough = not verified; surely far = refused', async () => {
  const { call, deliver } = await setup();
  assert.equal((await deliver({ location: { ...NEAR, accuracy: 14.6 } })).status, 201);
  assert.equal((await deliver({ location: { ...NEAR, accuracy: 350 } })).status, 201); // can't tell: cafe calls
  const surelyFar = await deliver({ location: { lat: CAFE.lat + 0.02, lng: CAFE.lng, accuracy: 300 } }); // ~2.2 km ±300 m
  assert.equal(surelyFar.status, 400);
  assert.match(surelyFar.body.error, /We deliver within 500 m/);
  assert.match((await deliver({ location: { ...NEAR, accuracy: -1 } })).body.error, /location looks wrong/);
  assert.match((await deliver({ location: { ...NEAR, accuracy: 'x' } })).body.error, /location looks wrong/);

  const [exact, rough] = (await call('/api/admin/live')).body.orders;
  assert.deepEqual([exact.delivery.distanceM, exact.delivery.accuracyM], [222, 15]);
  assert.deepEqual([rough.delivery.distanceM, rough.delivery.accuracyM], [null, null]); // "Location not verified"
});

test('Live Orders: phone, address and history for delivery only', async () => {
  const { call, item, deliver, deliverAll } = await setup();
  const first = await deliver();
  let board = (await call('/api/admin/live')).body;
  assert.deepEqual(
    { ...board.orders[0].delivery, lat: undefined, lng: undefined },
    { phone: '9123456789', building: 'Sunrise PG', flat: '204', landmark: 'near Genpact', lat: undefined, lng: undefined, distanceM: 222, accuracyM: null, delivered: 0, failed: 0 },
  );
  await deliverAll(first.body.id);
  await deliver();
  await call('/api/orders', { type: 'pickup', name: 'Asha', phone: '9876543210', lines: [{ itemId: item('Plain Maggie'), qty: 1 }] });
  board = (await call('/api/admin/live')).body;
  assert.equal(board.orders[0].delivery.delivered, 1);
  assert.equal(board.orders[1].delivery, null);
  assert.ok(!JSON.stringify(board).includes('9876543210'));
});

test('delivery steps; "customer not found" twice switches off cash on delivery', async () => {
  const { call, item, deliver, move, strikes } = await setup();
  const a = (await deliver()).body.id;
  assert.equal(await move(a, 'preparing'), 200);
  assert.equal(await move(a, 'ready'), 409); // delivery has no "ready" step
  assert.equal(await move(a, 'not_found'), 409); // only once it's out
  assert.equal(await move(a, 'out_for_delivery'), 200);
  assert.equal((await call(`/api/orders/${a}`)).body.status, 'out_for_delivery');
  assert.deepEqual((await call('/api/screen')).body, { ready: [] }); // token screen is pickup only
  assert.equal(await move(a, 'not_found'), 200);
  assert.equal(strikes(), 1);

  const b = (await deliver()).body.id;
  for (const st of ['preparing', 'out_for_delivery', 'not_found']) await move(b, st);
  assert.equal(strikes(), 2);

  const blocked = await deliver();
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /Cash on delivery is not available/);
  const pickup = await call('/api/orders', { type: 'pickup', name: 'Ravi', phone: '9123456789', lines: [{ itemId: item('Plain Maggie'), qty: 1 }] });
  assert.equal(pickup.status, 201); // pickup still fine
});

test('new customers: cash on delivery up to ₹300 until 2 successful deliveries', async () => {
  const { item, deliver, deliverAll } = await setup();
  const big = { lines: [{ itemId: item('Special Burger'), qty: 4 }] }; // ₹396
  assert.match((await deliver(big)).body.error, /up to ₹300/);
  await deliverAll((await deliver()).body.id);
  assert.match((await deliver(big)).body.error, /up to ₹300/);
  await deliverAll((await deliver()).body.id);
  assert.equal((await deliver(big)).status, 201);
});

test('customer can cancel a delivery for free only before it is accepted', async () => {
  const { call, item, deliver, move } = await setup();
  const a = (await deliver()).body.id;
  assert.equal((await call(`/api/orders/${a}/cancel`, {})).status, 200);
  assert.equal((await call(`/api/orders/${a}`)).body.status, 'cancelled');
  assert.equal((await call(`/api/orders/${a}/cancel`, {})).status, 409);

  const b = (await deliver()).body.id;
  await move(b, 'preparing');
  assert.match((await call(`/api/orders/${b}/cancel`, {})).body.error, /call the cafe/);

  const p = await call('/api/orders', { type: 'pickup', name: 'A', phone: '9876543210', lines: [{ itemId: item('Plain Maggie'), qty: 1 }] });
  assert.equal((await call(`/api/orders/${p.body.id}/cancel`, {})).status, 409);
});

test('Delivery switch and cut-off', async () => {
  const { call, item, deliver } = await setup();
  assert.equal((await call('/api/admin/switches', { deliveryEnabled: 'off' })).status, 400);
  await call('/api/admin/switches', { deliveryEnabled: false });
  assert.equal((await call('/api/admin/live')).body.deliveryEnabled, false);
  assert.equal((await deliver()).status, 409);
  assert.match((await call('/api/status')).body.deliveryClosedReason, /Delivery is off/);
  assert.equal((await call('/api/status')).body.closedReason, null); // pickup still open
  const pickup = await call('/api/orders', { type: 'pickup', name: 'A', phone: '9876543210', lines: [{ itemId: item('Plain Maggie'), qty: 1 }] });
  assert.equal(pickup.status, 201);
});
