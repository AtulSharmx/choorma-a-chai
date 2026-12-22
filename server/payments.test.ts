import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { razorpay } from './payments.ts';
import { SETUP_CODE, startTestServer } from './testServer.ts';

process.env.RAZORPAY_KEY_ID = 'rzp_test_abc123';
process.env.RAZORPAY_KEY_SECRET = 'key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-secret';

// Pretend to be Razorpay: hand out order ids instead of calling their API.
let next = 0;
razorpay.createOrder = async (amount) => ({ id: `order_${++next}`, amount });
const sign = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-29T20:00:00+05:30') });

async function setup() {
  const s = await startTestServer();
  const staff = s.client();
  const owner = s.client();
  await staff.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await staff.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name);
  const order = (o: object = {}) =>
    s.call('/api/orders', {
      table: 1,
      name: 'Asha',
      phone: '9876543210',
      payment: 'online',
      lines: [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }],
      ...o,
    });
  const pay = (orderId: string, paymentId = 'pay_1', signature = sign('key-secret', `${orderId}|${paymentId}`)) =>
    s.call('/api/orders/pay', { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature });
  const webhook = (body: object, secret = 'webhook-secret') => {
    const raw = JSON.stringify(body);
    return fetch(`${s.base}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': sign(secret, raw) },
      body: raw,
    });
  };
  const live = async () => (await staff.call('/api/admin/live')).body.orders as { token: number; paymentMethod: string; id: string }[];
  return { ...s, staff, owner, order, pay, webhook, live, item };
}

test('status onlinePayment follows keys only', async () => {
  const { db, order, call, staff } = await setup();
  db.prepare("INSERT INTO settings (key, value) VALUES ('onlinePayment', 'false')").run(); // left from the old switch
  assert.equal((await call('/api/status')).body.onlinePayment, true);
  const keyId = process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_ID;
  assert.equal((await call('/api/status')).body.onlinePayment, false);
  assert.match((await order()).body.error, /not available/);
  process.env.RAZORPAY_KEY_ID = keyId;
  assert.deepEqual((await staff.call('/api/auth/me')).body.payments, { configured: true, testMode: true });
  assert.equal((await call('/api/auth/me')).body.payments, undefined); // customers don't get it
});

test('pay online: the order reaches the counter only after a correctly signed payment', async () => {
  const { order, pay, live, call } = await setup();
  assert.equal((await call('/api/status')).body.onlinePayment, true);
  const start = await order();
  assert.equal(start.status, 202);
  assert.deepEqual(start.body.pay, { keyId: 'rzp_test_abc123', orderId: start.body.pay.orderId, amount: 6000, name: 'Choorma à Chai' });
  assert.equal((await live()).length, 0); // not paid yet

  const rzpOrder = start.body.pay.orderId;
  assert.equal((await pay(rzpOrder, 'pay_1', 'forged')).status, 400);
  assert.equal((await pay(rzpOrder, 'pay_1', sign('wrong-secret', `${rzpOrder}|pay_1`))).status, 400);
  const paid = await pay(rzpOrder);
  assert.equal(paid.status, 201);
  assert.equal(paid.body.token, 1);
  assert.deepEqual((await live()).map((o) => [o.token, o.paymentMethod]), [[1, 'online']]);
  assert.equal((await call(`/api/orders/${paid.body.id}`)).body.paymentMethod, 'online');

  assert.deepEqual((await pay(rzpOrder)).body, paid.body); // paying twice doesn't make two orders
  assert.equal((await live()).length, 1);
});

test('webhook places the order if the customer closed the page; checked and only once', async () => {
  const { order, webhook, live, pay } = await setup();
  const rzpOrder = (await order()).body.pay.orderId;
  const event = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_9', order_id: rzpOrder } } } };
  assert.equal((await webhook(event, 'not-the-secret')).status, 400);
  assert.equal((await live()).length, 0);
  assert.equal((await webhook(event)).status, 200);
  assert.equal((await webhook(event)).status, 200);
  assert.equal((await live()).length, 1);
  assert.equal((await pay(rzpOrder, 'pay_9')).status, 201); // the late checkout callback finds the same order
  assert.equal((await live()).length, 1);
});

test('staff cannot mark an online-paid order as cash', async () => {
  const { order, pay, live, staff } = await setup();
  const { id } = (await pay((await order()).body.pay.orderId)).body;
  assert.match((await staff.call(`/api/admin/orders/${id}/paid`, { method: 'cash' })).body.error, /paid online/);
  assert.equal((await live())[0].paymentMethod, 'online');
});

test('a payment that was taken is always confirmed, however busy the cafe Wi-Fi is', async () => {
  const { call, order, pay, db } = await setup();
  const { orderId } = (await order()).body.pay;
  for (let i = 0; i < 70; i++) await call('/api/orders', {}); // the order limit is used up
  assert.equal((await call('/api/orders', {})).status, 429);
  for (let i = 0; i < 70; i++) await pay(orderId, 'pay_x', 'wrong');
  assert.equal((await pay(orderId)).status, 201);
  assert.equal(db.prepare('SELECT COUNT(*) FROM orders').pluck().get(), 1);
});

test('one full card gives one free chai, even with a UPI payment prepared earlier', async () => {
  const { db, order, pay, staff } = await setup();
  // A served order makes this browser the card's own phone; then give it a full card.
  const first = (await order({ payment: undefined })).body.id;
  for (const status of ['preparing', 'ready', 'completed']) await staff.call(`/api/admin/orders/${first}/status`, { status });
  db.prepare("UPDATE customers SET stamps = 7 WHERE phone = '9876543210'").run();

  const prepared = (await order({ discount: { kind: 'free_chai' } })).body.pay.orderId;
  assert.equal((await order({ payment: undefined, discount: { kind: 'free_chai' } })).status, 201); // spent at the counter
  const placed = await pay(prepared);
  assert.equal(placed.status, 201); // the money was taken, so the order still goes through...
  const row = db.prepare('SELECT total, discount_kind FROM orders WHERE id = ?').get(placed.body.id);
  assert.deepEqual(row, { total: 60, discount_kind: null }); // ...without a second free chai
  assert.equal(db.prepare('SELECT COUNT(*) FROM order_items WHERE order_id = ? AND unit_price = 0').pluck().get(placed.body.id), 0);
  assert.equal(db.prepare("SELECT stamps FROM customers WHERE phone = '9876543210'").pluck().get(), 0);
});

test("a first order paid while the page was gone (webhook) still shows on the customer's phone", async () => {
  const { client, webhook, item } = await setup();
  const c = client();
  const prepare = (phone: string) =>
    c.call('/api/orders', { table: 1, name: 'Asha', phone, payment: 'online', lines: [{ itemId: item('Desi Ghee Choorma'), qty: 1 }] });
  await prepare('9876543211'); // a typo, put right before paying
  const started = await prepare('9876543210');
  await webhook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: started.body.pay.orderId } } } });
  const me = (await c.call('/api/me')).body;
  assert.deepEqual([me.known, me.orders.length], [true, 1]); // or they would think it failed, and pay again
});

test('the answer to an order got lost: the second try links the order to the phone too', async () => {
  const { client, item } = await setup();
  const body = { table: 1, name: 'Asha', phone: '9876543210', lines: [{ itemId: item('Desi Ghee Choorma'), qty: 1 }], requestId: 'r'.repeat(32) };
  const lost = await client().call('/api/orders', body); // this browser never saw the answer, or its cookie
  const c = client();
  const again = await c.call('/api/orders', body);
  assert.equal(again.body.id, lost.body.id);
  assert.equal((await c.call(`/api/orders/${again.body.id}`)).body.yours, true);
  assert.equal((await c.call('/api/me')).body.known, true);

  const paying = await client().call('/api/orders', { ...body, requestId: undefined, payment: 'online' });
  const orderId = paying.body.pay.orderId;
  const paid = { razorpay_order_id: orderId, razorpay_payment_id: 'pay_2', razorpay_signature: sign('key-secret', `${orderId}|pay_2`) };
  await client().call('/api/orders/pay', paid);
  const payer = client();
  const placed = await payer.call('/api/orders/pay', paid);
  assert.equal((await payer.call(`/api/orders/${placed.body.id}`)).body.yours, true);
});

test('getting UPI ready with a mistyped number does not touch the stamp card on this phone', async () => {
  const { db, client, order, item } = await setup();
  const c = client();
  const mine = { table: 1, name: 'Asha', phone: '9876543210', lines: [{ itemId: item('Desi Ghee Choorma'), qty: 1 }] };
  const { id } = (await c.call('/api/orders', mine)).body;
  db.prepare("UPDATE orders SET status = 'completed' WHERE id = ?").run(id);
  assert.equal((await c.call('/api/me')).body.verified, true);
  const typo = await c.call('/api/orders', { ...mine, phone: '9876543211', payment: 'online' });
  assert.equal(typo.status, 202);
  assert.equal((await c.call('/api/me')).body.verified, true); // nothing was ordered, so nothing changed

  // Paid: now the order belongs to the browser that paid, and only to it.
  const orderId = typo.body.pay.orderId;
  const paid = await c.call('/api/orders/pay', {
    razorpay_order_id: orderId,
    razorpay_payment_id: 'pay_9',
    razorpay_signature: sign('key-secret', `${orderId}|pay_9`),
  });
  assert.equal((await c.call(`/api/orders/${paid.body.id}`)).body.yours, true);
  assert.equal((await client().call(`/api/orders/${paid.body.id}`)).body.yours, false);
  assert.equal((await order()).status, 202);
});
