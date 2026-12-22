import { unitPrice, type CartLine, type MenuItem, type Size } from '../../server/pricing.ts';

export type Status = {
  closedReason: string | null;
  closed: 'paused' | 'off_day' | 'hours' | null; // why ordering is closed
  acceptingOrders?: boolean;
  opens: string; // "at 8:00 AM", "tomorrow at 8:00 AM"
  openTime: string;
  closeTime: string;
  lastOrderTime: string;
  cafe: { name: string; phone: string; address: string };
  offerBanner: string;
  onlinePayment: boolean; // "Pay with UPI": Razorpay keys are set
  tableCount: number; // tables 1…N
  rewardChai: { name: string; price: number | null } | null; // Kulhad Club: the free Large chai
};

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
  orders: { id: string; token: number; table: number | null; status: string; total: number; createdAt: number }[]; // table: null for old rows
};

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export type LastOrder = { id: string; token: number; at: number };

export const SIZE_NAMES: Record<Size, string> = { S: 'Small', M: 'Medium', L: 'Large' };
export const MAX_QTY = 20;

export const priceLabel = (i: MenuItem) => (i.price !== null ? `₹${i.price}` : `₹${i.price_s} – ₹${i.price_l}`);

/** Drops lines whose item left the menu or whose size no longer fits (old cart from storage). */
export function validLines(cart: CartLine[], menu: MenuItem[]) {
  return cart.filter((l) => {
    try {
      const item = menu.find((i) => i.id === l.itemId);
      return item && unitPrice(item, l.size) >= 0 && Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= MAX_QTY;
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

/** The cart after these lines were ordered: what was added since stays. */
export const withoutLines = (cart: CartLine[], ordered: CartLine[]) =>
  cart
    .map((l) => ({ ...l, qty: l.qty - (ordered.find((o) => o.itemId === l.itemId && o.size === l.size)?.qty ?? 0) }))
    .filter((l) => l.qty > 0);

/** How many more of this item (and size) still fit in the order. */
export const roomFor = (cart: CartLine[], itemId: number, size?: Size) =>
  MAX_QTY - (cart.find((l) => l.itemId === itemId && l.size === size)?.qty ?? 0);

export const itemCount = (cart: CartLine[]) => cart.reduce((n, l) => n + l.qty, 0);

/** For display only; the server prices the real order. */
export const cartTotal = (cart: CartLine[], menu: MenuItem[]) =>
  cart.reduce((sum, l) => sum + unitPrice(menu.find((i) => i.id === l.itemId)!, l.size) * l.qty, 0);
