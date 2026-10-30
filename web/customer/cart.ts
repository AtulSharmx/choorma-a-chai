import { unitPrice, type CartLine, type MenuItem, type Size } from '../../server/pricing.ts';

export type Status = {
  closedReason: string | null;
  closed: 'paused' | 'off_day' | 'hours' | null; // why ordering is closed
  acceptingOrders?: boolean;
  deliveryClosedReason: string | null;
  openTime: string;
  closeTime: string;
  lastOrderTime: string;
  cafe: { name: string; phone: string; address: string };
  offerBanner: string;
  onlinePayment: boolean;
  delivery: { minOrder: number; freeAbove: number; fee: number; radiusM: number; cafe: { lat: number; lng: number } };
  rewardChai: { name: string; price: number | null } | null; // Kulhad Club: the free Large chai
};
export type OrderType = 'pickup' | 'delivery';

/** This phone's own customer info (see server/customers.ts). Stamps etc. only once `verified`. */
export type Me = {
  known: boolean;
  verified?: boolean;
  name?: string;
  phone?: string;
  phoneLast4?: string; // of the number this phone ordered with
  stamps?: number;
  freeChai?: boolean;
  birthday?: { day: number; month: number } | null;
  askBirthday?: boolean;
  birthdayOffer?: { amount: number; minOrder: number } | null;
  orders: { id: string; token: number; type: OrderType; status: string; total: number; createdAt: number }[];
};

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export type LastOrder = { id: string; token: number; at: number };

export const SIZE_NAMES: Record<Size, string> = { S: 'Small', M: 'Medium', L: 'Large' };
export const MAX_QTY = 20;

export const priceLabel = (i: MenuItem) => (i.price !== null ? `₹${i.price}` : `₹${i.price_s} – ₹${i.price_l}`);

/** Drops lines whose item left the menu or whose size no longer fits (old cart from storage). */
export function validLines(cart: CartLine[], menu: MenuItem[]) {
  return cart.filter((l) => {
    const item = menu.find((i) => i.id === l.itemId);
    try {
      return item && unitPrice(item, l.size) >= 0 && l.qty >= 1;
    } catch {
      return false;
    }
  });
}

export function addLine(cart: CartLine[], line: CartLine): CartLine[] {
  const same = cart.find((l) => l.itemId === line.itemId && l.size === line.size);
  if (!same) return [...cart, line];
  return cart.map((l) => (l === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l));
}

export const itemCount = (cart: CartLine[]) => cart.reduce((n, l) => n + l.qty, 0);

/** For display only; the server prices the real order. */
export const cartTotal = (cart: CartLine[], menu: MenuItem[]) =>
  cart.reduce((sum, l) => sum + unitPrice(menu.find((i) => i.id === l.itemId)!, l.size) * l.qty, 0);
