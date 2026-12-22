import { useEffect, useRef, useState, type FormEvent } from 'react';
import { businessDay } from '../../server/time.ts';
import { api } from '../api.ts';
import { ClockIcon } from '../icons.tsx';
import { Loading, PageHead, useAsk, useToast } from './ui.tsx';

type Coupon = {
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  minOrder: number;
  expiresOn: string | null;
  active: number;
  uses: number;
};
type CouponInput = Omit<Coupon, 'uses' | 'active'> & { active: boolean };

/** Offers & Coupons (owner only): the menu offer strip and coupon codes. */
export function Offers() {
  const [data, setData] = useState<{ banner: string; coupons: Coupon[] }>();
  const [editing, setEditing] = useState<Coupon | null>(null);
  const [saves, setSaves] = useState(0);
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const { say, run, toast } = useToast();
  const { ask, dialog } = useAsk();
  const refresh = () =>
    api<{ banner: string; coupons: Coupon[] }>('/admin/offers').then(
      (d) => {
        setError('');
        setData(d);
      },
      (e) => setError(e.message),
    );
  useEffect(() => {
    refresh();
  }, []);

  // The form may be off screen (it sits under the list on a small window).
  useEffect(() => {
    if (!editing) return;
    form.current?.scrollIntoView({ block: 'nearest' });
    form.current?.querySelector<HTMLSelectElement>('select')?.focus();
  }, [editing]);

  const save = async (p: Promise<unknown>, done: string) => {
    const ok = await run(p, done);
    if (ok) refresh();
    return ok;
  };
  const closeForm = () => {
    setEditing(null);
    setSaves((n) => n + 1); // fresh, empty form
  };

  function saveBanner(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('text'));
    save(api('/admin/offers/banner', { text }), text.trim() ? 'Banner saved.' : 'Banner removed from the menu.');
  }

  async function submitCoupon(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const c: CouponInput = {
      code: f.code.toUpperCase(),
      kind: f.kind as Coupon['kind'],
      value: Number(f.value),
      minOrder: Number(f.minOrder || 0),
      expiresOn: f.expiresOn || null,
      active: f.active === 'on',
    };
    if (c.kind === 'percent' && c.value > 100)
      return say('A % coupon can take off up to 100%. For a fixed amount, choose “₹ off”.', true);
    const same = !editing && data?.coupons.find((x) => x.code === c.code);
    if (same) {
      const yes = await ask({
        title: `${c.code} already exists`,
        text: `It gives ${offer(same)} now. Saving changes that coupon; it doesn't make a second one.`,
        action: 'Change it',
      });
      if (!yes) return;
    }
    if (await save(api('/admin/offers/coupons', c), `Coupon ${c.code} saved.`)) closeForm(); // not saved: what you typed stays
  }

  async function toggle(c: Coupon) {
    const ok = await save(
      api('/admin/offers/coupons', { ...c, active: !c.active }),
      `${c.code} switched ${c.active ? 'off' : 'on'}.`,
    );
    if (ok && editing?.code === c.code) closeForm(); // the open form still had the old state
  }

  async function remove(c: Coupon) {
    const yes = await ask({
      title: `Delete coupon ${c.code}?`,
      text: 'Customers can no longer use it. Orders that already used it stay as they are.',
      action: 'Delete coupon',
      danger: true,
    });
    if (yes && (await save(api(`/admin/offers/coupons/${c.code}/delete`, {}), `${c.code} deleted.`)) && editing?.code === c.code)
      closeForm();
  }

  const today = businessDay(Date.now());
  const offer = (c: Coupon) => (c.kind === 'flat' ? `₹${c.value} off` : `${c.value}% off`);
  // "15 Nov", like the rest of the admin; the year only when it isn't this one.
  const dayText = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
      timeZone: 'UTC',
    });

  return (
    <main className="admin-page">
      <PageHead title="Offers & Coupons" />
      <div className="admin-body">
        {!data && <Loading error={error} retry={refresh} />}
        {data && (
          <>
            <form className="card banner-form" onSubmit={saveBanner}>
              <label className="field">
                Offer banner
                <input
                  name="text"
                  maxLength={140}
                  defaultValue={data.banner}
                  placeholder="Diwali week: Kesar Chai L for ₹40"
                  aria-describedby="banner-hint"
                />
              </label>
              <button className="primary">Save banner</button>
              <p id="banner-hint" className="muted">
                A slim strip at the top of the customer menu. Leave it empty to hide it.
              </p>
            </form>

            <div className="with-side">
              <section className="card flush">
                <h2 className="card-head">Coupons</h2>
                {data.coupons.length === 0 ? (
                  <p className="empty">No coupons yet. Add the first one with the form.</p>
                ) : (
                  <table className="table coupons">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Offer</th>
                        <th className="end">Min order</th>
                        <th>Last day</th>
                        <th className="end">Used</th>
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
                          <tr key={c.code} className={editing?.code === c.code ? 'editing' : undefined}>
                            <td className="code">{c.code}</td>
                            <td data-label="Offer">{offer(c)}</td>
                            <td className="end" data-label="Min order">
                              {c.minOrder ? `₹${c.minOrder.toLocaleString('en-IN')}` : 'None'}
                            </td>
                            <td data-label="Last day">{c.expiresOn ? dayText(c.expiresOn) : 'No end'}</td>
                            <td className="end" data-label="Used">
                              {c.uses}
                            </td>
                            <td data-label="Status">
                              {/* Expired: no green switch, customers can't use it. Edit gives it a new last day. */}
                              {expired ? (
                                <span className="status-pill">
                                  <ClockIcon size={16} /> Expired
                                </span>
                              ) : (
                                <label className="switch">
                                  <input
                                    type="checkbox"
                                    role="switch"
                                    checked={!!c.active}
                                    onChange={() => toggle(c)}
                                    aria-label={`Coupon ${c.code}`}
                                  />
                                  {c.active ? 'On' : 'Off'}
                                </label>
                              )}
                            </td>
                            <td className="end">
                              <span className="row-buttons">
                                <button className="quiet-button" onClick={() => setEditing(c)} aria-label={`Edit ${c.code}`}>
                                  Edit
                                </button>
                                <button className="quiet-button danger" onClick={() => remove(c)} aria-label={`Delete ${c.code}`}>
                                  Delete
                                </button>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </section>

              <form className="card coupon-form" ref={form} onSubmit={submitCoupon} key={editing?.code ?? `new-${saves}`}>
                <h2>{editing ? `Edit ${editing.code}` : 'Add a coupon'}</h2>
                <label className="field">
                  Code
                  <input
                    name="code"
                    className="code"
                    required
                    pattern="[A-Za-z0-9]{3,20}"
                    title="3 to 20 letters or numbers"
                    maxLength={20}
                    defaultValue={editing?.code}
                    readOnly={!!editing}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <div className="pair">
                  <label className="field">
                    Type
                    <select name="kind" defaultValue={editing?.kind ?? 'flat'}>
                      <option value="flat">₹ off</option>
                      <option value="percent">% off</option>
                    </select>
                  </label>
                  <label className="field">
                    How much off
                    <input name="value" type="number" min={1} max={5000} required defaultValue={editing?.value} />
                  </label>
                </div>
                <div className="pair">
                  <label className="field">
                    Minimum order (₹)
                    <input name="minOrder" type="number" min={0} max={100000} defaultValue={editing?.minOrder ?? 0} />
                  </label>
                  <label className="field">
                    Last day (optional)
                    <input name="expiresOn" type="date" defaultValue={editing?.expiresOn ?? ''} />
                  </label>
                </div>
                <label className="check">
                  <input name="active" type="checkbox" defaultChecked={editing ? !!editing.active : true} /> Customers can use it
                  now
                </label>
                <div className="row-buttons">
                  <button className="primary">Save coupon</button>
                  {editing && (
                    <button type="button" onClick={closeForm}>
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          </>
        )}
      </div>
      {toast}
      {dialog}
    </main>
  );
}
