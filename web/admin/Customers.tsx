import { useEffect, useState, type FormEvent } from 'react';
import { KULHADS_FOR_REWARD as FULL } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { MONTHS } from '../customer/cart.ts';
import { formatPhone } from './print.tsx';

type Customer = {
  phone: string;
  name: string;
  visits: number;
  lastOrderAt: number;
  stamps: number;
  birthdayDay: number | null;
  birthdayMonth: number | null;
};

/** Customers (owner): search by phone, Kulhad Club, birthday, give the free chai. */
export function Customers() {
  const [list, setList] = useState<Customer[]>();
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const search = (query = q) => api<Customer[]>(`/admin/customers?q=${encodeURIComponent(query)}`).then(setList, (e) => setError(e.message));
  useEffect(() => {
    search('');
  }, []);
  const run = (p: Promise<unknown>, done: string) =>
    p.then(
      () => {
        setError('');
        setNotice(done);
        search();
      },
      (e) => {
        setNotice('');
        setError(e.message);
      },
    );

  function saveBirthday(e: FormEvent<HTMLFormElement>, phone: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(api(`/admin/customers/${phone}/birthday`, { day: Number(f.get('day')), month: Number(f.get('month')) }), 'Birthday saved.').then(() =>
      setEditing(null),
    );
  }

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Customers</h1>
      </header>
      <div className="admin-body">
        <form
          className="card search-row"
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <label>
            Phone number (any part)
            <input inputMode="numeric" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 98765" />
          </label>
          <button className="primary narrow">Search</button>
        </form>
        {(notice || error) && (
          <p className={error ? 'banner off' : 'banner'} role="status">
            {error || notice}
          </p>
        )}
        {list && list.length === 0 && <p className="muted">No customers found.</p>}
        <div className="customer-list">
          {list?.map((c) => (
            <article key={c.phone} className="card customer">
              <header>
                <h2>{c.name || 'No name'}</h2>
                <a href={`tel:+91${c.phone}`}>{formatPhone(c.phone)}</a>
              </header>
              <dl className="facts">
                <dt>Visits</dt>
                <dd>
                  {c.visits} · last order {new Date(c.lastOrderAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}
                </dd>
                <dt>Kulhad Club</dt>
                <dd>
                  {Math.min(c.stamps, FULL)}/{FULL} kulhads{c.stamps > FULL && ` (+${c.stamps - FULL})`}
                  {c.stamps >= FULL && <b className="good-text"> · FREE Large Chai ready</b>}
                </dd>
                <dt>Birthday</dt>
                <dd>{c.birthdayDay ? `${c.birthdayDay} ${MONTHS[c.birthdayMonth! - 1]}` : '—'}</dd>
              </dl>

              {editing === c.phone ? (
                <form className="birthday-edit" onSubmit={(e) => saveBirthday(e, c.phone)}>
                  <select name="day" defaultValue={c.birthdayDay ?? 1} aria-label="Day">
                    {Array.from({ length: 31 }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                  <select name="month" defaultValue={c.birthdayMonth ?? 1} aria-label="Month">
                    {MONTHS.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button className="primary narrow">Save</button>
                  <button type="button" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="row-buttons wrap">
                  {c.stamps >= FULL && (
                    <button
                      onClick={() =>
                        confirm(`Give ${c.name || 'this customer'} their FREE Large Chai now? This starts a new Kulhad Club card.`) &&
                        run(api(`/admin/customers/${c.phone}/redeem`, {}), 'FREE Large Chai marked as given.')
                      }
                    >
                      Give FREE Large Chai
                    </button>
                  )}
                  <button onClick={() => setEditing(c.phone)}>{c.birthdayDay ? 'Change birthday' : 'Add birthday'}</button>
                  {c.birthdayDay && (
                    <button onClick={() => run(api(`/admin/customers/${c.phone}/birthday`, { day: null, month: null }), 'Birthday removed.')}>
                      Remove birthday
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
