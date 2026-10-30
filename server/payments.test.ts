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

async function setup({ online = true } = {}) {
  const s = await startTestServer();
  const staff = s.client();
  const owner = s.client();
  await staff.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await staff.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  if (online) await owner.call('/api/admin/settings', { onlinePayment: true });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name);
  const order = (o: object = {}) =>
    s.call('/api/orders', {
      type: 'pickup',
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

test('online payment is OFF by default; test keys show the yellow bar', async () => {
  const { order, call, staff } = await setup({ online: false });
  assert.equal((await call('/api/status')).body.onlinePayment, false);
  assert.match((await order()).body.error, /not available/);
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

test('staff cannot mark an online-paid order as cash; online payment works when COD is blocked', async () => {
  const { order, pay, live, staff, owner, item, call } = await setup();
  const { id } = (await pay((await order()).body.pay.orderId)).body;
  assert.match((await staff.call(`/api/admin/orders/${id}/paid`, { method: 'cash' })).body.error, /paid online/);
  assert.equal((await live())[0].paymentMethod, 'online');

  await owner.call('/api/admin/customers/9876543210/block', { blocked: true });
  const delivery = { type: 'delivery', address: { building: 'PG', flat: '1' }, lines: [{ itemId: item('Tandoori Burger'), qty: 1 }] };
  assert.match((await order({ ...delivery, payment: undefined })).body.error, /Cash on delivery is not available/);
  const d = await order(delivery);
  assert.equal(d.status, 202);
  const placed = (await pay(d.body.pay.orderId, 'pay_2')).body;
  assert.match((await call(`/api/orders/${placed.id}/cancel`, {})).body.error, /call the cafe/); // refund needs the cafe
});
