import { useEffect, useState, type FormEvent } from 'react';
import { businessDay } from '../../server/time.ts';
import { api } from '../api.ts';

type Coupon = {
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  minOrder: number;
  expiresOn: string | null;
  active: number;
  uses: number;
};

/** Offers & Coupons (owner only): the menu offer strip and coupon codes. */
export function Offers() {
  const [data, setData] = useState<{ banner: string; coupons: Coupon[] }>();
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [saves, setSaves] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const refresh = () => api<{ banner: string; coupons: Coupon[] }>('/admin/offers').then(setData, (e) => setError(e.message));
  useEffect(() => {
    refresh();
  }, []);

  const run = (p: Promise<unknown>, done: string) =>
    p.then(
      () => {
        setError('');
        setNotice(done);
        refresh();
      },
      (e) => {
        setNotice('');
        setError(e.message);
      },
    );

  function saveBanner(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run(api('/admin/offers/banner', { text: new FormData(e.currentTarget).get('text') }), 'Banner saved.');
  }

  const saveCoupon = (c: Omit<Coupon, 'uses' | 'active'> & { active: boolean }, done: string) =>
    run(api('/admin/offers/coupons', c), done);

  function submitCoupon(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    saveCoupon(
      {
        code: f.code,
        kind: f.kind as Coupon['kind'],
        value: Number(f.value),
        minOrder: Number(f.minOrder || 0),
        expiresOn: f.expiresOn || null,
        active: f.active === 'on',
      },
      `Coupon ${f.code.toUpperCase()} saved.`,
    ).then(() => {
      setEditing(null);
      setSaves((n) => n + 1); // fresh, empty form
    });
  }

  if (!data) return null;
  const today = businessDay(Date.now());

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Offers & Coupons</h1>
      </header>
      <div className="admin-body">
        {(notice || error) && (
          <p className={error ? 'banner off' : 'banner'} role="status">
            {error || notice}
          </p>
        )}

        <form className="card" onSubmit={saveBanner}>
          <h2>Offer banner</h2>
          <label>
            Shown as a slim strip at the top of the customer menu. Leave empty to hide it.
            <textarea name="text" maxLength={140} rows={2} defaultValue={data.banner} placeholder="e.g. Diwali week: Kesar Chai L for ₹40" />
          </label>
          <button className="primary narrow">Save banner</button>
        </form>

        <form className="card" onSubmit={submitCoupon} key={editing?.code ?? `new-${saves}`}>
          <h2>{editing ? `Edit coupon ${editing.code}` : 'Add a coupon'}</h2>
          <div className="form-grid">
            <label>
              Code
              <input
                name="code"
                required
                pattern="[A-Za-z0-9]{3,20}"
                title="3 to 20 letters or numbers"
                defaultValue={editing?.code}
                readOnly={!!editing}
                autoCapitalize="characters"
              />
            </label>
            <label>
              Type
              <select name="kind" defaultValue={editing?.kind ?? 'flat'}>
                <option value="flat">₹ off</option>
                <option value="percent">% off</option>
              </select>
            </label>
            <label>
              How much off
              <input name="value" type="number" min={1} max={5000} required defaultValue={editing?.value} />
            </label>
            <label>
              Minimum order (₹)
              <input name="minOrder" type="number" min={0} defaultValue={editing?.minOrder ?? 0} />
            </label>
            <label>
              Last day (optional)
              <input name="expiresOn" type="date" defaultValue={editing?.expiresOn ?? ''} />
            </label>
            <label className="check">
              <input name="active" type="checkbox" defaultChecked={editing ? !!editing.active : true} /> Active
            </label>
          </div>
          <div className="row-buttons">
            <button className="primary narrow">Save coupon</button>
            {editing && (
              <button type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <section className="card">
          <h2>Coupons</h2>
          {data.coupons.length === 0 ? (
            <p className="muted">No coupons yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Offer</th>
                  <th>Min order</th>
                  <th>Last day</th>
                  <th>Used</th>
                  <th>Status</th>
                  <th>
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.coupons.map((c) => {
                  const expired = !!c.expiresOn && c.expiresOn < today;
                  return (
                    <tr key={c.code}>
                      <td className="code">{c.code}</td>
                      <td>{c.kind === 'flat' ? `₹${c.value} off` : `${c.value}% off`}</td>
                      <td>{c.minOrder ? `₹${c.minOrder}` : '—'}</td>
                      <td>{c.expiresOn ?? '—'}</td>
                      <td>{c.uses}</td>
                      <td>
                        <label className="switch">
                          <input
                            type="checkbox"
                            role="switch"
                            checked={!!c.active}
                            onChange={() =>
                              saveCoupon({ ...c, active: !c.active }, `${c.code} switched ${c.active ? 'off' : 'on'}.`)
                            }
                          />
                          {expired ? 'Expired' : c.active ? 'On' : 'Off'}
                        </label>
                      </td>
                      <td className="actions">
                        <button onClick={() => setEditing(c)}>Edit</button>
                        <button
                          onClick={() =>
                            confirm(`Delete coupon ${c.code}?`) &&
                            run(api(`/admin/offers/coupons/${c.code}/delete`, {}), `${c.code} deleted.`)
                          }
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </main>
  );
}
