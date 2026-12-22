import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { KULHADS_FOR_REWARD, type MenuItem } from '../../server/pricing.ts';
import type { Settings as SettingsData } from '../../server/settings.ts';
import { api } from '../api.ts';
import type { Status } from '../customer/cart.ts';
import { Loading, PageHead, useToast } from './ui.tsx';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Settings (owner): cafe info, hours, birthday offer, Kulhad Club reward, passwords, tables and their QR codes. */
export function Settings() {
  const [s, setS] = useState<SettingsData>();
  const [error, setError] = useState('');
  const { run, toast } = useToast();
  const load = () =>
    api<SettingsData>('/admin/settings').then(
      (v) => {
        setError('');
        setS(v);
      },
      (e) => setError(e.message),
    );
  useEffect(() => {
    load();
  }, []);

  /** Each card saves only its own fields. Number fields become numbers, empty "off day" becomes null. */
  function save(e: FormEvent<HTMLFormElement>, title: string) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    for (const el of Array.from(e.currentTarget.elements) as HTMLInputElement[]) {
      if (!el.name) continue;
      body[el.name] =
        el.name === 'weeklyOffDay'
          ? el.value === ''
            ? null
            : Number(el.value)
          : el.type === 'number'
            ? Number(el.value)
            : el.value;
    }
    run(api<SettingsData>('/admin/settings', body).then(setS), `${title} saved.`);
  }

  const field = (name: keyof SettingsData, label: ReactNode, props: Record<string, unknown> = {}) => (
    <label className="field">
      {label}
      <input name={name} defaultValue={String(s![name] ?? '')} required {...props} />
    </label>
  );

  return (
    <main className="admin-page settings-page">
      <PageHead title="Settings" />
      <div className="admin-body">
        {!s && <Loading error={error} retry={load} />}
        {s && (
          <div className="settings-sheet">
            <form className="card" onSubmit={(e) => save(e, 'Cafe info')}>
              <h2>Cafe info</h2>
              <div className="form-grid">
                {field('cafeName', 'Name', { maxLength: 60 })}
                {field('cafePhone', 'Phone (customers can call it)', { type: 'tel', minLength: 5, maxLength: 20 })}
              </div>
              {field('cafeAddress', 'Address', { maxLength: 200, required: false })}
              <div className="form-grid">
                {field('cafeLat', 'Latitude', { type: 'number', step: 'any', min: -90, max: 90 })}
                {field('cafeLng', 'Longitude', { type: 'number', step: 'any', min: -180, max: 180 })}
              </div>
              <p className="muted">
                The website's map and directions links point here. In Google Maps, press and hold on the cafe to see these two
                numbers.
              </p>
              <button className="primary">Save cafe info</button>
            </form>

            <form className="card" onSubmit={(e) => save(e, 'Hours')}>
              <h2>Hours</h2>
              <div className="form-grid">
                {field('openTime', 'Opens (8:00 AM or later)', { type: 'time', min: '08:00' })}
                {field('closeTime', 'Closes', { type: 'time' })}
                {field('lastOrderTime', 'Last order (new orders stop)', { type: 'time' })}
                <label className="field">
                  Weekly off day
                  <select name="weeklyOffDay" defaultValue={s.weeklyOffDay ?? ''}>
                    <option value="">None, open every day</option>
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="muted">
                After midnight still counts as the evening before (a business day runs 8 AM to 8 AM), so an off day on Tuesday
                closes Tuesday 8 AM to Wednesday 8 AM.
              </p>
              <button className="primary">Save hours</button>
            </form>

            <form className="card" onSubmit={(e) => save(e, 'Birthday offer')}>
              <h2>Birthday offer</h2>
              <div className="form-grid">
                {field('birthdayDiscount', 'Discount (₹ off)', { type: 'number', min: 0, max: 5000 })}
                {field('birthdayMinOrder', 'On orders from (₹)', { type: 'number', min: 0, max: 100000 })}
              </div>
              <p className="muted">Valid from 3 days before to 3 days after the birthday, once a year.</p>
              <button className="primary">Save birthday offer</button>
            </form>

            <RewardChai
              current={s.rewardItemId}
              save={(id) =>
                run(api<SettingsData>('/admin/settings', { rewardItemId: id }).then(setS), 'Kulhad Club reward saved.')
              }
            />

            <Passwords run={run} />

            <form className="card" onSubmit={(e) => save(e, 'Tables')}>
              <h2>Tables</h2>
              <div className="form-grid">
                {field('tableCount', 'How many tables have a QR code', { type: 'number', min: 1, max: 50 })}
              </div>
              <div className="row-buttons wrap">
                <button className="primary">Save tables</button>
                <a href="/admin/qr" className="button" target="_blank">
                  Open the printable QR codes
                </a>
              </div>
            </form>
          </div>
        )}
      </div>
      {toast}
    </main>
  );
}

