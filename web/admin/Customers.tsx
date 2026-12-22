import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KULHADS_FOR_REWARD as FULL } from '../../server/pricing.ts';
import { api } from '../api.ts';
import { MONTHS } from '../customer/cart.ts';
import { GiftIcon } from '../icons.tsx';
import { formatPhone } from './print.tsx';
import { Loading, PageHead, useAsk, useLatest, useToast } from './ui.tsx';

type Customer = {
  phone: string;
  name: string;
  visits: number;
  lastOrderAt: number;
  stamps: number;
  birthdayDay: number | null;
  birthdayMonth: number | null;
};
const MOST = 50; // server/owner.ts sends the latest 50
const dayMonth = (ms: number) =>
  new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** Customers (owner): search by phone, Kulhad Club, birthday, give the free chai. */
export function Customers() {
  const [list, setList] = useState<Customer[]>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const query = useRef('');
  const latest = useLatest();
  const { say, run, toast } = useToast();
  const { ask, dialog } = useAsk();

  const search = () =>
    latest(
      api<Customer[]>(`/admin/customers?q=${encodeURIComponent(query.current)}`),
      (c) => {
        setError('');
        setList(c);
      },
      setError,
    );
  useEffect(() => {
    search();
  }, []);
  const change = async (path: string, body: object, done: string) => {
    const ok = await run(api(`/admin/customers/${path}`, body), done);
    if (ok) search();
    return ok;
  };

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = String(new FormData(e.currentTarget).get('q')).trim();
    if (typed && !/\d/.test(typed)) return say('Search by phone number: type any part of it.', true);
    query.current = typed;
    search();
  }

  async function saveBirthday(e: FormEvent<HTMLFormElement>, phone: string) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (await change(`${phone}/birthday`, { day: Number(f.get('day')), month: Number(f.get('month')) }, 'Birthday saved.'))
      setEditing(null);
  }

  async function giveChai(c: Customer) {
    const yes = await ask({
      title: 'Give the FREE Large Chai now?',
      text: `${c.name || 'This customer'} gets it at the counter, and a new Kulhad Club card starts.`,
      action: 'Mark as given',
    });
    if (yes) change(`${c.phone}/redeem`, {}, 'FREE Large Chai marked as given.');
  }

  return (
    <main className="admin-page">
      <PageHead title="Customers">
        <form className="search-row" onSubmit={submit} role="search">
          <input
            name="q"
            type="search"
            inputMode="tel"
            placeholder="Phone number, any part"
            aria-label="Phone number, any part"
          />
          <button className="primary">Search</button>
        </form>
      </PageHead>
      <div className="admin-body">
        {!list && <Loading error={error} retry={search} />}
        {list && error && <Loading error={error} retry={search} />}
        {list && (
          <section className="card flush">
            <h2 className="card-head">
              {list.length === MOST
                ? `Showing the latest ${MOST} customers`
                : `${list.length} ${list.length === 1 ? 'customer' : 'customers'}`}
              {list.length === MOST && <span className="muted">Search by phone to find anyone else.</span>}
            </h2>
            {list.length === 0 ? (
              <p className="empty">
                {query.current ? 'No customer has this number.' : 'Customers appear here after their first order.'}
              </p>
            ) : (
              <table className="table customers">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th className="end">Served visits</th>
                    <th>Last order</th>
                    <th>Kulhad Club</th>
                    <th>Birthday</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.phone}>
                      <td className="c-who">
                        {c.name || 'No name'}
                        <a href={`tel:+91${c.phone}`}>{formatPhone(c.phone)}</a>
                      </td>
                      {/* counts served orders only (server/owner.ts) */}
                      <td className="end" data-label="Served visits">
                        {c.visits}
                      </td>
                      <td data-label="Last order">{dayMonth(c.lastOrderAt)}</td>
                      <td className="c-club" data-label="Kulhad Club">
                        <span className="kulhad-meter" aria-hidden="true">
                          {Array.from({ length: FULL }, (_, i) => (
                            <i key={i} className={i < c.stamps ? 'on' : undefined} />
                          ))}
                        </span>
                        <span>
                          {Math.min(c.stamps, FULL)}/{FULL}
                          <span className="visually-hidden"> kulhads</span>
                          {c.stamps > FULL && ` (+${c.stamps - FULL})`}
                        </span>
                        {c.stamps >= FULL && (
                          <button className="give" onClick={() => giveChai(c)}>
                            <GiftIcon size={18} /> Give FREE Large Chai
                          </button>
                        )}
                      </td>
                      <td className="c-birthday" data-label="Birthday">
                        {editing === c.phone ? (
                          <form className="birthday-edit" onSubmit={(e) => saveBirthday(e, c.phone)}>
                            <select name="day" defaultValue={c.birthdayDay ?? 1} aria-label="Day" autoFocus>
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
                            <button className="primary">Save</button>
                            <button type="button" className="quiet-button" onClick={() => setEditing(null)}>
                              Cancel
                            </button>
                            {c.birthdayDay && (
                              <button
                                type="button"
                                className="quiet-button danger"
                                onClick={async () =>
                                  (await change(`${c.phone}/birthday`, { day: null, month: null }, 'Birthday removed.')) &&
                                  setEditing(null)
                                }
                              >
                                Remove birthday
                              </button>
                            )}
                          </form>
                        ) : (
                          <>
                            <span>{c.birthdayDay ? `${c.birthdayDay} ${MONTHS[c.birthdayMonth! - 1]}` : 'Not known'}</span>
                            <button
                              className="quiet-button"
                              onClick={() => setEditing(c.phone)}
                              aria-label={`${c.birthdayDay ? 'Change' : 'Add'} the birthday of ${c.name || formatPhone(c.phone)}`}
                            >
                              {c.birthdayDay ? 'Change' : 'Add'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
      {toast}
      {dialog}
    </main>
  );
}
