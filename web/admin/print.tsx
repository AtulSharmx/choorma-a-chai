import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

// Slips print through the browser's print flow, sized for 80 mm thermal paper (Epson TM-T82).
// With Chrome started with --kiosk-printing there is no print dialog.
// A browser cannot tell whether the printer is connected, so we never claim it is.

export type DeliveryInfo = {
  phone: string;
  building: string;
  flat: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
  distanceM: number | null; // null = location not verified
  accuracyM?: number | null; // ± metres of the customer's GPS reading
  delivered: number;
  failed: number;
};

export type SlipOrder = {
  token: number;
  type: string;
  name: string;
  note: string;
  createdAt: number;
  lines: { name: string; size: string | null; qty: number; free?: boolean }[]; // free: the Kulhad Club chai
  total?: number;
  paymentMethod?: string | null;
  delivery?: DeliveryInfo | null;
};

export const formatPhone = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

/** '320 m, GPS ±15 m' */
export const locationText = (d: Pick<DeliveryInfo, 'distanceM' | 'accuracyM'>) =>
  `${d.distanceM} m${d.accuracyM != null ? `, GPS ±${d.accuracyM} m` : ''}`;

/** Kitchen slip, plus the delivery person's slip for delivery orders. */
export const slipsFor = (o: SlipOrder) => (
  <>
    <Kot order={o} />
    {o.delivery && <DeliverySlip order={o} d={o.delivery} />}
  </>
);

let root: Root | null = null;

export function printSlips(slips: ReactNode) {
  let el = document.getElementById('print-slips');
  if (!el) {
    el = document.createElement('div');
    el.id = 'print-slips';
    document.body.append(el);
    root = createRoot(el);
  }
  flushSync(() => root!.render(slips));
  // Print only the slips (other pages, like the QR card, print normally).
  document.body.classList.add('print-slips');
  addEventListener('afterprint', () => document.body.classList.remove('print-slips'), { once: true });
  window.print();
}

const time = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

/** Kitchen slip: no prices, no logo. */
export function Kot({ order, test }: { order: SlipOrder; test?: boolean }) {
  return (
    <section className="slip-print">
      <p className="sp-head">{test ? 'TEST PRINT' : 'KITCHEN ORDER'}</p>
      <p className="sp-token">#{order.token}</p>
      <p className="sp-type">{order.type.toUpperCase()}</p>
      <p>{time(order.createdAt)}</p>
      <ul className="sp-items">
        {order.lines.map((l, i) => (
          <li key={i}>
            <span>
              {l.name}
              {l.size && ` ${l.size}`}
              {l.free && ' FREE'}
            </span>
            <b>×{l.qty}</b>
          </li>
        ))}
      </ul>
      {order.note && <p className="sp-note">NOTE: {order.note}</p>}
      <p>{order.name}</p>
    </section>
  );
}

/** For the delivery person: where to go and how much to collect. */
function DeliverySlip({ order, d }: { order: SlipOrder; d: DeliveryInfo }) {
  return (
    <section className="slip-print">
      <p className="sp-head">DELIVERY</p>
      <p className="sp-token">#{order.token}</p>
      <p>{time(order.createdAt)}</p>
      <div className="sp-address">
        <p>{order.name}</p>
        <p>Ph: {formatPhone(d.phone)}</p>
        <p>
          {d.building}, {d.flat}
        </p>
        {d.landmark && <p>Landmark: {d.landmark}</p>}
        <p>Location: {d.distanceM == null ? 'NOT VERIFIED - call first' : `checked (${locationText(d)})`}</p>
      </div>
      <ul className="sp-items">
        {order.lines.map((l, i) => (
          <li key={i}>
            <span>
              {l.name}
              {l.size && ` ${l.size}`}
              {l.free && ' FREE'}
            </span>
            <b>×{l.qty}</b>
          </li>
        ))}
      </ul>
      <p className="sp-collect">
        {order.paymentMethod ? `PAID (${order.paymentMethod.toUpperCase()}) — collect nothing` : `COLLECT ₹${order.total} (COD)`}
      </p>
    </section>
  );
}

export const TEST_ORDER: SlipOrder = {
  token: 0,
  type: 'pickup',
  name: 'Test print — paper and size check',
  note: 'less sugar',
  createdAt: Date.now(),
  lines: [
    { name: 'Elaichi Chai', size: 'M', qty: 2 },
    { name: 'Paneer Taka Tak Sandwich', size: null, qty: 1 },
  ],
};