/** Kulhad Club: which chai the free Large one is (customers never pick a flavour). */
function RewardChai({ current, save }: { current: number | null; save: (id: number) => void }) {
  const [chais, setChais] = useState<MenuItem[]>([]);
  useEffect(() => {
    api<MenuItem[]>('/menu').then(
      (m) => setChais(m.filter((i) => i.price_l !== null)),
      () => {},
    );
  }, []);
  // Same choice as the server: the saved chai, or Elaichi Chai if that one was deleted.
  const selected = (chais.find((c) => c.id === current) ?? chais.find((c) => c.name === 'Elaichi Chai') ?? chais[0])?.id ?? '';
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        save(Number(new FormData(e.currentTarget).get('rewardItemId')));
      }}
    >
      <h2>Kulhad Club reward</h2>
      <p>
        {KULHADS_FOR_REWARD} kulhads (one for each served order of ₹49 or more, one a day) = 1 FREE Large chai. Customers don't
        choose the flavour: it's this one.
      </p>
      <div className="form-grid">
        <label className="field">
          Free Large chai
          <select name="rewardItemId" key={selected} defaultValue={selected}>
            {chais.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (₹{c.price_l})
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted">If it is sold out, the next chai on the menu is given instead.</p>
      <button className="primary">Save reward</button>
    </form>
  );
}

function Passwords({ run }: { run: (p: Promise<unknown>, done: string) => void }) {
  const [show, setShow] = useState(false);
  function change(e: FormEvent<HTMLFormElement>, role: 'owner' | 'counter') {
    e.preventDefault();
    const form = e.currentTarget;
    const password = new FormData(form).get('password');
    run(
      api('/auth/password', { role, password }).then(() => form.reset()),
      `${role === 'owner' ? 'Admin' : 'Staff'} password changed. Anyone logged in with the old one has been logged out.`,
    );
  }
  return (
    <section className="card">
      <h2>Passwords</h2>
      <div className="form-grid">
        {(['counter', 'owner'] as const).map((role) => (
          <form key={role} className="password-form" onSubmit={(e) => change(e, role)}>
            <label className="field">
              New {role === 'owner' ? 'admin' : 'staff'} password
              <input
                name="password"
                type={show ? 'text' : 'password'}
                minLength={8}
                maxLength={72}
                required
                autoComplete="new-password"
              />
            </label>
            <button>Change {role === 'owner' ? 'admin' : 'staff'} password</button>
          </form>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
      </label>
    </section>
  );
}

/** /admin/qr: one printable QR card per table. */
export function QrSheet() {
  const [url, setUrl] = useState(location.origin);
  const [status, setStatus] = useState<Status>();
  const [svgs, setSvgs] = useState<string[]>([]);
  // On the laptop itself, "localhost" means nothing to a phone: use the laptop's Wi-Fi address instead.
  const onLaptop = ['localhost', '127.0.0.1'].includes(location.hostname);
  useEffect(() => {
    if (onLaptop)
      api<{ url: string | null }>('/admin/settings/lan').then(
        (r) => r.url && setUrl(r.url),
        () => {},
      );
    api<Status>('/status').then(setStatus, () => {});
  }, []);
  // Straight to the menu, past the website, with the table number.
  // Typed without http(s)://, a phone would read the QR as plain text.
  const address = (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).replace(/\/+$/, '');
  const link = (table: number) => `${address}/menu?table=${table}`;
  const tables = Array.from({ length: status?.tableCount ?? 0 }, (_, i) => i + 1);
  useEffect(() => {
    const qr = (t: number) =>
      QRCode.toString(link(t), {
        type: 'svg',
        margin: 0,
        errorCorrectionLevel: 'M',
        color: { dark: '#2a1e17', light: '#ffffff' },
      });
    Promise.all(tables.map(qr)).then(setSvgs, () => setSvgs([]));
  }, [url, tables.length]);

  return (
    <main className="qr-page">
      <div className="no-print qr-controls">
        <p className="muted">One QR code for each table. Each prints on its own page. Change how many tables in Settings.</p>
        <label className="field">
          Cafe address
          <input value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <p className="muted">
          Table 1's QR code opens <strong>{link(1)}</strong>, and so on for each table.
        </p>
        <p className="muted">
          {address.startsWith('https://')
            ? 'This is the live address: ready to print.'
            : 'This is the laptop’s Wi-Fi address: phones on the same Wi-Fi can scan it while testing. Print the final QR codes after going live, with the real https:// address.'}
        </p>
        <button className="primary" onClick={() => print()}>
          Print
        </button>
      </div>
      {tables.map((t, i) => (
        <section key={t} className="qr-sheet">
          <img src="/logo.webp" alt="Choorma à Chai" width="180" height="180" />
          <h1>Table {t}</h1>
          <p>Scan to order</p>
          {/* SVG made by the qrcode library from this table's link. */}
          <div className="qr-code" dangerouslySetInnerHTML={{ __html: svgs[i] ?? '' }} />
          <p className="qr-url">{address.replace(/^https?:\/\//i, '')}</p>
          <p>Every Kulhad Starts A Conversation</p>
        </section>
      ))}
    </main>
  );
}
