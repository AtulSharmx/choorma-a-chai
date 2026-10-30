import { useEffect, useState, type FormEvent } from 'react';
import { businessDay } from '../../server/time.ts';
import { api } from '../api.ts';
import { formatPhone, printSlips, slipsFor, type SlipOrder } from './print.tsx';

type HistoryOrder = SlipOrder & {
  id: string;
  day: string;
  status: string;
  phone: string;
  total: number;
  discount: number;
  deliveryFee: number;
  paymentMethod: string | null;
  discountKind: string | null;
  couponCode: string | null;
  building: string | null;
  flat: string | null;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  distanceM: number | null;
  accuracyM: number | null;
};

export const STATUS_TEXT: Record<string, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Collected',
  delivered: 'Delivered',
  not_found: 'Customer not found',
  cancelled: 'Cancelled',
};
const PAID_TEXT: Record<string, string> = { cash: 'Paid by cash', upi: 'Paid by UPI', online: 'Paid online (UPI)' };
// Paying at the counter / on delivery counts as paid once the order is handed over.
const payText = (o: { paymentMethod: string | null; status: string; total: number }) =>
  o.total === 0
    ? 'Free (Kulhad Club)'
    : (PAID_TEXT[o.paymentMethod ?? ''] ??
      (o.status === 'completed' ? 'Paid at counter' : o.status === 'delivered' ? 'Paid on delivery' : 'Not paid'));

/** Order History (owner): search by business day, token or phone. */
export function OrderHistory() {
  const [orders, setOrders] = useState<HistoryOrder[]>();
  const [error, setError] = useState('');
  const today = businessDay(Date.now());

  const search = (q: Record<string, string>) =>
    api<HistoryOrder[]>(`/admin/history?${new URLSearchParams(q)}`).then(setOrders, (e) => setError(e.message));
  useEffect(() => {
    search({ day: today });
  }, []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    search(Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())));
  }

  const reprint = (o: HistoryOrder) =>
    printSlips(
      slipsFor({
        ...o,
        delivery:
          o.type === 'delivery'
            ? { phone: o.phone, building: o.building!, flat: o.flat!, landmark: o.landmark ?? '', lat: o.lat, lng: o.lng, distanceM: o.distanceM, accuracyM: o.accuracyM, delivered: 0, failed: 0 }
            : null,
      }),
    );

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Order History</h1>
      </header>
      <div className="admin-body">
        <form className="card" onSubmit={submit}>
          <div className="form-grid">
            <label>
              Business day
              <input name="day" type="date" defaultValue={today} max={today} />
            </label>
            <label>
              Token number
              <input name="token" type="number" min={1} placeholder="e.g. 42" />
            </label>
            <label>
              Phone (any part)
              <input name="phone" inputMode="numeric" pattern="\d{3,10}" placeholder="e.g. 43210" />
            </label>
            <button className="primary">Search</button>
          </div>
          <p className="muted">A business day runs 8 AM to 8 AM, so a 1 AM order is part of the day before. Leave all empty for the latest 100 orders.</p>
        </form>
        {error && (
          <p className="banner off" role="alert">
            {error}
          </p>
        )}
        {orders && (
          <section className="card">
            <h2>
              {orders.length} {orders.length === 1 ? 'order' : 'orders'}
              {orders.length === 100 && ' (latest 100)'}
            </h2>
            {orders.length === 0 ? (
              <p className="muted">No orders found.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>When</th>
                    <th>Customer</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="num token-cell">#{o.token}</td>
                      <td>
                        {new Date(o.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                        <br />
                        <small className="muted">{o.type === 'delivery' ? 'Delivery' : 'Pickup'}</small>
                      </td>
                      <td>
                        {o.name}
                        <br />
                        <small className="muted">{formatPhone(o.phone)}</small>
                        {o.type === 'delivery' && (
                          <>
                            <br />
                            <small className="muted">
                              {o.building}, {o.flat}
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        {o.lines.map((l) => `${l.name}${l.size ? ` ${l.size}` : ''} ×${l.qty}${l.free ? ' FREE' : ''}`).join(', ')}
                        {o.note && (
                          <>
                            <br />
                            <small className="muted">Note: {o.note}</small>
                          </>
                        )}
                      </td>
                      <td>
                        <b className="num">₹{o.total}</b>
                        <br />
                        <small className="muted">
                          {payText(o)}
                          {o.discountKind === 'coupon' && ` · ${o.couponCode}`}
                          {o.discountKind === 'birthday' && ' · Birthday'}
                          {o.discountKind === 'free_chai' && ' · FREE Large Chai (Kulhad Club)'}
                        </small>
                      </td>
                      <td>{STATUS_TEXT[o.status] ?? o.status}</td>
                      <td className="actions">
                        <button onClick={() => reprint(o)}>Reprint</button>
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
