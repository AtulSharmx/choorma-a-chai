import { normalizePhone } from '../../server/phone.ts';
import type { MenuItem } from '../../server/pricing.ts';
import type { Me, Status } from './cart.ts';

// Plain rules behind the customer screens (no browser needed, so they are unit-tested).

/** Links from the website: /menu?item=12 opens that item's sheet, /menu?category=Mojito jumps to that section. Anything unknown is ignored. */
export function menuLink(search: string, menu: MenuItem[]) {
  const q = new URLSearchParams(search);
  return {
    item: menu.find((i) => String(i.id) === q.get('item')) ?? null,
    category: menu.find((i) => i.category === q.get('category'))?.category ?? null,
  };
}

/** A table's QR opens /menu?table=N. Only a plain whole number from 1 counts. */
export function tableFrom(search: string): number | null {
  const t = new URLSearchParams(search).get('table') ?? '';
  return /^[1-9]\d{0,1}$/.test(t) ? Number(t) : null;
}

/** The remembered table, if the cafe still has it (the owner may have set fewer tables since). */
export const validTable = (t: number | null, tableCount: number): number | null =>
  t !== null && Number.isInteger(t) && t >= 1 && t <= tableCount ? t : null;

/** Still on its way to the table (not served or cancelled). */
export const isLive = (status: string) => ['new', 'preparing', 'ready'].includes(status);

/** Newest order of this phone that hasn't been served yet (orders arrive newest first). */
export const activeOrder = (orders: Me['orders']) => orders.find((o) => isLive(o.status)) ?? null;

const TRACKER_STAGE: Record<string, string> = {
  new: 'Received · starting soon',
  preparing: 'Being prepared',
  ready: 'Coming to your table',
};

/** Words on the order tracker card at the bottom of the menu. */
export function trackerText(o: { token: number; status: string }) {
  return { title: `Order #${o.token}`, stage: TRACKER_STAGE[o.status] ?? '', ready: o.status === 'ready' };
}

/** Menu and checkout, when they were opened without a table's QR. */
export const SCAN_TEXT = 'To order, scan the QR code on your table.';

/** The strip on the menu when ordering is closed; null when open. */
export function closedText(s: Pick<Status, 'closed' | 'opens'>): string | null {
  if (s.closed === 'hours') return `We're closed — ordering opens ${s.opens}`;
  if (s.closed === 'off_day') return `We're closed today — ordering opens ${s.opens}`;
  if (s.closed === 'paused') return "We're not taking orders right now — please check back soon";
  return null;
}

export type CheckoutState = {
  items: number;
  soldOut: boolean;
  closed: string | null;
  table: number | null; // null = no table QR scanned
  name: string;
  phone: string;
  offerPending: boolean;
  payingOnline: boolean;
  paymentReady: boolean;
};

/** Why the order button is disabled — the first thing to fix, top to bottom — or null when ready. */
export function checkoutProblem(c: CheckoutState): string | null {
  if (!c.items) return 'Your cart is empty';
  if (c.closed) return c.closed;
  if (!c.table) return 'Scan the QR code on your table';
  if (c.soldOut) return 'Remove the sold-out item';
  if (!c.name.trim()) return 'Add your name';
  if (!c.phone.trim()) return 'Add your phone number';
  if (!normalizePhone(c.phone)) return 'Check your phone number (10 digits)';
  if (c.offerPending) return 'Checking your offer…';
  if (c.payingOnline && !c.paymentReady) return 'Getting UPI ready…';
  return null;
}
