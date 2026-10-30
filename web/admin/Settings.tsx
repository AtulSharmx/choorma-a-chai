import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { formatDistance } from '../../server/geo.ts';
import { KULHADS_FOR_REWARD, type MenuItem } from '../../server/pricing.ts';
import type { Settings as SettingsData } from '../../server/settings.ts';
import { api } from '../api.ts';
import type { Status } from '../customer/cart.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Settings (owner): cafe info, hours, delivery, birthday offer, passwords, table QR code. */
export function Settings() {
  const [s, setS] = useState<SettingsData>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api<SettingsData>('/admin/settings').then(setS, (e) => setError(e.message));
  }, []);

  const report = (p: Promise<unknown>, done: string) =>
    p.then(
      () => {
        setError('');
        setNotice(done);
        scrollTo(0, 0);
      },
      (e) => {
        setNotice('');
        setError(e.message);
        scrollTo(0, 0);
      },
    );

  /** Each card saves only its own fields. Number fields become numbers, empty "off day" becomes null. */
  function save(e: FormEvent<HTMLFormElement>, title: string) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    for (const el of Array.from(e.currentTarget.elements) as HTMLInputElement[]) {
      if (!el.name) continue;
      body[el.name] = el.name === 'weeklyOffDay' ? (el.value === '' ? null : Number(el.value)) : el.type === 'number' ? Number(el.value) : el.value;
    }
    report(api<SettingsData>('/admin/settings', body).then(setS), `${title} saved.`);
  }

  if (!s) return error ? <p className="banner off">{error}</p> : null;
  const field = (name: keyof SettingsData, label: ReactNode, props: Record<string, unknown> = {}) => (
    <label>
      {label}
      <input name={name} defaultValue={String(s[name] ?? '')} required {...props} />
    </label>
  );

  return (
    <main className="admin-page">
      <header className="topbar">
        <h1>Settings</h1>
      </header>
      <div className="admin-body">
        {(notice || error) && (
          <p className={error ? 'banner off' : 'banner'} role="status">
            {error || notice}
          </p>
        )}

        <form className="card" onSubmit={(e) => save(e, 'Cafe info')}>
          <h2>Cafe info</h2>
          <div className="form-grid">
            {field('cafeName', 'Name', { maxLength: 60 })}
            {field('cafePhone', 'Phone (customers can call it)', { type: 'tel', maxLength: 20 })}
          </div>
          {field('cafeAddress', 'Address', { maxLength: 200, required: false })}
          <div className="form-grid">
            {field('cafeLat', 'Latitude', { type: 'number', step: 'any', min: -90, max: 90 })}
            {field('cafeLng', 'Longitude', { type: 'number', step: 'any', min: -180, max: 180 })}
          </div>
          <p className="muted">Delivery distance is measured from this point. In Google Maps, press and hold on the cafe to see these two numbers.</p>
          <button className="primary narrow">Save cafe info</button>
        </form>

        <form className="card" onSubmit={(e) => save(e, 'Hours')}>
          <h2>Hours</h2>
          <div className="form-grid">
            {field('openTime', 'Opens', { type: 'time' })}
            {field('closeTime', 'Closes', { type: 'time' })}
            {field('lastOrderTime', 'Last order (new orders stop)', { type: 'time' })}
            {field('deliveryCutoffTime', 'Last delivery order', { type: 'time' })}
            <label>
              Weekly off day
              <select name="weeklyOffDay" defaultValue={s.weeklyOffDay ?? ''}>
                <option value="">None — open every day</option>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted">After midnight still counts as the evening before (a business day runs 8 AM to 8 AM), so an off day on Tuesday closes Tuesday 8 AM to Wednesday 8 AM.</p>
          <button className="primary narrow">Save hours</button>
        </form>

        <form className="card" onSubmit={(e) => save(e, 'Delivery')}>
          <h2>Delivery (cash on delivery)</h2>
          <div className="form-grid">
            {field('deliveryRadiusM', 'Deliver within (metres)', { type: 'number', min: 50, max: 20000 })}
            {field('deliveryMinOrder', 'Minimum order (₹)', { type: 'number', min: 0 })}
            {field('freeDeliveryAbove', 'Free delivery from (₹)', { type: 'number', min: 0 })}
            {field('deliveryFee', 'Delivery fee below that (₹)', { type: 'number', min: 0, max: 1000 })}
          </div>
          <button className="primary narrow">Save delivery</button>
        </form>

        <form className="card" onSubmit={(e) => save(e, 'Birthday offer')}>
          <h2>Birthday offer</h2>
          <div className="form-grid">
            {field('birthdayDiscount', 'Discount (₹ off)', { type: 'number', min: 0, max: 5000 })}
            {field('birthdayMinOrder', 'On orders from (₹)', { type: 'number', min: 0 })}
          </div>
          <p className="muted">Valid from 3 days before to 3 days after the birthday, once a year.</p>
          <button className="primary narrow">Save birthday offer</button>
        </form>

        <RewardChai
          current={s.rewardItemId}
          save={(id) => report(api<SettingsData>('/admin/settings', { rewardItemId: id }).then(setS), 'Kulhad Club reward saved.')}
        />

        <OnlinePayment on={s.onlinePayment} save={(on) => report(api<SettingsData>('/admin/settings', { onlinePayment: on }).then(setS), `Online payment switched ${on ? 'ON' : 'OFF'}.`)} />

        <Passwords report={report} />

        <section className="card">
          <h2>QR code</h2>
          <p>One QR code for the tables, the NFC tags and posters nearby. It opens the menu; customers choose pickup or home delivery.</p>
          <a href="/admin/qr" className="button primary narrow" target="_blank">
            Open the printable QR page ↗
          </a>
        </section>
      </div>
    </main>
  );
}

