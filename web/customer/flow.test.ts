import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MenuItem } from '../../server/pricing.ts';
import { activeOrder, trackerText, checkoutProblem, closedText, menuLink, tableFrom, validTable, type CheckoutState } from './flow.ts';
import { roomFor, validLines, withoutLines } from './cart.ts';

test('links from the website: an item or a category, anything else is ignored', () => {
  const menu = [{ id: 12, category: 'Cold Coffee' }, { id: 13, category: 'Mojito' }] as MenuItem[];
  assert.equal(menuLink('?item=12', menu).item?.id, 12);
  assert.equal(menuLink('?category=Cold%20Coffee', menu).category, 'Cold Coffee');
  for (const bad of ['', '?item=99', '?item=abc', '?category=Nope', '?item=<script>']) assert.deepEqual(menuLink(bad, menu), { item: null, category: null });
});

test('tableFrom: the table QR link gives a whole number from 1, anything else is ignored', () => {
  assert.equal(tableFrom('?table=3'), 3);
  assert.equal(tableFrom('?item=12&table=2'), 2);
  for (const bad of ['?table=0', '?table=abc', '?table=3.5', '']) assert.equal(tableFrom(bad), null, bad);
});

test('validTable: a remembered table must still exist', () => {
  assert.equal(validTable(4, 4), 4);
  assert.equal(validTable(4, 3), null); // the owner has fewer tables now
  assert.equal(validTable(null, 4), null);
});

test('order tracker: newest order not yet served', () => {
  const o = (token: number, status: string) => ({ id: String(token), token, table: 3, status, total: 60, createdAt: 0 });
  assert.equal(activeOrder([o(23, 'completed'), o(22, 'preparing'), o(21, 'new')])?.token, 22);
  assert.equal(activeOrder([o(23, 'completed'), o(22, 'cancelled')]), null);
  assert.deepEqual(trackerText(o(22, 'preparing')), { title: 'Order #22', stage: 'Being prepared', ready: false });
  assert.deepEqual(trackerText(o(22, 'ready')), { title: 'Order #22', stage: 'Coming to your table', ready: true });
});

test('closed strip on the menu', () => {
  assert.equal(closedText({ closed: null, opens: 'at 8:00 AM' }), null);
  assert.equal(closedText({ closed: 'hours', opens: 'at 8:00 AM' }), "We're closed — ordering opens at 8:00 AM");
  assert.match(closedText({ closed: 'off_day', opens: 'tomorrow at 8:00 AM' })!, /tomorrow at 8:00 AM/);
  assert.match(closedText({ closed: 'paused', opens: 'at 8:00 AM' })!, /not taking orders/);
});

test('order button says what is missing, in screen order', () => {
  const ready: CheckoutState = {
    items: 2,
    soldOut: false,
    closed: null,
    table: 3,
    name: 'Asha',
    phone: '98765 43210',
    offerPending: false,
    payingOnline: false,
    paymentReady: false,
  };
  const why = (c: Partial<CheckoutState>) => checkoutProblem({ ...ready, ...c });
  assert.equal(why({}), null);
  assert.equal(why({ items: 0 }), 'Your cart is empty');
  assert.equal(why({ closed: "We're closed — ordering opens at 8:00 AM" }), "We're closed — ordering opens at 8:00 AM");
  assert.equal(why({ table: null }), 'Scan the QR code on your table');
  assert.equal(why({ table: null, soldOut: true }), 'Scan the QR code on your table'); // the table comes first on the screen
  assert.equal(why({ name: '  ' }), 'Add your name');
  assert.equal(why({ phone: '' }), 'Add your phone number');
  assert.equal(why({ phone: '12345' }), 'Check your phone number (10 digits)');
  assert.equal(why({ phone: '+91 98765-43210' }), null);
  assert.equal(why({ soldOut: true }), 'Remove the sold-out item');
  assert.equal(why({ offerPending: true }), 'Checking your offer…');
  assert.equal(why({ payingOnline: true }), 'Getting UPI ready…');
  assert.equal(why({ payingOnline: true, paymentReady: true }), null);
  assert.equal(why({ name: '', phone: '' }), 'Add your name'); // one thing at a time
});

test('a saved cart that is broken or out of date never breaks the menu', () => {
  const menu = [
    { id: 1, price: null, price_s: 20, price_m: 30, price_l: 40 },
    { id: 2, price: 50 },
  ] as MenuItem[];
  const good = [{ itemId: 1, size: 'M' as const, qty: 2 }, { itemId: 2, qty: 1 }];
  const junk = [null, 'x', { itemId: 9, qty: 1 }, { itemId: 1, qty: 1 }, { itemId: 2, qty: 0 }, { itemId: 2, qty: 1.5 }];
  assert.deepEqual(validLines([...good, ...junk] as never, menu), good);
});

test('at most 20 of one item: the sheet knows how many still fit', () => {
  assert.equal(roomFor([], 1, 'M'), 20);
  assert.equal(roomFor([{ itemId: 1, size: 'M', qty: 18 }, { itemId: 1, size: 'L', qty: 5 }], 1, 'M'), 2);
});

test('added while the order was being sent: it stays in the cart', () => {
  const ordered = [{ itemId: 1, size: 'M' as const, qty: 2 }, { itemId: 2, qty: 1 }];
  assert.deepEqual(withoutLines(ordered, ordered), []);
  assert.deepEqual(withoutLines([{ itemId: 1, size: 'M', qty: 3 }, { itemId: 2, qty: 1 }, { itemId: 1, size: 'L', qty: 1 }], ordered), [
    { itemId: 1, size: 'M', qty: 1 },
    { itemId: 1, size: 'L', qty: 1 },
  ]);
});
