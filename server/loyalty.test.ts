import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { SETUP_CODE, startTestServer } from './testServer.ts';

const EVENING = Date.parse('2026-10-29T20:00:00+05:30');
const DAY = 86_400_000;
mock.timers.enable({ apis: ['Date'], now: EVENING });

async function setup() {
  mock.timers.setTime(EVENING);
  const s = await startTestServer();
  const staff = s.client();
  const owner = s.client();
  await staff.call('/api/auth/setup', { code: SETUP_CODE, ownerPassword: 'owner-pass-1', counterPassword: 'counter-pass-1' });
  await staff.call('/api/auth/login', { role: 'counter', password: 'counter-pass-1' });
  await owner.call('/api/auth/login', { role: 'owner', password: 'owner-pass-1' });
  const item = (name: string) => s.db.prepare('SELECT id FROM items WHERE name = ?').pluck().get(name);
  const chai60 = [{ itemId: item('Elaichi Chai'), size: 'M', qty: 2 }];
  const cart149 = [{ itemId: item('Dry Fruit Choorma'), qty: 1 }, { itemId: item('Tandoori Burger'), qty: 1 }];
  const customer = (phone = '9123456789') => {
    const c = s.client();
    const order = (o: object = {}) => c.call('/api/orders', { table: 1, name: 'Asha', phone, lines: chai60, ...o });
    const me = async () => (await c.call('/api/me')).body;
    return { ...c, order, me };
  };
  const move = (id: string, status: string) => staff.call(`/api/admin/orders/${id}/status`, { status });
  const finish = async (id: string) => {
    for (const st of ['preparing', 'ready', 'completed']) assert.equal((await move(id, st)).status, 200);
  };
  const stamps = (phone = '9123456789') => s.db.prepare('SELECT stamps FROM customers WHERE phone = ?').pluck().get(phone);
  return { ...s, staff, owner, item, chai60, cart149, customer, move, finish, stamps };
}

test('a stamp when the order is collected: ₹49+, one per phone per business day', async () => {
  const { customer, finish, item, stamps, call } = await setup();
  const c = customer();
  const a = (await c.order()).body.id;
  let me = await c.me();
  assert.deepEqual([me.known, me.verified, me.orders.length, me.stamps], [true, false, 1, undefined]); // not collected yet

  await finish(a);
  me = await c.me();
  assert.deepEqual([me.verified, me.stamps, me.freeChai, me.phone], [true, 1, false, '91••••••89']);
  const view = (await c.call(`/api/orders/${a}`)).body;
  assert.deepEqual([view.stamped, view.yours], [1, true]);
  assert.equal((await call(`/api/orders/${a}`)).body.yours, false); // someone else opening the link

  await finish((await c.order()).body.id); // same business day
  assert.equal(stamps(), 1);

  mock.timers.setTime(EVENING + DAY);
  await finish((await c.order({ lines: [{ itemId: item('Elaichi Chai'), size: 'S', qty: 1 }] })).body.id); // ₹20
  assert.equal(stamps(), 1);
  await finish((await c.order()).body.id);
  assert.equal(stamps(), 2);
});

test('privacy: typing someone\'s number shows and unlocks nothing', async () => {
  const { customer, finish } = await setup();
  const owner = customer();
  await finish((await owner.order()).body.id);
  const stranger = customer(); // same phone number, different browser
  await stranger.order();
  const me = await stranger.me();
  assert.deepEqual([me.verified, me.stamps, me.orders.length], [false, undefined, 1]); // only its own order
  assert.equal((await owner.me()).orders.length, 1); // and the owner doesn't see the stranger's order either
  assert.equal((await stranger.call('/api/me/birthday', { day: 1, month: 1 })).status, 403);
});

