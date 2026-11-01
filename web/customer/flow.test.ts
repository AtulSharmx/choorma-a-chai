import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MenuItem } from '../../server/pricing.ts';
import { activeOrder, trackerText, checkoutProblem, closedText, judgeFix, menuLink, type CheckoutState } from './flow.ts';

test('links from the website: an item or a category, anything else is ignored', () => {
  const menu = [{ id: 12, category: 'Cold Coffee' }, { id: 13, category: 'Mojito' }] as MenuItem[];
  assert.equal(menuLink('?item=12', menu).item?.id, 12);
  assert.equal(menuLink('?category=Cold%20Coffee', menu).category, 'Cold Coffee');
  for (const bad of ['', '?item=99', '?item=abc', '?category=Nope', '?item=<script>']) assert.deepEqual(menuLink(bad, menu), { item: null, category: null });
});

test('current location vs the 500 m delivery area', () => {
  assert.equal(judgeFix(320, 15, 500), 'ok');
  assert.equal(judgeFix(500, 15, 500), 'ok'); // right on the edge counts
  assert.equal(judgeFix(520, 15, 500), 'far');
  assert.equal(judgeFix(1400, 20, 500), 'far');
  assert.equal(judgeFix(300, 350, 500), 'weak'); // too rough to say
  assert.equal(judgeFix(800, 350, 500), 'weak'); // could be 450 m (inside) or 1.1 km
  assert.equal(judgeFix(2000, 350, 500), 'far'); // even the nearest possible point is outside
});

test('order tracker: newest order not yet handed over', () => {
  const o = (token: number, status: string) => ({ id: String(token), token, type: 'pickup' as const, status, total: 60, createdAt: 0 });
  assert.equal(activeOrder([o(23, 'completed'), o(22, 'preparing'), o(21, 'new')])?.token, 22);
  assert.equal(activeOrder([o(23, 'completed'), o(22, 'cancelled'), o(21, 'delivered')]), null);
  assert.deepEqual(trackerText(o(22, 'preparing')), { title: 'Order #22', stage: 'Being prepared', ready: false });
  assert.deepEqual(trackerText(o(22, 'out_for_delivery')), { title: 'Order #22', stage: 'On the way to you', ready: false });
  assert.deepEqual(trackerText(o(22, 'ready')), { title: 'Order #22', stage: 'READY — collect at the counter', ready: true });
});

test('closed strip on the menu', () => {
  assert.equal(closedText({ closed: null, openTime: '08:00' }), null);
  assert.equal(closedText({ closed: 'hours', openTime: '08:00' }), "We're closed — ordering opens at 8:00 AM");
  assert.match(closedText({ closed: 'off_day', openTime: '08:00' })!, /tomorrow at 8:00 AM/);
  assert.match(closedText({ closed: 'paused', openTime: '08:00' })!, /not taking orders/);
});

test('order button says what is missing, in screen order', () => {
  const ready: CheckoutState = {
    items: 2,
    soldOut: false,
    closed: null,
    type: 'pickup',
    deliveryClosed: null,
    belowMinimum: 0,
    location: 'not_tried',
    name: 'Asha',
    phone: '98765 43210',
    building: '',
    flat: '',
    offerPending: false,
    payingOnline: false,
    paymentReady: false,
  };
  const why = (c: Partial<CheckoutState>) => checkoutProblem({ ...ready, ...c });
  assert.equal(why({}), null);
  assert.equal(why({ items: 0 }), 'Your cart is empty');
  assert.equal(why({ closed: "We're closed — ordering opens at 8:00 AM" }), "We're closed — ordering opens at 8:00 AM");
  assert.equal(why({ type: null }), 'Choose pickup or delivery');
  assert.equal(why({ type: 'delivery', belowMinimum: 49 }), 'Add ₹49 more for delivery');
  assert.equal(why({ type: 'delivery' }), 'Tap “Use my current location”');
  assert.equal(why({ type: 'delivery', location: 'finding' }), 'Finding your location…');
  assert.equal(why({ type: 'delivery', location: 'outside' }), "You're outside our delivery area");
  const pg = { type: 'delivery' as const, location: 'inside' as const, building: 'Sunrise PG' };
  assert.equal(why({ ...pg, flat: '' }), 'Add your flat or room number');
  assert.equal(why({ ...pg, flat: '204' }), null);
  // Location blocked or not exact: the order can still go, marked "not verified" for the counter.
  assert.equal(why({ ...pg, flat: '204', location: 'unchecked' }), null);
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