/** Kulhad Club: which chai the free Large one is (customers never pick a flavour). */
function RewardChai({ current, save }: { current: number | null; save: (id: number) => void }) {
  const [chais, setChais] = useState<MenuItem[]>([]);
  useEffect(() => {
    api<MenuItem[]>('/menu').then((m) => setChais(m.filter((i) => i.price_l !== null)), () => {});
  }, []);
  const selected = current ?? chais.find((c) => c.name === 'Elaichi Chai')?.id ?? '';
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
        {KULHADS_FOR_REWARD} kulhads (one for each collected order of ₹49 or more, one a day) = 1 FREE Large chai. Customers
        don't choose the flavour: it's this one.
      </p>
      <div className="form-grid">
        <label>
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
      <button className="primary narrow">Save reward</button>
    </form>
  );
}

function OnlinePayment({ on, save }: { on: boolean; save: (on: boolean) => void }) {
  const [keys, setKeys] = useState<{ configured: boolean; testMode: boolean }>();
  useEffect(() => {
    api<{ payments?: { configured: boolean; testMode: boolean } }>('/auth/me').then((me) => setKeys(me.payments));
  }, []);
  return (
    <section className="card">
      <h2>Online payment (Razorpay)</h2>
      <label className="switch">
        <input type="checkbox" role="switch" checked={on} disabled={!keys?.configured} onChange={(e) => save(e.target.checked)} />
        Online payment: <b>{on && keys?.configured ? 'ON' : 'OFF'}</b>
      </label>
      <p className="muted">
        {!keys?.configured
          ? 'Razorpay keys are not set yet. Put RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the .env file (see DEPLOY.md), then restart.'
          : keys.testMode
            ? 'Test keys are set: payments are pretend (no real money). Customers see “Pay now with UPI” at checkout when this is ON.'
            : 'Live keys are set: real money. Customers see “Pay now with UPI” at checkout when this is ON.'}{' '}
        Pay at the counter and cash on delivery always stay available.
      </p>
    </section>
  );
}

function Passwords({ report }: { report: (p: Promise<unknown>, done: string) => void }) {
  const [show, setShow] = useState(false);
  function change(e: FormEvent<HTMLFormElement>, role: 'owner' | 'counter') {
    e.preventDefault();
    const form = e.currentTarget;
    const password = new FormData(form).get('password');
    report(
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
            <label>
              New {role === 'owner' ? 'admin' : 'staff'} password
              <input name="password" type={show ? 'text' : 'password'} minLength={8} maxLength={72} required autoComplete="new-password" />
            </label>
            <button className="narrow">Change {role === 'owner' ? 'admin' : 'staff'} password</button>
          </form>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
      </label>
    </section>
  );
}

/** /admin/qr: the one printable QR code — for the tables, the NFC tags and posters around the area. */
export function QrSheet() {
  const [url, setUrl] = useState(location.origin);
  const [status, setStatus] = useState<Status>();
  const [svg, setSvg] = useState('');
  // On the laptop itself, "localhost" means nothing to a phone: use the laptop's Wi-Fi address instead.
  const onLaptop = ['localhost', '127.0.0.1'].includes(location.hostname);
  useEffect(() => {
    if (onLaptop) api<{ url: string | null }>('/admin/settings/lan').then((r) => r.url && setUrl(r.url), () => {});
    api<Status>('/status').then(setStatus, () => {});
  }, []);
  // The menu itself: the customer chooses pickup or home delivery in the cart.
  const link = `${url.replace(/\/+$/, '')}/`;
  useEffect(() => {
    QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#2a1e17', light: '#ffffff' } }).then(
      setSvg,
      () => setSvg(''),
    );
  }, [link]);

  return (
    <main className="qr-page">
      <div className="no-print qr-controls">
        <p className="muted">One QR code for everything: the tables, the NFC tags, and posters in nearby PGs and buildings.</p>
        <label>
          Cafe address
          <input value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <p className="muted">
          The QR code opens <strong>{link}</strong>
        </p>
        <p className="muted">
          {url.startsWith('https://')
            ? 'This is the live address: ready to print.'
            : 'This is the laptop’s Wi-Fi address: phones on the same Wi-Fi can scan it while testing. Print the final QR code after going live, with the real https:// address.'}
        </p>
        <button className="primary narrow" onClick={() => print()}>
          Print
        </button>
      </div>
      <section className="qr-sheet">
        <img src="/logo.webp" alt="Choorma à Chai" width="180" height="180" />
        <h1>Scan to order</h1>
        <p>
          Pickup at the counter or home delivery
          {status && ` within ${formatDistance(status.delivery.radiusM)}`}
        </p>
        {/* SVG made by the qrcode library from the link above. */}
        <div className="qr-code" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="qr-url">{url.replace(/^https?:\/\//, '')}</p>
        <p>Every Kulhad Starts A Conversation</p>
      </section>
    </main>
  );
}
