// Razorpay Checkout, UPI only. The checkout script and the Razorpay order are both made ready while the
// customer fills in the form, so the "Pay with UPI" tap opens Razorpay straight away — still inside the
// tap. (Opening it after waiting on the network is what made Chrome say "Pop-up blocked".)

import { normalizePhone } from '../server/phone.ts';

export type PayStart = { keyId: string; orderId: string; amount: number; name: string };
export type PaySuccess = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

type RazorpayCtor = new (o: object) => { open(): void };
const razorpayCtor = () => (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;

let script: Promise<void> | undefined;
export const loadCheckout = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    if (razorpayCtor()) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => {
      script = undefined;
      reject(new Error('UPI payment could not load. Check your internet, or pay at the counter.'));
    };
    document.head.append(s);
  }));

/** Opens Razorpay right now (call it directly from the tap). The checkout script must already be loaded. */
export function openCheckout(
  start: PayStart,
  customer: { name: string; phone: string },
  on: { paid: (p: PaySuccess) => void; closed: () => void },
) {
  const Razorpay = razorpayCtor()!;
  new Razorpay({
    key: start.keyId,
    order_id: start.orderId,
    amount: start.amount,
    currency: 'INR',
    name: start.name,
    description: 'Your order',
    prefill: { name: customer.name, contact: `+91${normalizePhone(customer.phone)}` },
    theme: { color: '#2A1E17' },
    // UPI only: no cards, net banking or wallets.
    config: {
      display: {
        blocks: { upi: { name: 'Pay with UPI', instruments: [{ method: 'upi' }] } },
        sequence: ['block.upi'],
        preferences: { show_default_blocks: false },
      },
    },
    handler: on.paid,
    modal: { ondismiss: on.closed },
  }).open();
}
