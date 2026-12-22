import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { businessDay } from '../../server/time.ts';
import { api } from '../api.ts';
import { CheckIcon, ClockIcon, CrossCircleIcon, FlameIcon } from '../icons.tsx';
import { formatPhone, Kot, printSlips, type SlipOrder } from './print.tsx';
import { Loading, PageHead, useLatest } from './ui.tsx';

type HistoryOrder = SlipOrder & {
  id: string;
  day: string;
  status: string;
  phone: string;
  total: number;
  discount: number;
  paymentMethod: string | null;
  discountKind: string | null;
  couponCode: string | null;
};

const STATUS_TEXT: Record<string, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Served',
  cancelled: 'Cancelled',
};
// Same icons as the Live Orders columns; served is the quiet grey one.
const STATUS_ICON: Record<string, ReactNode> = {
  new: <ClockIcon size={16} />,
  preparing: <FlameIcon size={16} />,
  ready: <CheckIcon size={16} />,
  completed: <CheckIcon size={16} />,
  cancelled: <CrossCircleIcon size={16} />,
};
const PAID_TEXT: Record<string, string> = { cash: 'Paid by cash', upi: 'Paid by UPI', online: 'Paid online (UPI)' };
// Paying at the counter counts as paid once the order is served.
const payText = (o: HistoryOrder) => {
  if (o.total === 0) return o.discountKind === 'free_chai' ? 'Free (Kulhad Club)' : 'Nothing to pay';
  return PAID_TEXT[o.paymentMethod ?? ''] ?? (o.status === 'completed' ? 'Paid at counter' : 'Not paid');
};
const offerNote = (o: HistoryOrder) =>
  o.discountKind === 'coupon'
    ? `Coupon ${o.couponCode} −₹${o.discount}`
    : o.discountKind === 'birthday'
      ? `Birthday −₹${o.discount}`
      : o.discountKind === 'free_chai' && o.total > 0
        ? 'FREE Large Chai (Kulhad Club)'
        : '';
const when = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

/** Order History (owner): search by business day, token or phone. */
export function OrderHistory() {
  const today = businessDay(Date.now());
  const [orders, setOrders] = useState<HistoryOrder[]>();
  const [error, setError] = useState('');
  const [day, setDay] = useState(today);
  const dayChosen = useRef(false); // by hand: only then a phone search keeps to that day
  const last = useRef<Record<string, string>>({ day: today });
  const latest = useLatest();

  const search = (q: Record<string, string>) => {
    last.current = q;
    return latest(
      api<HistoryOrder[]>(`/admin/history?${new URLSearchParams(q)}`),
      (list) => {
        setError('');
        setOrders(list);
      },
      setError,
    );
  };
  useEffect(() => {
    search({ day: today });
  }, []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (f.phone.trim() && !dayChosen.current) {
      // "What did this customer order?" means on any day, not just today.
      f.day = '';
      setDay('');
    }
    search(Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())));
  }

  return (
    <main className="admin-page">
      <PageHead title="Order History" />
      <div className="admin-body">
        <form className="filters" onSubmit={submit}>
          <label className="field">
            Business day
            <input
              name="day"
              type="date"
              value={day}
              max={today}
              onChange={(e) => {
                dayChosen.current = !!e.target.value;
                setDay(e.target.value);
              }}
            />
          </label>
          <label className="field">
            Token number
            <input name="token" type="number" min={1} max={9999} placeholder="42" />
          </label>
          <label className="field">
            Phone (any part)
            <input name="phone" type="tel" maxLength={16} placeholder="98765 43210" />
          </label>
          <button className="primary">Search</button>
          <p className="muted">
            A business day runs 8 AM to 8 AM, so a 1 AM order is part of the day before. Leave all empty for the latest 100
            orders.
          </p>
        </form>
        {error && <Loading error={error} retry={() => search(last.current)} />}
        {!orders && !error && <Loading error="" retry={() => {}} />}
        {orders && (
          <section className="card flush">
            <h2 className="card-head">
              {orders.length} {orders.length === 1 ? 'order' : 'orders'}
              {orders.length === 100 && ' (latest 100)'}
            </h2>
            {orders.length === 0 ? (
              <p className="empty">No orders match. Try another day, or leave everything empty.</p>
            ) : (
              <table className="table history">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>When</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Status</th>
                    <th className="end">Total</th>
                    <th>
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="num h-token">#{o.token}</td>
                      <td className="h-when">
                        {when(o.createdAt)}
                        <small>{o.table ? `Table ${o.table}` : o.type === 'delivery' ? 'Delivery' : 'Pickup'}</small>
                      </td>
                      <td className="h-who">
                        {o.name}
                        <small>{formatPhone(o.phone)}</small>
                      </td>
                      <td className="h-items">
                        {o.lines
                          .map((l) => `${l.name}${l.size ? ` ${l.size}` : ''} ×${l.qty}${l.free ? ' FREE' : ''}`)
                          .join(', ')}
                        {o.note && <small>Note: {o.note}</small>}
                      </td>
                      <td className="h-status">
                        <span className={`status-pill s-${o.status}`}>
                          {STATUS_ICON[o.status]}
                          {STATUS_TEXT[o.status] ?? o.status}
                        </span>
                      </td>
                      <td className="h-total end">
                        <b>₹{o.total.toLocaleString('en-IN')}</b>
                        <small>{payText(o)}</small>
                        {offerNote(o) && <small>{offerNote(o)}</small>}
                      </td>
                      <td className="h-actions end">
                        <button className="quiet-button" onClick={() => printSlips(<Kot order={o} />)}>
                          Reprint
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
