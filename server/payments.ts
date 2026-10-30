import { createHmac, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';
import type { DB } from './db.ts';
import { getSettings } from './settings.ts';

// Razorpay online payment. Keys only from the environment (.env locally); test keys start with rzp_test_.
// Going live = put the live keys in the environment. No code changes.

const keys = () => {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = process.env;
  return keyId && keySecret ? { keyId, keySecret } : null;
};

/** For the admin: are keys set, and are they test keys (yellow "Test mode" bar)? */
export const paymentsInfo = () => ({ configured: !!keys(), testMode: !!keys()?.keyId.startsWith('rzp_test_') });

/** Customers see "Pay online" only when the owner switched it on and keys are set. */
export const onlinePaymentOn = (db: DB) => !!keys() && getSettings(db).onlinePayment;

export const publicKeyId = () => keys()?.keyId ?? null;

/** Tests swap `createOrder` out; the real one asks Razorpay for an order to pay against. */
export const razorpay = {
  async createOrder(amountPaise: number, receipt: string) {
    const k = keys()!;
    const order = await new Razorpay({ key_id: k.keyId, key_secret: k.keySecret }).orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt,
    });
    return { id: order.id, amount: Number(order.amount) };
  },
};

const hmac = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
const sameHex = (a: string, b: unknown) =>
  typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Checkout's success callback: Razorpay signs "order_id|payment_id" with our key secret. */
export function validPayment(orderId: unknown, paymentId: unknown, signature: unknown) {
  const k = keys();
  return !!k && typeof orderId === 'string' && typeof paymentId === 'string' && sameHex(hmac(k.keySecret, `${orderId}|${paymentId}`), signature);
}

/** Webhook: Razorpay signs the raw body with the webhook secret. */
export function validWebhook(rawBody: Buffer, signature: unknown) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  return !!secret && sameHex(hmac(secret, rawBody), signature);
}
