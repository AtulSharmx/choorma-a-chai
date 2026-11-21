import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { razorpay } from './payments.ts';
import { SETUP_CODE, startTestServer } from './testServer.ts';

// Support for the redesigned customer screens: why ordering is closed, "My account", UPI preparation.

process.env.RAZORPAY_KEY_ID = 'rzp_test_flow';
process.env.RAZORPAY_KEY_SECRET = 'flow-secret';
let n = 0;
razorpay.createOrder = async (amount) => ({ id: `order_flow_${++n}`, amount });

const at = (ist: string) => Date.parse(`${ist}:00+05:30`);
const EVENING = at('2026-10-29T20:00'); // a Thursday
mock.timers.enable({ apis: ['Date'], now: EVENING });

async function setup() {
  mock.timers.setTime(EVENING);
  const s = await startTestServer();
  const owner = s.client();
  await owner.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const chai = s.db.prepare("SELECT id FROM items WHERE name = 'Elaichi Chai'").pluck().get();
  const order = (c: { call: typeof s.call }, o: object = {}) =>
    c.call('/api/orders', { table: 1, name: 'Asha', phone: '9876543210', lines: [{ itemId: chai, size: 'M', qty: 2 }], ...o });
  return { ...s, owner, order };
}

test('status says why ordering is closed, so the menu can show the right strip', async () => {
  const { call, owner, db } = await setup();
  const closed = async () => (await call('/api/status')).body.closed;
  assert.equal(await closed(), null);
  mock.timers.setTime(at('2026-10-30T03:00'));
  assert.equal(await closed(), 'hours');
  mock.timers.setTime(EVENING);
  await owner.call('/api/admin/settings', { weeklyOffDay: new Date('2026-10-29').getUTCDay() });
  assert.equal(await closed(), 'off_day');
  db.prepare("INSERT INTO settings (key, value) VALUES ('acceptingOrders', 'false')").run();
  assert.equal(await closed(), 'paused'); // the switch wins, like orderingClosedReason
});

test('"My account" learns the last 4 digits of the number this phone ordered with — nothing for strangers', async () => {
  const s = await setup();
  const phone = s.client();
  assert.equal((await phone.call('/api/me')).body.phoneLast4, undefined);
  await s.order(phone);
  const me = (await phone.call('/api/me')).body;
  assert.equal(me.phoneLast4, '3210');
  assert.equal(JSON.stringify(me).includes('9876543210'), false); // never the whole number
  // Past orders say "Table 1" instead of pickup/delivery.
  assert.deepEqual(Object.keys(me.orders[0]).sort(), ['createdAt', 'id', 'status', 'table', 'token', 'total']);
  assert.equal(me.orders[0].table, 1);
});

test('preparing UPI payments (while the customer fills the form) has its own, roomier limit', async () => {
  const s = await setup();
  for (let i = 0; i < 25; i++) assert.equal((await s.order(s, { payment: 'online' })).status, 202, `prepare ${i}`);
  for (let i = 0; i < 20; i++) assert.equal((await s.order(s)).status, 201, `order ${i}`);
  assert.equal((await s.order(s)).status, 429); // the normal order limit still applies
});
