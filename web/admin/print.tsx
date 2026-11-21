import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

// Slips print through the browser's print flow, sized for 80 mm thermal paper (Epson TM-T82).
// With Chrome started with --kiosk-printing there is no print dialog.
// A browser cannot tell whether the printer is connected, so we never claim it is.

export type SlipOrder = {
  token: number;
  type: string; // 'table'; old rows: 'pickup' / 'delivery'
  table: number | null; // null for old rows
  name: string;
  note: string;
  createdAt: number;
  lines: { name: string; size: string | null; qty: number; free?: boolean }[]; // free: the Kulhad Club chai
};

export const formatPhone = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;

/** 'TABLE 3'; old rows without a table show their old type: 'PICKUP'. */
export const placeText = (o: Pick<SlipOrder, 'type' | 'table'>) => (o.table ? `TABLE ${o.table}` : o.type.toUpperCase());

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
      <p className="sp-where">
        <span className="sp-token">#{order.token}</span>
        <span className="sp-type">{placeText(order)}</span>
      </p>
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

export const TEST_ORDER: SlipOrder = {
  token: 0,
  type: 'table',
  table: 3,
  name: 'Test print — paper and size check',
  note: 'less sugar',
  createdAt: Date.now(),
  lines: [
    { name: 'Elaichi Chai', size: 'M', qty: 2 },
    { name: 'Paneer Taka Tak Sandwich', size: null, qty: 1 },
  ],
};