test('free Large chai after 7 kulhads: needs the card phone, uses a full card, comes back if cancelled', async () => {
  const { db, customer, finish, item, move, stamps } = await setup();
  const c = customer();
  await finish((await c.order()).body.id);
  db.prepare("UPDATE customers SET stamps = 6 WHERE phone = '9123456789'").run();
  assert.equal((await c.me()).freeChai, false);
  db.prepare("UPDATE customers SET stamps = 7 WHERE phone = '9123456789'").run();
  assert.equal((await c.me()).freeChai, true);

  const freeChai = { kind: 'free_chai' };
  const quote = await c.call('/api/orders/quote', { lines: [{ itemId: item('Plain Maggie'), qty: 1 }], discount: freeChai });
  assert.equal(quote.body.total, 49);

  const stranger = customer();
  assert.match((await stranger.order({ discount: freeChai })).body.error, /number on your stamp card/);
  assert.match((await c.order({ phone: '9000000009', discount: freeChai })).body.error, /number on your stamp card/);

  const r = await c.order({ discount: freeChai });
  assert.equal(r.status, 201);
  assert.equal(stamps(), 0);
  const view = (await c.call(`/api/orders/${r.body.id}`)).body;
  assert.equal(view.total, 60);
  assert.equal(view.discountKind, 'free_chai');
  assert.deepEqual(view.lines.at(-1), { name: 'Elaichi Chai', size: 'L', qty: 1, unitPrice: 0 });

  await move(r.body.id, 'cancelled');
  assert.equal(stamps(), 7);

  // Just the free chai, nothing else: a ₹0 order. No kulhad for it (under ₹49).
  const alone = await c.order({ lines: [], discount: freeChai });
  assert.equal(alone.status, 201);
  assert.equal((await c.call(`/api/orders/${alone.body.id}`)).body.total, 0);
  await finish(alone.body.id);
  assert.equal(stamps(), 0);
});

test('the 7th kulhad unlocks the reward on the status the customer sees', async () => {
  const { db, customer, finish, stamps, call } = await setup();
  const c = customer();
  await finish((await c.order()).body.id);
  db.exec("UPDATE customers SET stamps = 6, last_stamp_day = NULL WHERE phone = '9123456789'; UPDATE orders SET stamped = 0"); // as if earlier days filled it
  await finish((await c.order()).body.id);
  assert.equal(stamps(), 7);
  assert.equal((await c.me()).freeChai, true);
  assert.deepEqual((await call('/api/status')).body.rewardChai, { name: 'Elaichi Chai', price: 40 });
});

test('owner picks the reward chai; customers never choose', async () => {
  const { owner, staff, item, call } = await setup();
  assert.equal((await staff.call('/api/admin/settings', { rewardItemId: item('Kesar Chai') })).status, 403);
  assert.equal((await owner.call('/api/admin/settings', { rewardItemId: 'x' })).status, 400);
  assert.equal((await owner.call('/api/admin/settings', { rewardItemId: item('Kesar Chai') })).status, 200);
  assert.deepEqual((await call('/api/status')).body.rewardChai, { name: 'Kesar Chai', price: 50 });
});

test('birthday: asked from the 2nd order, "skip" waits 30 days, saved once', async () => {
  const { customer, finish, call } = await setup();
  const c = customer();
  await finish((await c.order()).body.id);
  assert.equal((await c.me()).askBirthday, false); // never on the first order
  await c.order();
  assert.equal((await c.me()).askBirthday, true);

  await c.call('/api/me/birthday', { skip: true });
  assert.equal((await c.me()).askBirthday, false);
  mock.timers.setTime(EVENING + 31 * DAY);
  assert.equal((await c.me()).askBirthday, true);

  assert.equal((await c.call('/api/me/birthday', { day: 30, month: 2 })).status, 400);
  assert.equal((await c.call('/api/me/birthday', { day: 29, month: 2 })).status, 200);
  assert.deepEqual((await c.me()).birthday, { day: 29, month: 2 });
  assert.equal((await c.call('/api/me/birthday', { day: 1, month: 3 })).status, 409); // only the cafe can change it
  assert.equal((await call('/api/me/birthday', { day: 1, month: 3 })).status, 403);
});

