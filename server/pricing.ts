import type { Settings } from './settings.ts';
import type { OrderType } from './time.ts';

// The server always prices orders from its own menu; the client never sends prices.

export type Size = 'S' | 'M' | 'L';
export type MenuItem = {
  id: number;
  category: string;
  name: string;
  description: string;
  price: number | null;
  price_s: number | null;
  price_m: number | null;
  price_l: number | null;
  diet: string | null;
  photo: string | null;
  sold_out: number;
};
export type Coupon = {
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  min_order: number;
  expires_on: string | null; // last valid business day, 'YYYY-MM-DD'
  active: number;
};
export type CartLine = { itemId: number; size?: Size; qty: number };
// Only one discount per order. free_chai = the Kulhad Club reward (the server picks the chai).
export type Discount = { kind: 'coupon'; code: string } | { kind: 'birthday' } | { kind: 'free_chai' };
export type Customer = { freeChai: boolean; birthday: { day: number; month: number } | null };

export class PriceError extends Error {}

/** Kulhad Club: this many kulhads (stamps) = one free Large chai. */
export const KULHADS_FOR_REWARD = 7;

/**
 * The Kulhad Club reward: one Large of the owner's chosen chai (Elaichi Chai unless changed in Settings).
 * The customer never picks a flavour; if that chai is sold out, the next chai on the menu is used.
 */
export function rewardChai(menu: Map<number, MenuItem>, settings: Pick<Settings, 'rewardItemId'>): MenuItem | null {
  const chais = [...menu.values()].filter((i) => i.price_l !== null);
  const chosen = chais.find((i) => i.id === settings.rewardItemId) ?? chais.find((i) => i.name === 'Elaichi Chai') ?? chais[0];
  return chosen && !chosen.sold_out ? chosen : (chais.find((i) => !i.sold_out) ?? null);
}

const MAX_QTY = 20;
const MAX_LINES = 30;
const BIRTHDAY_DAYS_BEFORE = 3;
const BIRTHDAY_DAYS_AFTER = 3;
const DAY_MS = 86_400_000;

export function unitPrice(item: MenuItem, size: Size | undefined): number {
  const sized = item.price === null;
  if (sized !== (size !== undefined)) throw new PriceError(`Please choose a valid size for ${item.name}.`);
  const price = sized ? { S: item.price_s, M: item.price_m, L: item.price_l }[size!] : item.price;
  if (price == null) throw new PriceError(`Please choose a valid size for ${item.name}.`);
  return price;
}

/** Is the business day within 3 days before → 3 days after the birthday (works across New Year)? */
export function inBirthdayWindow(day: string, b: { day: number; month: number }): boolean {
  const today = Date.parse(day);
  const year = Number(day.slice(0, 4));
  return [year - 1, year, year + 1].some((y) => {
    const birthday = Date.UTC(y, b.month - 1, b.day);
    return today >= birthday - BIRTHDAY_DAYS_BEFORE * DAY_MS && today <= birthday + BIRTHDAY_DAYS_AFTER * DAY_MS;
  });
}

export function priceOrder(o: {
  lines: CartLine[];
  type: OrderType;
  discount?: Discount;
  coupon?: Coupon; // looked up by the caller from discount.code
  customer: Customer;
  menu: Map<number, MenuItem>;
  settings: Settings;
  day: string; // business day
}) {
  // The free chai may be ordered on its own (a ₹0 pickup order).
  if (o.lines.length === 0 && o.discount?.kind !== 'free_chai') throw new PriceError('Your cart is empty.');
  if (o.lines.length > MAX_LINES) throw new PriceError('Too many items in one order.');

  const lines = o.lines.map(({ itemId, size, qty }) => {
    const item = o.menu.get(itemId);
    if (!item) throw new PriceError('An item in your cart is no longer on the menu.');
    if (item.sold_out) throw new PriceError(`${item.name} is sold out.`);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY)
      throw new PriceError(`Quantity for ${item.name} must be 1 to ${MAX_QTY}.`);
    return { itemId, name: item.name, size: size ?? null, qty, unitPrice: unitPrice(item, size) };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);

  // All minimums and the free-delivery limit use the subtotal BEFORE any discount (owner's choice).
  let discount = 0;
  const d = o.discount;
  if (d?.kind === 'coupon') {
    const c = o.coupon;
    if (!c || !c.active) throw new PriceError('This coupon code is not valid.');
    if (c.expires_on && o.day > c.expires_on) throw new PriceError('This coupon has expired.');
    if (subtotal < c.min_order) throw new PriceError(`This coupon needs an order of ₹${c.min_order} or more.`);
    discount = c.kind === 'flat' ? c.value : Math.round((subtotal * c.value) / 100);
  } else if (d?.kind === 'birthday') {
    if (!o.customer.birthday || !inBirthdayWindow(o.day, o.customer.birthday))
      throw new PriceError('The birthday offer is not active right now.');
    if (subtotal < o.settings.birthdayMinOrder)
      throw new PriceError(`The birthday offer needs an order of ₹${o.settings.birthdayMinOrder} or more.`);
    discount = o.settings.birthdayDiscount;
  } else if (d?.kind === 'free_chai') {
    if (!o.customer.freeChai) throw new PriceError(`Your free chai unlocks after ${KULHADS_FOR_REWARD} kulhads.`);
    const chai = rewardChai(o.menu, o.settings);
    if (!chai) throw new PriceError("Chai is sold out right now, so the free chai can't be added.");
    lines.push({ itemId: chai.id, name: chai.name, size: 'L', qty: 1, unitPrice: 0 });
  }
  discount = Math.min(discount, subtotal);

  let deliveryFee = 0;
  if (o.type === 'delivery') {
    if (subtotal < o.settings.deliveryMinOrder)
      throw new PriceError(`Minimum order for delivery is ₹${o.settings.deliveryMinOrder}.`);
    if (subtotal < o.settings.freeDeliveryAbove) deliveryFee = o.settings.deliveryFee;
  }

  return { lines, subtotal, discount, deliveryFee, total: subtotal - discount + deliveryFee };
}
