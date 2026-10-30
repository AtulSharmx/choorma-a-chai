import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { openDb, menuItems } from './db.ts';
import { inBirthdayWindow, priceOrder, PriceError, rewardChai, type CartLine, type Coupon } from './pricing.ts';
import { DEFAULT_SETTINGS } from './settings.ts';

const menu = new Map(menuItems(openDb(':memory:')).map((i) => [i.id, i]));
const id = (name: string) => [...menu.values()].find((i) => i.name === name)!.id;
const base = {
  type: 'pickup' as const,
  menu,
  settings: DEFAULT_SETTINGS,
  customer: { freeChai: false, birthday: null },
  day: '2026-10-29',
};
const quote = (lines: CartLine[], extra: Partial<Parameters<typeof priceOrder>[0]> = {}) =>
  priceOrder({ ...base, lines, ...extra });
const fails = (fn: () => unknown, msg: RegExp) => assert.throws(fn, (e) => e instanceof PriceError && msg.test(e.message));
const coupon = (c: Partial<Coupon>): Coupon => ({ code: 'X', kind: 'flat', value: 20, min_order: 0, expires_on: null, active: 1, ...c });

test('seeded menu matches the printed menu', () => {
  assert.equal(menu.size, 55);
  const kesar = menu.get(id('Kesar Chai'))!;
  assert.deepEqual([kesar.price_s, kesar.price_m, kesar.price_l], [30, 40, 50]);
  assert.equal(menu.get(id('Nutella Cold Coffee'))!.price, 99);
});

test('every seeded item has a stock photo that exists', () => {
  for (const i of menu.values()) assert.ok(i.photo && existsSync(`public${i.photo}`), i.name);
});

test('chai sizes and quantities', () => {
  const q = quote([{ itemId: id('Elaichi Chai'), size: 'M', qty: 2 }, { itemId: id('Kesar Chai'), size: 'L', qty: 1 }]);
  assert.equal(q.subtotal, 30 * 2 + 50);
  assert.equal(q.total, 110);
  assert.deepEqual(q.lines[0], { itemId: id('Elaichi Chai'), name: 'Elaichi Chai', size: 'M', qty: 2, unitPrice: 30 });
});

test('bad carts are rejected', () => {
  fails(() => quote([]), /empty/);
  fails(() => quote([{ itemId: 9999, qty: 1 }]), /no longer on the menu/);
  fails(() => quote([{ itemId: id('Rose Chai'), qty: 1 }]), /size/); // chai needs a size
  fails(() => quote([{ itemId: id('Oreo Shake'), size: 'M', qty: 1 }]), /size/); // shake has no sizes
  fails(() => quote([{ itemId: id('Rose Chai'), size: 'XL' as 'L', qty: 1 }]), /size/);
  for (const qty of [0, -1, 1.5, 21]) fails(() => quote([{ itemId: id('Oreo Shake'), qty }]), /Quantity/);
  const soldOut = new Map(menu);
  soldOut.set(id('Oreo Shake'), { ...menu.get(id('Oreo Shake'))!, sold_out: 1 });
  fails(() => quote([{ itemId: id('Oreo Shake'), qty: 1 }], { menu: soldOut }), /sold out/);
});

test('delivery minimum, fee and free delivery', () => {
  const delivery = { type: 'delivery' as const };
  fails(() => quote([{ itemId: id('Classic Cold Coffee'), qty: 1 }], delivery), /Minimum order for delivery is ₹79/); // ₹59
  const at79 = quote([{ itemId: id('Tandoori Burger'), qty: 1 }], delivery);
  assert.deepEqual([at79.subtotal, at79.deliveryFee, at79.total], [79, 20, 99]);
  const at148 = quote([{ itemId: id('Tandoori Burger'), qty: 1 }, { itemId: id('Classic Mojito'), qty: 1 }], delivery);
  assert.deepEqual([at148.subtotal, at148.deliveryFee], [148, 20]);
  const at149 = quote([{ itemId: id('Dry Fruit Choorma'), qty: 1 }, { itemId: id('Tandoori Burger'), qty: 1 }], delivery);
  assert.deepEqual([at149.subtotal, at149.deliveryFee, at149.total], [149, 0, 149]);
  assert.equal(quote([{ itemId: id('Tandoori Burger'), qty: 1 }]).deliveryFee, 0); // pickup never pays a fee
});

