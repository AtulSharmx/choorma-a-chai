import { judgeFix } from '../../server/geo.ts';
import { normalizePhone } from '../../server/phone.ts';
import { to12h } from '../../server/time.ts';
import type { MenuItem } from '../../server/pricing.ts';
import type { Me, OrderType, Status } from './cart.ts';

// Plain rules behind the customer screens (no browser needed, so they are unit-tested).
export { judgeFix }; // shared with the server, which checks the location again

/** Links from the website: /menu?item=12 opens that item's sheet, /menu?category=Mojito jumps to that section. Anything unknown is ignored. */
export function menuLink(search: string, menu: MenuItem[]) {
  const q = new URLSearchParams(search);
  return {
    item: menu.find((i) => String(i.id) === q.get('item')) ?? null,
    category: menu.find((i) => i.category === q.get('category'))?.category ?? null,
  };
}

/** Still on its way to the customer (not collected, delivered or cancelled). */
export const isLive = (status: string) => ['new', 'preparing', 'ready', 'out_for_delivery'].includes(status);

/** Newest order of this phone that hasn't been handed over yet (orders arrive newest first). */
export const activeOrder = (orders: Me['orders']) => orders.find((o) => isLive(o.status)) ?? null;

const TRACKER_STAGE: Record<string, string> = {
  new: 'Received · starting soon',
  preparing: 'Being prepared',
  ready: 'READY — collect at the counter',
  out_for_delivery: 'On the way to you',
};

/** Words on the order tracker card at the bottom of the menu. Ready is the moment to walk to the counter. */
export function trackerText(o: { token: number; status: string }) {
  return { title: `Order #${o.token}`, stage: TRACKER_STAGE[o.status] ?? '', ready: o.status === 'ready' };
}

/** The strip on the menu when ordering is closed; null when open. */
export function closedText(s: Pick<Status, 'closed' | 'openTime'>): string | null {
  if (s.closed === 'hours') return `We're closed — ordering opens at ${to12h(s.openTime)}`;
  if (s.closed === 'off_day') return `We're closed today — ordering opens tomorrow at ${to12h(s.openTime)}`;
  if (s.closed === 'paused') return "We're not taking orders right now — please check back soon";
  return null;
}

export type CheckoutState = {
  items: number;
  soldOut: boolean;
  closed: string | null;
  type: OrderType | null; // null = the customer hasn't chosen pickup or delivery yet
  deliveryClosed: string | null;
  belowMinimum: number; // ₹ short of the delivery minimum
  // Delivery location check. 'unchecked' also covers a blocked / inexact location: the order goes as "not verified".
  location: 'not_tried' | 'finding' | 'outside' | 'inside' | 'unchecked';
  name: string;
  phone: string;
  building: string;
  flat: string;
  offerPending: boolean;
  payingOnline: boolean;
  paymentReady: boolean;
};

/** Why the order button is disabled — the first thing to fix, top to bottom — or null when ready. */
export function checkoutProblem(c: CheckoutState): string | null {
  if (!c.items) return 'Your cart is empty';
  if (c.closed) return c.closed;
  if (!c.type) return 'Choose pickup or delivery';
  if (c.type === 'delivery') {
    if (c.deliveryClosed) return c.deliveryClosed;
    if (c.belowMinimum > 0) return `Add ₹${c.belowMinimum} more for delivery`;
    if (c.location === 'not_tried') return 'Tap “Use my current location”';
    if (c.location === 'finding') return 'Finding your location…';
    if (c.location === 'outside') return "You're outside our delivery area";
  }
  if (c.soldOut) return 'Remove the sold-out item';
  if (!c.name.trim()) return 'Add your name';
  if (!c.phone.trim()) return 'Add your phone number';
  if (!normalizePhone(c.phone)) return 'Check your phone number (10 digits)';
  if (c.type === 'delivery' && !c.building.trim()) return 'Add your building or PG name';
  if (c.type === 'delivery' && !c.flat.trim()) return 'Add your flat or room number';
  if (c.offerPending) return 'Checking your offer…';
  if (c.payingOnline && !c.paymentReady) return 'Getting UPI ready…';
  return null;
}