test('birthday offer: ₹50 off ₹149+, once in the birthday week', async () => {
  const { db, customer, finish, cart149, chai60, move } = await setup();
  const c = customer();
  await finish((await c.order()).body.id);
  db.prepare("UPDATE customers SET birthday_day = 1, birthday_month = 11 WHERE phone = '9123456789'").run(); // in 3 days
  assert.deepEqual((await c.me()).birthdayOffer, { amount: 50, minOrder: 149 });

  const birthday = { kind: 'birthday' };
  assert.match((await c.order({ lines: chai60, discount: birthday })).body.error, /₹149 or more/);
  const first = await c.order({ lines: cart149, discount: birthday });
  assert.equal((await c.call(`/api/orders/${first.body.id}`)).body.total, 99);
  assert.match((await c.order({ lines: cart149, discount: birthday })).body.error, /not active/);
  assert.equal((await c.me()).birthdayOffer, null);

  await move(first.body.id, 'cancelled');
  assert.equal((await c.order({ lines: cart149, discount: birthday })).status, 201);
});

test('coupons: owner only; flat or %, minimum, expiry, on/off, any letter case', async () => {
  const { staff, owner, customer, item } = await setup();
  const add = (c: object) =>
    owner.call('/api/admin/offers/coupons', { code: 'CHAI20', kind: 'flat', value: 20, minOrder: 100, expiresOn: null, active: true, ...c });
  assert.equal((await staff.call('/api/admin/offers')).status, 403);
  assert.equal((await staff.call('/api/admin/offers/coupons', { code: 'X' })).status, 403);
  assert.match((await add({ code: 'bad code' })).body.error, /letters or numbers/);
  assert.equal((await add({ kind: 'percent', value: 120 })).status, 400);
  for (const expiresOn of ['2026-02-31', '2026-13-01', '0000-00-00']) assert.equal((await add({ expiresOn })).status, 400, expiresOn);
  assert.equal((await add({})).status, 200);

  const c = customer();
  const lines160 = [{ itemId: item('Elaichi Chai'), size: 'S', qty: 8 }];
  const quote = (lines: object[]) => c.call('/api/orders/quote', { lines, discount: { kind: 'coupon', code: 'chai20' } });
  assert.match((await quote([{ itemId: item('Plain Maggie'), qty: 1 }])).body.error, /₹100 or more/);
  assert.deepEqual((await quote(lines160)).body, { subtotal: 160, discount: 20, total: 140 });

  await c.order({ lines: lines160, discount: { kind: 'coupon', code: 'Chai20' } });
  assert.equal((await owner.call('/api/admin/offers')).body.coupons[0].uses, 1);

  await add({ kind: 'percent', value: 10 });
  assert.equal((await quote(lines160)).body.discount, 16);
  await add({ active: false });
  assert.match((await quote(lines160)).body.error, /not valid/);
  await add({ expiresOn: '2026-10-28' });
  assert.match((await quote(lines160)).body.error, /expired/);
  await owner.call('/api/admin/offers/coupons/chai20/delete', {});
  assert.match((await quote(lines160)).body.error, /not valid/);
});

test('offer banner on the customer home screen', async () => {
  const { staff, owner, call } = await setup();
  assert.equal((await staff.call('/api/admin/offers/banner', { text: 'x' })).status, 403);
  assert.equal((await owner.call('/api/admin/offers/banner', { text: 'x'.repeat(141) })).status, 400);
  await owner.call('/api/admin/offers/banner', { text: '  Diwali: free Rose Chai on ₹199+  ' });
  assert.equal((await call('/api/status')).body.offerBanner, 'Diwali: free Rose Chai on ₹199+');
});

test("serving yesterday's leftover order never gives a second kulhad for one day", async () => {
  const { customer, finish, stamps } = await setup();
  const c = customer();
  const [a, b] = [(await c.order()).body.id, (await c.order()).body.id];
  await finish(a);
  mock.timers.setTime(EVENING + DAY);
  const [x, y] = [(await c.order()).body.id, (await c.order()).body.id];
  await finish(x);
  await finish(b); // left from yesterday, which already has its kulhad
  await finish(y);
  assert.equal(stamps(), 2);
});

test('a birthday offer of ₹0 is no offer', async () => {
  const { customer, owner, finish } = await setup();
  const c = customer();
  await finish((await c.order()).body.id);
  await c.call('/api/me/birthday', { day: 29, month: 10 });
  assert.equal((await c.me()).birthdayOffer.amount, 50);
  await owner.call('/api/admin/settings', { birthdayDiscount: 0 });
  assert.equal((await c.me()).birthdayOffer, null);
});