test('coupons: flat, percent, minimum, expiry, inactive', () => {
  const cart = [{ itemId: id('Mix Sauce Pasta'), qty: 1 }, { itemId: id('Paan Chai'), size: 'S' as const, qty: 1 }]; // ₹154
  const use = (c: Partial<Coupon>) => quote(cart, { discount: { kind: 'coupon', code: 'X' }, coupon: coupon(c) });
  assert.deepEqual([use({ value: 30 }).discount, use({ value: 30 }).total], [30, 124]);
  assert.equal(use({ kind: 'percent', value: 10 }).discount, 15); // 15.4 → 15
  assert.equal(use({ kind: 'percent', value: 25 }).discount, 39); // 38.5 → 39
  assert.equal(use({ value: 500 }).total, 0); // never below zero
  assert.equal(use({ min_order: 154 }).discount, 20);
  fails(() => use({ min_order: 155 }), /₹155 or more/);
  assert.equal(use({ expires_on: '2026-10-29' }).discount, 20); // last valid day
  fails(() => use({ expires_on: '2026-10-28' }), /expired/);
  fails(() => use({ active: 0 }), /not valid/);
  fails(() => quote(cart, { discount: { kind: 'coupon', code: 'NOPE' } }), /not valid/);
});

test('free delivery and minimums use the subtotal before discount', () => {
  // ₹160 of items, ₹20 coupon → still free delivery (owner's choice).
  const cart = [{ itemId: id('Elaichi Chai'), size: 'S' as const, qty: 8 }];
  const q = quote(cart, { type: 'delivery', discount: { kind: 'coupon', code: 'X' }, coupon: coupon({ value: 20 }) });
  assert.deepEqual([q.subtotal, q.discount, q.deliveryFee, q.total], [160, 20, 0, 140]);
});

test('birthday offer: ₹50 off ₹149+, 3 days either side', () => {
  const cart = [{ itemId: id('Dry Fruit Choorma'), qty: 1 }, { itemId: id('Tandoori Burger'), qty: 1 }]; // ₹149
  const bday = (day: number, month: number, d = '2026-10-29') =>
    quote(cart, { discount: { kind: 'birthday' }, customer: { freeChai: false, birthday: { day, month } }, day: d });
  assert.equal(bday(1, 11).total, 99); // birthday in 3 days
  assert.equal(bday(26, 10).total, 99); // 3 days ago
  fails(() => bday(2, 11), /not active/);
  fails(() => bday(25, 10), /not active/);
  fails(() => quote(cart.slice(1), { discount: { kind: 'birthday' }, customer: { freeChai: false, birthday: { day: 29, month: 10 } } }), /₹149 or more/);
  fails(() => quote(cart, { discount: { kind: 'birthday' } }), /not active/); // no birthday saved
  assert.ok(inBirthdayWindow('2027-01-02', { day: 30, month: 12 })); // across New Year
  assert.ok(inBirthdayWindow('2026-12-29', { day: 1, month: 1 }));
  assert.ok(!inBirthdayWindow('2027-01-03', { day: 30, month: 12 }));
});

test('Kulhad Club reward: a Large chai at ₹0, no flavour to pick, can be the whole order', () => {
  const cart = [{ itemId: id('Plain Maggie'), qty: 1 }];
  const card = { freeChai: true, birthday: null };
  const free = { kind: 'free_chai' } as const;
  const q = quote(cart, { discount: free, customer: card });
  assert.equal(q.total, 49);
  assert.deepEqual(q.lines[1], { itemId: id('Elaichi Chai'), name: 'Elaichi Chai', size: 'L', qty: 1, unitPrice: 0 });
  const alone = quote([], { discount: free, customer: card });
  assert.deepEqual([alone.lines.length, alone.total], [1, 0]); // a ₹0 pickup order
  fails(() => quote([], {}), /cart is empty/);
  fails(() => quote(cart, { discount: free }), /unlocks after 7 kulhads/);
  fails(() => quote([], { discount: free, customer: card, type: 'delivery' }), /Minimum order for delivery/);
});

test("reward chai: the owner's choice; another chai if it's sold out", () => {
  const pick = (rewardItemId: number | null, soldOut: string[] = []) => {
    const m = new Map([...menu].map(([k, i]) => [k, { ...i, sold_out: soldOut.includes(i.name) ? 1 : 0 }]));
    return rewardChai(m, { rewardItemId })?.name;
  };
  assert.equal(pick(null), 'Elaichi Chai');
  assert.equal(pick(id('Kesar Chai')), 'Kesar Chai');
  assert.equal(pick(id('Oreo Shake')), 'Elaichi Chai'); // not a chai: back to Elaichi
  assert.equal(pick(null, ['Elaichi Chai']), 'Adrak Chai');
  const chais = ['Elaichi Chai', 'Adrak Chai', 'Chocolate Chai', 'Rose Chai', 'Paan Chai', 'Kesar Chai'];
  assert.equal(pick(null, chais), undefined);
});
