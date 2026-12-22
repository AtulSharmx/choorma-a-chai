import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { Loading, PageHead, useLatest } from './ui.tsx';

type Report = {
  from: string;
  to: string;
  orders: number;
  sales: number;
  discounts: number;
  cancelled: number;
  payments: { method: string; orders: number; amount: number }[];
  bestSellers: { name: string; size: string | null; qty: number; amount: number }[];
  hours: { hour: number; orders: number }[];
};

const PERIODS = { today: 'Today', week: 'This week', month: 'This month' } as const;
const METHODS: Record<string, string> = {
  unpaid: 'Paid at the counter',
  online: 'Paid online (UPI)',
  cash: 'Cash (marked by hand)', // older orders, before payments were shown automatically
  upi: 'UPI (marked by hand)',
};
// Business hours in order: 8 AM … 11 PM, then midnight … 7 AM.
const HOURS = [...Array.from({ length: 16 }, (_, i) => i + 8), ...Array.from({ length: 8 }, (_, i) => i)];
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Reports (owner): sales by business day (8 AM to 8 AM). Counts served orders only. */
export function Reports() {
  const [period, setPeriod] = useState<keyof typeof PERIODS>('today');
  const [r, setR] = useState<Report>();
  const [error, setError] = useState('');
  const latest = useLatest();
  const show = () =>
    latest(
      api<Report>(`/admin/reports?period=${period}`),
      (report) => {
        setError('');
        setR(report);
      },
      setError,
    );
  useEffect(() => {
    show();
  }, [period]);

  const byHour = new Map(r?.hours.map((h) => [h.hour, h.orders]));
  const busiest = Math.max(1, ...(r?.hours.map((h) => h.orders) ?? []));
  // Three or four clean steps up the side: 0, 5, 10, 15.
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((n) => busiest / n <= 4) ?? 1000;
  const top = Math.ceil(busiest / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  // Show the open hours, plus any odd hour that had orders.
  const shownHours = HOURS.filter((h) => h >= 8 || h < 2 || byHour.has(h));
  // Counter and online always, even at ₹0; older hand-marked ways only if they appear.
  const methods = [...new Set(['unpaid', 'online', ...(r?.payments.map((p) => p.method) ?? [])])];
  const paid = methods.map((m) => r?.payments.find((p) => p.method === m) ?? { method: m, orders: 0, amount: 0 });

  const range = r && (r.from === r.to ? dayLabel(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`);
  const mostSold = Math.max(1, ...(r?.bestSellers.map((b) => b.qty) ?? []));

  return (
    <main className="admin-page">
      <PageHead title="Reports" sub={range}>
        <div className="segmented" role="group" aria-label="Period">
          {Object.entries(PERIODS).map(([k, label]) => (
            <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k as keyof typeof PERIODS)}>
              {label}
            </button>
          ))}
        </div>
      </PageHead>
      <div className="admin-body">
        {(!r || error) && <Loading error={error} retry={show} />}
        {r && (
          <>
            <section className="card flush">
              <dl className="tiles">
                <Tile label="Sales" value={rupees(r.sales)} />
                <Tile label="Orders" value={String(r.orders)} />
                <Tile label="Average order" value={r.orders ? rupees(Math.round(r.sales / r.orders)) : '—'} />
                <Tile label="Discounts given" value={rupees(r.discounts)} />
                <Tile label="Cancelled" value={String(r.cancelled)} />
              </dl>
              <p className="card-foot muted">Served orders only. A business day runs 8 AM to 8 AM.</p>
            </section>

            <div className="report-grid">
              <section className="card">
                <h2>Orders by hour</h2>
                {r.orders === 0 ? (
                  <p className="empty">No served orders yet.</p>
                ) : (
                  <div className="hour-chart" role="group" aria-label="Orders placed in each hour">
                    <div className="hour-grid" aria-hidden="true">
                      {ticks.map((n) => (
                        <span key={n} style={{ bottom: `${(100 * n) / top}%` }}>
                          {n}
                        </span>
                      ))}
                    </div>
                    <ul className="hour-bars">
                      {shownHours.map((h) => {
                        const n = byHour.get(h) ?? 0;
                        const text = `${n} ${n === 1 ? 'order' : 'orders'}`;
                        return (
                          <li key={h} tabIndex={n ? 0 : undefined} className={n === busiest ? 'busiest' : undefined}>
                            <span className="visually-hidden">
                              {hourLabel(h)}: {text}
                            </span>
                            <span className="vbar" style={{ height: `${(100 * n) / top}%` }} aria-hidden="true">
                              {n === busiest && <b>{n}</b>}
                            </span>
                            <span className="hour-tip" aria-hidden="true">
                              <b>{text}</b> {hourLabel(h)} to {hourLabel((h + 1) % 24)}
                            </span>
                            <span className="hour-label" aria-hidden="true">
                              {h % 3 === 2 ? hourLabel(h) : ''}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </section>

              <section className="card">
                <h2>How customers paid</h2>
                <ul className="paid-list">
                  {paid.map((p) => (
                    <li key={p.method}>
                      <span>{METHODS[p.method] ?? p.method}</span>
                      <b>{rupees(p.amount)}</b>
                      <span className="hbar" aria-hidden="true">
                        <i style={{ width: `${r.sales ? (100 * p.amount) / r.sales : 0}%` }} />
                      </span>
                      <small className="muted">
                        {p.orders} {p.orders === 1 ? 'order' : 'orders'}
                        {r.sales > 0 && `, ${Math.round((100 * p.amount) / r.sales)}% of sales`}
                      </small>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="card flush">
              <h2 className="card-head">Best sellers</h2>
              {r.bestSellers.length === 0 ? (
                <p className="empty">No sales yet.</p>
              ) : (
                <table className="table best">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="end">Sold</th>
                      <th aria-hidden="true" />
                      <th className="end">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.bestSellers.map((b) => (
                      <tr key={`${b.name}-${b.size}`}>
                        <td>
                          {b.name}
                          {b.size && ` ${b.size}`}
                        </td>
                        <td className="end">{b.qty}</td>
                        <td className="best-bar" aria-hidden="true">
                          <span className="hbar">
                            <i style={{ width: `${(100 * b.qty) / mostSold}%` }} />
                          </span>
                        </td>
                        <td className="end">{rupees(b.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

const Tile = ({ label, value }: { label: string; value: string }) => (
  <div className="tile">
    <dt>{label}</dt>
    <dd className="num">{value}</dd>
  </div>
);
