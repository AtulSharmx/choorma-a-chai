import { useEffect, useState } from 'react';
import { api } from '../api.ts';

type Report = {
  from: string;
  to: string;
  orders: number;
  sales: number;
  discounts: number;
  deliveries: number;
  cancelled: number;
  payments: { method: string; orders: number; amount: number }[];
  bestSellers: { name: string; size: string | null; qty: number; amount: number }[];
  hours: { hour: number; orders: number }[];
};

const PERIODS = { today: 'Today', week: 'This week', month: 'This month' } as const;
const METHODS: Record<string, string> = {
  unpaid: 'At counter or on delivery (cash / UPI)',
  online: 'Paid online (Razorpay UPI)',
  cash: 'Cash (marked by hand)', // older orders, before payments were shown automatically
  upi: 'UPI (marked by hand)',
};
// Business hours in order: 8 AM … 11 PM, then midnight … 7 AM.
const HOURS = [...Array.from({ length: 16 }, (_, i) => i + 8), ...Array.from({ length: 8 }, (_, i) => i)];
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Reports (owner): sales by business day (8 AM to 8 AM). Counts collected and delivered orders only. */
export function Reports() {
  const [period, setPeriod] = useState<keyof typeof PERIODS>('today');
  const [r, setR] = useState<Report>();
  const [error, setError] = useState('');
  useEffect(() => {
    api<Report>(`/admin/reports?period=${period}`).then(setR, (e) => setError(e.message));
  }, [period]);

  const byHour = new Map(r?.hours.map((h) => [h.hour, h.orders]));
  const busiest = Math.max(1, ...(r?.hours.map((h) => h.orders) ?? []));
  // Show the open hours, plus any odd hour that had orders.
  const shownHours = HOURS.filter((h) => (h >= 8 || h < 2) || byHour.has(h));
  const topPayment = Math.max(1, ...(r?.payments.map((p) => p.amount) ?? []));

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Reports</h1>
        <div className="segmented" role="group" aria-label="Period">
          {Object.entries(PERIODS).map(([k, label]) => (
            <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k as keyof typeof PERIODS)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="admin-body">
        {error && (
          <p className="banner off" role="alert">
            {error}
          </p>
        )}
        {r && (
          <>
            <p className="muted">
              {r.from === r.to ? dayLabel(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`} · business days run 8 AM to 8 AM ·
              collected and delivered orders only
            </p>
            <div className="tiles">
              <Tile label="Sales" value={rupees(r.sales)} />
              <Tile label="Orders" value={String(r.orders)} />
              <Tile label="Average order" value={r.orders ? rupees(Math.round(r.sales / r.orders)) : '—'} />
              <Tile label="Deliveries" value={String(r.deliveries)} />
              <Tile label="Discounts given" value={rupees(r.discounts)} />
              <Tile label="Cancelled / not delivered" value={String(r.cancelled)} />
            </div>

            <div className="report-grid">
              <section className="card">
                <h2>How customers paid</h2>
                {r.payments.length === 0 ? (
                  <p className="muted">No sales yet.</p>
                ) : (
                  <table className="table bars">
                    <tbody>
                      {r.payments.map((p) => (
                        <tr key={p.method}>
                          <th scope="row">{METHODS[p.method] ?? p.method}</th>
                          <td className="bar-cell">
                            <span className="hbar" style={{ width: `${(100 * p.amount) / topPayment}%` }} />
                          </td>
                          <td className="num-cell">
                            <b className="num">{rupees(p.amount)}</b>
                            <small className="muted"> · {p.orders}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="card">
                <h2>Best sellers</h2>
                {r.bestSellers.length === 0 ? (
                  <p className="muted">No sales yet.</p>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Sold</th>
                        <th>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.bestSellers.map((b) => (
                        <tr key={`${b.name}-${b.size}`}>
                          <td>
                            {b.name}
                            {b.size && ` ${b.size}`}
                          </td>
                          <td className="num">{b.qty}</td>
                          <td className="num">{rupees(b.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>

            <section className="card">
              <h2>Busiest hours (orders placed)</h2>
              <div className="hour-chart" aria-hidden="true">
                {shownHours.map((h) => {
                  const n = byHour.get(h) ?? 0;
                  return (
                    <div key={h} className="hour" title={`${hourLabel(h)}: ${n} ${n === 1 ? 'order' : 'orders'}`}>
                      <span className="hour-count">{n || ''}</span>
                      <span className="vbar" style={{ height: `${(100 * n) / busiest}%` }} />
                      <span className="hour-label">{h % 2 === 0 ? hourLabel(h) : ''}</span>
                    </div>
                  );
                })}
              </div>
              {/* In a div: a table ignores the hidden size, and would give the card a scrollbar. */}
              <div className="visually-hidden">
                <table>
                  <caption>Orders by hour</caption>
                  <tbody>
                    {shownHours.map((h) => (
                      <tr key={h}>
                        <th>{hourLabel(h)}</th>
                        <td>{byHour.get(h) ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="num tile-value">{value}</span>
    </div>
  );
}
